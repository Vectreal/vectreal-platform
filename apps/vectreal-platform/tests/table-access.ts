/**
 * How a module reaches the tables that hold people's work, from its syntax.
 *
 * Postgres checks nothing for the app, so a query on one of these is only as
 * safe as what its module was given. `table-access.spec.ts` lists the modules
 * that may make one.
 */
import ts from 'typescript'

export const GUARDED_TABLES: ReadonlySet<string> = new Set([
	'projects',
	'projectMembers',
	'scenes',
	'sceneFolders',
	'folders',
	'assets',
	'sceneSettings',
	'sceneHotspots',
	'sceneAssets',
	'sceneStats',
	'scenePublished',
	'scenePublishedAssets',
	'apiKeys',
	'apiKeyProjects',
	'imgTo3dJobs',
	'organizationInvitationProjects'
])

const isSchema = (path: string) => /(^|\/)db\/schema(\/|$)/.test(path)

export interface TableAccess {
	/** The module can read or write a guarded table, or run SQL as text. */
	queries: boolean
	/** It hands schema values on, where an import of it would not show here. */
	reExports: boolean
	/** The tables it imports or picks from the schema, by their name there. */
	tables: ReadonlySet<string>
}

export function tableAccess(file: string, source: string): TableAccess {
	const tree = ts.createSourceFile(
		file,
		source,
		ts.ScriptTarget.Latest,
		true,
		file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
	)
	const tables = new Set<string>()
	const found: TableAccess = { queries: false, reExports: false, tables }
	const imported = new Set<string>()
	const namespaces = new Set<string>()
	const usesDatabase = tree.statements.some(
		(statement) =>
			ts.isImportDeclaration(statement) &&
			ts.isStringLiteral(statement.moduleSpecifier) &&
			/^drizzle-orm|(^|\/)db\/client$/.test(statement.moduleSpecifier.text)
	)

	const visit = (node: ts.Node): void => {
		if (
			ts.isImportDeclaration(node) &&
			ts.isStringLiteral(node.moduleSpecifier) &&
			isSchema(node.moduleSpecifier.text) &&
			!node.importClause?.isTypeOnly
		) {
			const bindings = node.importClause?.namedBindings
			if (bindings && ts.isNamespaceImport(bindings)) {
				found.queries = true
				imported.add(bindings.name.text)
				namespaces.add(bindings.name.text)
			}
			if (bindings && ts.isNamedImports(bindings)) {
				for (const { isTypeOnly, propertyName, name } of bindings.elements) {
					if (isTypeOnly) continue
					imported.add(name.text)
					tables.add((propertyName ?? name).text)
					if (GUARDED_TABLES.has((propertyName ?? name).text)) {
						found.queries = true
					}
				}
			}
		}

		// `import('…/db/schema')` and `require`, whatever they then pick.
		if (
			ts.isCallExpression(node) &&
			node.arguments.some(
				(argument) => ts.isStringLiteral(argument) && isSchema(argument.text)
			)
		) {
			found.queries = true
		}

		// sql`… from scenes`, wherever it is put.
		if (
			ts.isTaggedTemplateExpression(node) &&
			node.tag.getText().startsWith('sql') &&
			/\b(from|join|into|update)\s+["\w$]/i.test(
				node.template.getText().replace(/\bdistinct\s+from\b/gi, '')
			)
		) {
			found.queries = true
		}

		if (ts.isPropertyAccessExpression(node)) {
			const { name, parent } = node
			if (namespaces.has(node.expression.getText())) tables.add(name.text)
			// `db.query.x`, which reaches any table through `with`, and the
			// driver under it.
			if (usesDatabase && ['query', '$client'].includes(name.text)) {
				found.queries = true
			}
			// The same through an executor somebody else typed.
			if (
				GUARDED_TABLES.has(name.text) &&
				ts.isPropertyAccessExpression(node.expression) &&
				node.expression.name.text === 'query'
			) {
				found.queries = true
			}
			// `db.execute(sql…)`, which can name any table.
			if (
				usesDatabase &&
				name.text === 'execute' &&
				ts.isCallExpression(parent) &&
				parent.expression === node
			) {
				found.queries = true
			}
		}

		if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
			const from = node.moduleSpecifier
			if (from && ts.isStringLiteral(from) && isSchema(from.text)) {
				const names =
					node.exportClause && ts.isNamedExports(node.exportClause)
						? node.exportClause.elements
						: []
				if (!names.length || names.some(({ isTypeOnly }) => !isTypeOnly)) {
					found.reExports = true
				}
			}
			if (
				!from &&
				node.exportClause &&
				ts.isNamedExports(node.exportClause) &&
				node.exportClause.elements.some(
					({ isTypeOnly, propertyName, name }) =>
						!isTypeOnly && imported.has((propertyName ?? name).text)
				)
			) {
				found.reExports = true
			}
		}
		ts.forEachChild(node, visit)
	}
	visit(tree)
	return found
}

