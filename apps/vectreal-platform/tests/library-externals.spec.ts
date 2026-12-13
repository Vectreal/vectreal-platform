/**
 * Library builds externalize what the package manifest declares, subpaths
 * included, and every library build registers the plugin that does it.
 *
 * The rule itself runs inside each build (`vite.library.mts`), which also
 * fails the build if a declared package ends up inlined. What a build cannot
 * check is its own absence: a config that drops the plugin builds happily with
 * nothing externalized. That half is checked here, from the configs, without a
 * build.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import {
	declarationEntries,
	declarationImports,
	installedPackageName,
	isDeclaredDependency,
	prunedDeclarations,
	reachableDeclarations,
	unpublishableImport,
	whitespaceMinified
} from '../../../vite.library.mts'

const PACKAGES = join(import.meta.dirname, '..', '..', '..', 'packages')

describe('isDeclaredDependency', () => {
	const declared = ['react', 'three', '@react-three/drei']

	it.each([
		'react',
		'react/jsx-runtime',
		'three/examples/jsm/loaders/GLTFLoader.js',
		'@react-three/drei',
		'@react-three/drei/core/Bounds'
	])('treats %s as external', (id) => {
		expect(isDeclaredDependency(declared, id)).toBe(true)
	})

	it.each([
		// A longer name sharing a prefix is a different package.
		'reactive',
		'three-stdlib',
		'@react-three/drei-extra',
		// Undeclared, or declared only as a devDependency: bundled.
		'clsx',
		'@vctrl/core',
		'./local-module'
	])('bundles %s', (id) => {
		expect(isDeclaredDependency(declared, id)).toBe(false)
	})
})

describe('installedPackageName', () => {
	it.each([
		[
			'/repo/node_modules/.pnpm/react@19.2.8/node_modules/react/cjs/react-jsx-runtime.production.js',
			'react'
		],
		[
			'/repo/node_modules/.pnpm/@react-three+drei@10.7.8/node_modules/@react-three/drei/core/Bounds.js',
			'@react-three/drei'
		],
		['/repo/node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'three'],
		[
			'C:\\repo\\node_modules\\three\\examples\\jsm\\loaders\\GLTFLoader.js',
			'three'
		]
	])('reads %s as %s', (moduleId, name) => {
		expect(installedPackageName(moduleId)).toBe(name)
	})

	it.each(['/repo/packages/core/src/index.ts', '\0rolldown/runtime.js'])(
		'reads %s as not installed',
		(moduleId) => {
			expect(installedPackageName(moduleId)).toBeUndefined()
		}
	)
})

describe('declarationImports', () => {
	it('reads augmentations, require imports and path references', () => {
		const source = [
			"declare module '@vctrl/core' {}",
			"import three = require('three');",
			'/// <reference path="./globals.d.ts" />'
		].join('\n')

		expect(declarationImports(source)).toEqual([
			'@vctrl/core',
			'three',
			'./globals.d.ts'
		])
	})

	it('reads an import after a string that looks like a comment', () => {
		const source = [
			'export declare const ACCEPT = "image/*";',
			'url: "https://example.com"; model: import("./model").Model;',
			"/** Ends here. */ export * from './after';"
		].join('\n')

		expect(declarationImports(source)).toEqual(['./model', './after'])
	})

	it('ignores comments and string-literal types', () => {
		const source = [
			"direction: 'from' | 'to';",
			"/** Extends ThreeBoundsProps from '@react-three/drei'. */",
			"// import { x } from 'undeclared'"
		].join('\n')

		expect(declarationImports(source)).toEqual([])
	})

	it('reads static, dynamic, side-effect and type-reference imports', () => {
		const source = [
			"import { Object3D } from 'three';",
			"export * from './types';",
			'export type { Props } from "./props";',
			"onLoad: (model: import('@vctrl/core').Model) => void;",
			"import './side-effect';",
			'/// <reference types="vite/client" />'
		].join('\n')

		expect(declarationImports(source)).toEqual([
			'three',
			'./types',
			'./props',
			'@vctrl/core',
			'./side-effect',
			'vite/client'
		])
	})
})

