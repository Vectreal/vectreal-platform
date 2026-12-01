/**
 * A published package's code splits into what a visitor's page can load and
 * what only an editing host loads, from the build's own import graph.
 *
 * `check-package-size.mts` budgets each path for `@vctrl/viewer` on every CI
 * run; these cases pin the graph rules it relies on.
 */
import { describe, expect, it } from 'vitest'

import { codePaths, entryScripts } from '../../../package-code-paths.mts'

// A build shaped like the viewer's: two entries, a shared chunk, a visitor
// chunk loaded on demand, and two editor drawings sharing a chunk of their
// own and one with the viewer.
const build = (overrides: Record<string, string> = {}) =>
	new Map(
		Object.entries({
			'index.js':
				'import{a as e}from"./shared-AAAAAAAA.js";' +
				'const n=()=>import(/* @vite-ignore */`./occlusion-raycast-BBBBBBBB.js`);' +
				'const d=()=>import(`./camera-drawing-CCCCCCCC.js`);' +
				'const l=()=>import(`./light-drawing-DDDDDDDD.js`);',
			'poster.js': 'import"./locales/en.js";',
			'locales/en.js': 'export const en={};',
			'locales/de.js': 'export const de={};',
			'shared-AAAAAAAA.js': 'export const a=1;',
			'occlusion-raycast-BBBBBBBB.js': 'export const o=1;',
			'camera-drawing-CCCCCCCC.js':
				'import{a}from"./shared-AAAAAAAA.js";import"./handles-EEEEEEEE.js";' +
				'const n=()=>import(`./occlusion-raycast-BBBBBBBB.js`);',
			'light-drawing-DDDDDDDD.js': 'import{h}from"./handles-EEEEEEEE.js";',
			'handles-EEEEEEEE.js': 'export const h=1;',
			...overrides
		})
	)

const entries = ['index.js', 'poster.js', 'locales/en.js', 'locales/de.js']
const roots = ['camera-drawing', 'light-drawing']

describe('codePaths', () => {
	it('puts what entries reach on the embed path and what only the drawings reach on the editor path', () => {
		expect(codePaths(build(), entries, roots)).toEqual({
			embed: [
				'index.js',
				'locales/de.js',
				'locales/en.js',
				'occlusion-raycast-BBBBBBBB.js',
				'poster.js',
				'shared-AAAAAAAA.js'
			],
			editor: [
				'camera-drawing-CCCCCCCC.js',
				'handles-EEEEEEEE.js',
				'light-drawing-DDDDDDDD.js'
			]
		})
	})

	it('fails an embed script that imports an editor drawing statically', () => {
		const files = build({
			'poster.js':
				'import"./locales/en.js";import"./camera-drawing-CCCCCCCC.js";'
		})
		expect(() => codePaths(files, entries, roots)).toThrow(
			'poster.js imports the editor chunk camera-drawing statically'
		)
	})

	it('counts editor code an embed script reaches some other way as embed', () => {
		// The drawings' shared handles, pulled into the viewer: no editor root
		// is imported, so the embed budget is what catches it.
		const files = build({
			'index.js': `${build().get('index.js')}import"./handles-EEEEEEEE.js";`
		})
		expect(codePaths(files, entries, roots).embed).toContain(
			'handles-EEEEEEEE.js'
		)
	})

	it('reads no import across two comments', () => {
		// A computed `import()` and, later, an annotated template string are not
		// an import of that string: the drawings' handles stay editor-only.
		const files = build({
			'poster.js':
				'import"./locales/en.js";const m=s=>import(/* @vite-ignore */s);' +
				'const t=h(/* @__PURE__ */`./handles-EEEEEEEE.js`);'
		})
		expect(codePaths(files, entries, roots).editor).toContain(
			'handles-EEEEEEEE.js'
		)
	})

	it('fails an editor chunk the build no longer has', () => {
		expect(() =>
			codePaths(build(), entries, [...roots, 'gone-drawing'])
		).toThrow('Editor chunk gone-drawing matches 0 built scripts')
	})

	it('fails a script nothing reaches', () => {
		const files = build({ 'orphan-FFFFFFFF.js': 'export const o=1;' })
		expect(() => codePaths(files, entries, roots)).toThrow(
			'No entry or editor chunk reaches orphan-FFFFFFFF.js'
		)
	})
})

describe('entryScripts', () => {
	it('reads every script export, patterns expanded and types left out', () => {
		expect(
			entryScripts(
				{
					'.': { types: './index.d.ts', default: './index.js' },
					'./poster': { types: './poster.d.ts', import: './poster.js' },
					'./locales/*': {
						types: './locales/*.d.ts',
						default: './locales/*.js'
					},
					'./css': './style.css'
				},
				[
					'index.js',
					'poster.js',
					'locales/en.js',
					'locales/de.js',
					'x-AAAAAAAA.js'
				]
			)
		).toEqual(['index.js', 'poster.js', 'locales/en.js', 'locales/de.js'])
	})
})
