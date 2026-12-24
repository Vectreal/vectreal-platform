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
	'imgTo3dJobs'
])

const isSchema = (path: string) => /(^|\/)db\/schema(\/|$)/.test(path)

export interface TableAccess {
	/** The module can read or write a guarded table, or run SQL as text. */
	queries: boolean
	/** It hands schema values on, where an import of it would not show here. */
	reExports: boolean
}

export function tableAccess(file: string, source: string): TableAccess {
	const tree = ts.createSourceFile(
		file,
		source,
		ts.ScriptTarget.Latest,
		true,
		file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
	)
	const found: TableAccess = { queries: false, reExports: false }
	const imported = new Set<string>()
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
			}
			if (bindings && ts.isNamedImports(bindings)) {
				for (const { isTypeOnly, propertyName, name } of bindings.elements) {
					if (isTypeOnly) continue
					imported.add(name.text)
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