describe('unpublishableImport', () => {
	// A published directory as a build leaves it, with a subpath's script
	// beside its folder of types, which is how core shipped.
	const outDir = mkdtempSync(join(tmpdir(), 'published-declarations-'))
	const write = (path: string) => {
		mkdirSync(dirname(join(outDir, path)), { recursive: true })
		writeFileSync(join(outDir, path), '')
	}
	write('components/scene/resolve-hotspot-markers.d.ts')
	write('components/scene/model-frame.d.ts')
	write('types/viewer-types.d.ts')
	write('model-loader/index.d.ts')
	write('model-formats/index.d.ts')
	write('model-formats.js')
	afterAll(() => rmSync(outDir, { recursive: true, force: true }))

	const file = join(outDir, 'components/scene/resolve-hotspot-markers.d.ts')
	const declared = ['three', '@vctrl/core']

	it.each([
		'./model-frame',
		'./model-frame.js',
		'../../types/viewer-types',
		'../../model-loader',
		'./model-frame.d.ts',
		'three',
		'@vctrl/core'
	])('accepts %s', (specifier) => {
		expect(
			unpublishableImport(specifier, file, outDir, declared)
		).toBeUndefined()
	})

	it.each([
		// What the viewer published while tsconfig paths became relative paths.
		['../../../../core/src/index.ts', 'leaves the published directory'],
		['../../../sibling', 'leaves the published directory'],
		// A source file the declaration build never emitted.
		['./model-context', 'reaches no declaration file'],
		// The script is found before the folder, and has no types.
		['../../model-formats', 'reaches no declaration file'],
		['@shared/utils', 'is not declared'],
		['@vctrl/viewer', 'is not declared']
	])('rejects %s', (specifier, reason) => {
		expect(unpublishableImport(specifier, file, outDir, declared)).toContain(
			reason
		)
	})
})

describe('declarationEntries', () => {
	it('reads types and every types condition, patterns kept', () => {
		expect(
			declarationEntries({
				types: './index.d.ts',
				exports: {
					'.': { types: './index.d.ts', default: './index.js' },
					'./poster': { types: './poster.d.ts', default: './poster.js' },
					'./locales/*': {
						types: './locales/*.d.ts',
						default: './locales/*.js'
					},
					'./css': './style.css'
				}
			})
		).toEqual(['index.d.ts', 'poster.d.ts', 'locales/*.d.ts'])
	})

	it('reads types nested under other conditions', () => {
		expect(
			declarationEntries({
				exports: {
					'.': {
						import: { types: './index.d.mts', default: './index.mjs' },
						node: { require: { types: './index.d.cts' } }
					}
				}
			})
		).toEqual(['index.d.mts', 'index.d.cts'])
	})

	it('fails on a manifest that names no types', () => {
		expect(() =>
			declarationEntries({ exports: { '.': './index.js' } })
		).toThrow('names no types')
	})
})

describe('reachableDeclarations', () => {
	const outDir = '/out'
	const files = new Map([
		['/out/index.d.ts', "export * from './components/scene'"],
		[
			'/out/components/scene/index.d.ts',
			"export type { Marker } from './marker.js'"
		],
		[
			'/out/components/scene/marker.d.ts',
			"import type { Vec } from '../../types/vec'\nexport type Marker = Vec"
		],
		['/out/types/vec.d.ts', "export type Vec = import('three').Vector3"],
		// A JSDoc example naming a file is not an import of it.
		['/out/poster.d.ts', "/** import('./internal') */ export {}"],
		['/out/internal.d.ts', 'export declare const internal: number'],
		['/out/index.package.d.ts', "export * from './index'"],
		['/out/locales/en.d.ts', 'export declare const en: {}'],
		['/out/locales/de.d.ts', "import type { en } from './en'"],
		[
			'/out/hotspots.d.ts',
			'/// <reference path="./types/globals.d.ts" />\nexport type Link = import(\'./types/link\').Link'
		],
		['/out/types/globals.d.ts', 'declare const VERSION: string'],
		['/out/types/link.d.ts', "export type { Vec } from '..'"]
	])

	it('keeps the entries and what they import, transitively', () => {
		expect(
			[
				...reachableDeclarations(
					files,
					['index.d.ts', 'poster.d.ts', 'locales/*.d.ts'],
					outDir
				)
			].sort()
		).toEqual([
			'/out/components/scene/index.d.ts',
			'/out/components/scene/marker.d.ts',
			'/out/index.d.ts',
			'/out/locales/de.d.ts',
			'/out/locales/en.d.ts',
			'/out/poster.d.ts',
			'/out/types/vec.d.ts'
		])
	})

	it('follows path references, type queries and a parent folder index', () => {
		expect(
			[...reachableDeclarations(files, ['hotspots.d.ts'], outDir)].sort()
		).toEqual([
			'/out/components/scene/index.d.ts',
			'/out/components/scene/marker.d.ts',
			'/out/hotspots.d.ts',
			'/out/index.d.ts',
			'/out/types/globals.d.ts',
			'/out/types/link.d.ts',
			'/out/types/vec.d.ts'
		])
	})

	it('fails on an entry that matches no file', () => {
		expect(() =>
			reachableDeclarations(files, ['missing/*.d.ts'], outDir)
		).toThrow('missing/*.d.ts matches no declaration file')
	})
})

