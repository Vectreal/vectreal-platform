/**
 * Every loader and action the router can reach says who it answers.
 *
 * The routes come from the real config, layouts and parents included, and the
 * handlers from what each module exports, so a new one is held to this by
 * being registered. What an entry claims is run by
 * `integration/route-access.integration.spec.ts`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import routes from '../app/routes'
import { ROUTE_ACCESS } from './route-access'

import type { RouteConfigEntry } from '@react-router/dev/routes'

const APP = join(import.meta.dirname, '../app')

const files = (entries: RouteConfigEntry[]): string[] =>
	entries.flatMap(({ file, children }) => [file, ...files(children ?? [])])

const HANDLERS = new Set(['loader', 'action'])

/** The server handlers a module exports, however it writes the export. */
function handlersOf(source: string): string[] {
	const names = ts
		.createSourceFile('route.tsx', source, ts.ScriptTarget.Latest, true)
		.statements.flatMap((statement) => {
			if (ts.isExportDeclaration(statement)) {
				// `export *` would hide a handler from this list.
				if (!statement.exportClause) return ['*']
				return ts.isNamedExports(statement.exportClause)
					? statement.exportClause.elements.map(({ name }) => name.text)
					: []
			}
			const exported =
				ts.canHaveModifiers(statement) &&
				ts
					.getModifiers(statement)
					?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)
			if (!exported) return []
			if (ts.isFunctionDeclaration(statement)) {
				return statement.name ? [statement.name.text] : []
			}
			return ts.isVariableStatement(statement)
				? statement.declarationList.declarations.map(({ name }) =>
						// Taking an object apart hides what it exports as well.
						ts.isIdentifier(name) ? name.text : '*'
					)
				: []
		})
	return names.filter((name) => HANDLERS.has(name) || name === '*').sort()
}

describe('route access', () => {
	const modules = [...new Set(files(routes))].map((file) => ({
		file,
		source: readFileSync(join(APP, file), 'utf8')
	}))

	it('is declared for every loader and action, and for nothing else', () => {
		const served = Object.fromEntries(
			modules
				.map(({ file, source }) => [file, handlersOf(source)] as const)
				.filter(([, handlers]) => handlers.length > 0)
		)
		const declared = Object.fromEntries(
			Object.entries(ROUTE_ACCESS).map(([file, access]) => [
				file,
				Object.keys(access).sort()
			])
		)

		expect(declared).toEqual(served)
	})

	it.each([
		['export async function loader() {}', ['loader']],
		['export const action = () => {}, loader = 1', ['action', 'loader']],
		["export { loader } from './other'", ['loader']],
		['const x = 1\nexport { x as action }', ['action']],
		["export * from './other'", ['*']],
		['export const { loader } = create()', ['*']],
		['export async function clientLoader() {}\nfunction loader() {}', []]
	])('finds the handlers in %j', (source, handlers) => {
		expect(handlersOf(source)).toEqual(handlers)
	})
})