/** What answers which projects a person can open. */
const ASKS = /^(visibleProjects|resolve(Project|Scene|SceneFolder)Membership)$/
/** What nobody can hold without having been asked. */
const RESOLVED = /^(ProjectAccess|Scene\w*Access)$/
/** The tables that say what a project holds, as the schema and SQL name them. */
const PROJECT_CONTENT = new Set(['projects', 'scenes', 'sceneFolders'])
const PROJECT_CONTENT_TEXT =
	/\b(from|join|into|update)\s+"?(projects|scenes|scene_folders)\b/i

/**
 * The functions in a module that query projects, scenes or folders and never
 * ask which of them the person can open: not themselves, not through another
 * function of the module, and not by taking something already resolved.
 *
 * It sees that a function asks, not that each query in it uses the answer:
 * `visible-projects.integration.spec.ts` runs the lookups for that. Files,
 * settings and publications are only limited by module, in `tableAccess`.
 */
export function unaskedQueries(file: string, source: string): string[] {
	const tree = ts.createSourceFile(
		file,
		source,
		ts.ScriptTarget.Latest,
		true,
		file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
	)
	const functions = new Map<
		string,
		{ queries: boolean; asks: boolean; calls: Set<string> }
	>()

	/** The tables by the names this module gave them. */
	const local = new Set<string>()
	const namespaces = new Set<string>()
	for (const statement of tree.statements) {
		if (
			ts.isImportDeclaration(statement) &&
			ts.isStringLiteral(statement.moduleSpecifier) &&
			isSchema(statement.moduleSpecifier.text)
		) {
			const bindings = statement.importClause?.namedBindings
			if (!bindings) continue
			if (ts.isNamespaceImport(bindings)) {
				namespaces.add(bindings.name.text)
				continue
			}
			for (const { propertyName, name } of bindings.elements) {
				if (PROJECT_CONTENT.has((propertyName ?? name).text)) {
					local.add(name.text)
				}
			}
		}
	}

	const read = (name: string, root: ts.Node) => {
		const found = { queries: false, asks: false, calls: new Set<string>() }
		const visit = (node: ts.Node): void => {
			// The table itself, handed to something: `from(scenes)`, `${scenes}`.
			// `scenes.id` only names a column, and `typeof scenes` a type.
			if (
				(ts.isCallExpression(node.parent) || ts.isTemplateSpan(node.parent)) &&
				((ts.isIdentifier(node) && local.has(node.text)) ||
					(ts.isPropertyAccessExpression(node) &&
						namespaces.has(node.expression.getText()) &&
						PROJECT_CONTENT.has(node.name.text)))
			) {
				found.queries = true
			}
			// `db.query.x.findMany`, which reaches any table through `with`.
			if (
				ts.isPropertyAccessExpression(node) &&
				/^find(Many|First)$/.test(node.name.text) &&
				ts.isPropertyAccessExpression(node.expression) &&
				ts.isPropertyAccessExpression(node.expression.expression) &&
				node.expression.expression.name.text === 'query'
			) {
				found.queries = true
			}
			if (
				ts.isTaggedTemplateExpression(node) &&
				PROJECT_CONTENT_TEXT.test(node.template.getText())
			) {
				found.queries = true
			}
			if (ts.isCallExpression(node)) {
				const { expression: callee } = node
				const called = ts.isIdentifier(callee)
					? callee.text
					: ts.isPropertyAccessExpression(callee) &&
						  callee.expression.kind === ts.SyntaxKind.ThisKeyword
						? callee.name.text
						: null
				if (called) {
					found.calls.add(called)
					if (ASKS.test(called)) found.asks = true
				}
			}
			if (
				ts.isTypeReferenceNode(node) &&
				RESOLVED.test(node.typeName.getText())
			) {
				found.asks = true
			}
			ts.forEachChild(node, visit)
		}
		visit(root)
		functions.set(name, found)
	}

	for (const statement of tree.statements) {
		if (ts.isClassDeclaration(statement)) {
			for (const member of statement.members) {
				read(member.name?.getText() ?? 'constructor', member)
			}
		} else if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				read(declaration.name.getText(), declaration)
			}
		} else if (ts.isFunctionDeclaration(statement) && statement.name) {
			read(statement.name.text, statement)
		} else if (!ts.isImportDeclaration(statement)) {
			read(
				`line ${tree.getLineAndCharacterOfPosition(statement.pos).line}`,
				statement
			)
		}
	}

	const asks = (name: string, seen = new Set<string>()): boolean => {
		const found = functions.get(name)
		if (!found || seen.has(name)) return false
		seen.add(name)
		return found.asks || [...found.calls].some((call) => asks(call, seen))
	}
	return [...functions]
		.filter(([name, { queries }]) => queries && !asks(name))
		.map(([name]) => name)
}