describe('prunedDeclarations', () => {
	const outDir = '/out'
	const files = new Map([
		[
			'/out/index.d.ts',
			"export * from './scene'\nexport * from './extra'\nexport { type Props } from './props'\nexport declare const version: string"
		],
		['/out/scene/index.d.ts', "export { Marker } from './marker'"],
		['/out/extra.d.ts', 'export declare const extra: number'],
		[
			'/out/scene/marker.d.ts',
			[
				"import { Vec, Unused } from '../types/vec'",
				"import type { Gone } from '../types/gone'",
				'/** Kept: an entry exports it. */',
				'export declare const Marker: (at: Vec) => Size',
				'type Size = number',
				'/** Gone: nothing names it. */',
				'export declare const internal: Gone'
			].join('\n')
		],
		[
			'/out/types/vec.d.ts',
			'export type Vec = [number, number]\nexport type Unused = string'
		],
		['/out/types/gone.d.ts', 'export type Gone = boolean'],
		[
			'/out/props.d.ts',
			[
				"import { Limit } from './limit'",
				'export { Limit }',
				'export type Props = { at: number }',
				'export declare const helper: () => void',
				"declare const _default: 'x'",
				'export default _default'
			].join('\n')
		],
		['/out/limit.d.ts', 'export type Limit = number\nexport type Spare = 1']
	])
	const pruned = prunedDeclarations(files, ['index.d.ts'], outDir)

	it('keeps what an entry exports and what that names, across files', () => {
		expect(pruned.get('/out/scene/marker.d.ts')).toBe(
			[
				"import { Vec } from '../types/vec';",
				'/** Kept: an entry exports it. */',
				'export declare const Marker: (at: Vec) => Size',
				'type Size = number'
			].join('\n')
		)
		expect(pruned.get('/out/types/vec.d.ts')).toBe(
			'export type Vec = [number, number]'
		)
		expect(pruned.get('/out/types/gone.d.ts')).toBe('')
	})

	it('keeps an import a local re-export passes on, and default exports', () => {
		expect(pruned.get('/out/props.d.ts')).toBe(
			[
				"import { Limit } from './limit'",
				'export { Limit }',
				'export type Props = { at: number }',
				"declare const _default: 'x'",
				'export default _default'
			].join('\n')
		)
		expect(pruned.get('/out/limit.d.ts')).toBe('export type Limit = number')
	})

	it('keeps every export a star re-export passes on', () => {
		expect(pruned.has('/out/extra.d.ts')).toBe(false)
	})

	it('leaves entries and re-exports whole', () => {
		expect(pruned.has('/out/index.d.ts')).toBe(false)
		expect(pruned.has('/out/scene/index.d.ts')).toBe(false)
	})

	it('drops a file only a pruned import reached', () => {
		const contents = new Map(files)
		for (const [file, source] of pruned) contents.set(file, source)
		expect(
			reachableDeclarations(contents, ['index.d.ts'], outDir)
		).not.toContain('/out/types/gone.d.ts')
	})
})

describe('prunedDeclarations, beyond names', () => {
	const outDir = '/out'
	const files = new Map([
		['/out/index.d.ts', "export { type Kept, type Required } from './kept'"],
		[
			'/out/kept.d.ts',
			[
				'/// <reference types="vite/client" />',
				'export declare const first: number',
				"import { Via } from './via'",
				"import X = require('./x')",
				"import { Linked } from './linked'",
				'export declare const dropped: Via',
				'/** Like {@link Linked}. */',
				'export type Kept = number',
				'export type Required = X.T',
				'//# sourceMappingURL=kept.d.ts.map'
			].join('\n')
		],
		[
			'/out/aug.d.ts',
			"export type Aug = 1\ndeclare module 'three' { interface Object3D { aug: 1 } }"
		],
		['/out/via.d.ts', "import './aug'\nexport type Via = 1"],
		['/out/x.d.ts', 'export type T = string'],
		['/out/linked.d.ts', 'export type Linked = number']
	])
	const pruned = prunedDeclarations(files, ['index.d.ts'], outDir)

	it('keeps the directives, augmentations, require imports and doc links a file carries', () => {
		expect(pruned.get('/out/kept.d.ts')).toBe(
			[
				'/// <reference types="vite/client" />',
				"\nimport './via';",
				"import X = require('./x')",
				"import { Linked } from './linked'",
				'/** Like {@link Linked}. */',
				'export type Kept = number',
				'export type Required = X.T\n'
			].join('\n')
		)
		expect(pruned.has('/out/linked.d.ts')).toBe(false)
		expect(pruned.has('/out/x.d.ts')).toBe(false)
	})
})

const packageConfigs = readdirSync(PACKAGES, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => join(PACKAGES, entry.name, 'vite.config.ts'))
	.filter((file) => existsSync(file))

// The CLI builds an executable (`build.ssr`), not a library: it externalizes
// the same way, but publishes no types.
const EXECUTABLE_CONFIGS = [join(PACKAGES, 'cli', 'vite.config.ts')]
const libraryConfigs = packageConfigs.filter(
	(file) => !EXECUTABLE_CONFIGS.includes(file)
)

const pluginNames = async (file: string) => {
	const config = (await import(file)).default
	return {
		config,
		names: [config.plugins ?? []]
			.flat(Infinity)
			.map((plugin: { name?: string } | null) => plugin?.name)
	}
}

describe('package builds', () => {
	it('finds the library and executable configs', () => {
		expect(libraryConfigs.length).toBeGreaterThanOrEqual(5)
		expect(packageConfigs).toEqual(expect.arrayContaining(EXECUTABLE_CONFIGS))
	})

	it.each(packageConfigs)('%s registers manifestExternals', async (file) => {
		const { config, names } = await pluginNames(file)

		const kind = EXECUTABLE_CONFIGS.includes(file) ? 'ssr' : 'lib'
		expect(config.build?.[kind], file).toBeTruthy()
		expect(names).toContain('vctrl-manifest-externals')
	})

	it.each(libraryConfigs)(
		'%s emits its types through publishedDeclarations',
		async (file) => {
			const { names } = await pluginNames(file)

			expect(names).toContain('vctrl-published-declarations')
		}
	)

	it.each(libraryConfigs)(
		'%s removes whitespace from its ES output',
		async (file) => {
			const { names } = await pluginNames(file)

			expect(names).toContain('vctrl-whitespace-minified')
		}
	)
})

describe('whitespaceMinified', () => {
	const outputOptions = (options: Record<string, unknown>) =>
		(
			whitespaceMinified().outputOptions as (
				options: Record<string, unknown>
			) => Record<string, unknown> | undefined
		)(options)

	// What Vite passes for an ES library it minifies.
	const esLibrary = {
		format: 'es',
		minify: { compress: true, mangle: true, codegen: false }
	}

	it('removes whitespace from an ES library Vite minifies, keeping the rest', () => {
		expect(outputOptions(esLibrary)).toEqual({
			format: 'es',
			minify: {
				compress: true,
				mangle: true,
				codegen: { removeWhitespace: true }
			}
		})
	})

	it.each([
		// A classic-script output Vite already minifies in full.
		{ format: 'iife', minify: true },
		// A build with minification off.
		{ format: 'es', minify: 'dce-only' },
		{ format: 'es', minify: false },
		// A config's own printing options are its to keep.
		{
			format: 'es',
			minify: { compress: true, codegen: { legalComments: 'eof' } }
		}
	])('leaves %o as it is', (options) => {
		expect(outputOptions(options)).toBeUndefined()
	})
})
