/**
 * What counts as a first load and what as on demand, read from a build's
 * import graph.
 *
 * `check-package-size.mts` and `scripts/check-route-js-budget.ts` hold every
 * `@vctrl/*` package and the embed to these rules on every CI run; these cases
 * pin them.
 */
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
	type BundleGraph,
	firstLoad,
	lowerBudgetTo,
	moduleKey,
	ON_DEMAND_CAP_KB,
	onDemand,
	onDemandCapKB,
	verdict
} from '../../../bundle-graph.mts'

const lazy = (module: string, chunk: string, importer = 'src/index.ts') => ({
	module,
	importer,
	chunk
})

// A build shaped like the viewer's: an entry with a shared chunk, a drawing
// loaded on demand that shares a chunk with another drawing and one with the
// entry, a raycast both the entry and a drawing load on demand, and a second
// entry.
const graph: BundleGraph = {
	chunks: {
		'index.js': {
			entry: true,
			imports: ['shared.js'],
			dynamicImports: [
				lazy('src/camera-drawing.tsx', 'camera-drawing.js'),
				lazy('src/light-drawing.tsx', 'light-drawing.js'),
				lazy('src/raycast.ts', 'raycast.js', 'src/hotspots.tsx'),
				lazy('src/shared.ts', 'shared.js')
			]
		},
		'poster.js': { entry: true, imports: [], dynamicImports: [] },
		'shared.js': { entry: false, imports: [], dynamicImports: [] },
		'camera-drawing.js': {
			entry: false,
			imports: ['shared.js', 'handles.js'],
			dynamicImports: [
				lazy('src/raycast.ts', 'raycast.js', 'src/camera-drawing.tsx'),
				lazy('src/orbit-hint.tsx', 'orbit-hint.js', 'src/camera-drawing.tsx')
			]
		},
		'light-drawing.js': {
			entry: false,
			imports: ['handles.js'],
			dynamicImports: []
		},
		'handles.js': { entry: false, imports: [], dynamicImports: [] },
		'raycast.js': { entry: false, imports: [], dynamicImports: [] },
		'orbit-hint.js': { entry: false, imports: [], dynamicImports: [] }
	},
	stylesheets: ['style.css']
}

describe('firstLoad', () => {
	it('is the entries and what they import statically, nothing an import() loads', () => {
		expect(firstLoad(graph, ['index.js'])).toEqual(['index.js', 'shared.js'])
	})

	it('follows static imports at any depth', () => {
		expect(firstLoad(graph, ['camera-drawing.js'])).toEqual([
			'camera-drawing.js',
			'handles.js',
			'shared.js'
		])
	})

	it('refuses a file the build does not hold, so a renamed chunk cannot read as empty', () => {
		expect(() => firstLoad(graph, ['gone.js'])).toThrow(
			'gone.js is not a chunk of this build.'
		)
	})
})

describe('onDemand', () => {
	const byModule = Object.fromEntries(
		onDemand(graph, ['index.js']).map(({ module, ...rest }) => [module, rest])
	)

	it('keys each import() by the module it names, with what it brings past the first load', () => {
		expect(byModule['src/camera-drawing.tsx'].files).toEqual([
			'camera-drawing.js',
			'handles.js'
		])
		expect(byModule['src/light-drawing.tsx'].files).toEqual([
			'handles.js',
			'light-drawing.js'
		])
	})

	it('follows an import() inside a chunk loaded on demand', () => {
		expect(byModule['src/orbit-hint.tsx']).toEqual({
			importers: ['src/camera-drawing.tsx'],
			files: ['orbit-hint.js']
		})
	})

	it('names every module whose import() loads a chunk', () => {
		expect(byModule['src/raycast.ts'].importers.sort()).toEqual([
			'src/camera-drawing.tsx',
			'src/hotspots.tsx'
		])
	})

	it('leaves out a target the first load already holds', () => {
		expect(byModule['src/shared.ts']).toBeUndefined()
	})

	it('measures from the entries given, not from every entry in the build', () => {
		expect(onDemand(graph, ['poster.js'])).toEqual([])
	})
})

describe('caps and budgets', () => {
	it('caps an on-demand chunk at the default unless a gate names it', () => {
		expect(ON_DEMAND_CAP_KB).toBe(20)
		expect(onDemandCapKB('src/light-drawing.tsx')).toBe(20)
		expect(
			onDemandCapKB('n8ao/dist/N8AO.js', { 'n8ao/dist/N8AO.js': 108 })
		).toBe(108)
	})

	it('fails over a limit and warns within 3% of it, in bytes', () => {
		expect(verdict(20 * 1024 + 1, 20)).toBe('over')
		expect(verdict(20 * 1024, 20)).toBe('near')
		expect(verdict(Math.floor(20 * 1024 * 0.97), 20)).toBe('within')
	})

	it('asks a budget that only comes down to come down once the measurement is past its slack', () => {
		expect(lowerBudgetTo(859.8 * 1024, 860, 1)).toBeUndefined()
		expect(lowerBudgetTo(859 * 1024, 860, 1)).toBeUndefined()
		expect(lowerBudgetTo(850.2 * 1024, 860, 1)).toBe(851)
	})
})

describe('moduleKey', () => {
	const workspace = path.resolve(import.meta.dirname, '../../..')

	it('names an installed module from its last node_modules, so a version bump does not rename it', () => {
		expect(
			moduleKey(
				`${workspace}/node_modules/.pnpm/posthog-js@1.300.0/node_modules/posthog-js/dist/module.mjs`
			)
		).toBe('posthog-js/dist/module.mjs')
	})

	it('names a workspace module from the repository root, query and virtual prefix dropped', () => {
		expect(
			moduleKey(`\0${workspace}/packages/viewer/src/load-src.ts?commonjs-proxy`)
		).toBe('packages/viewer/src/load-src.ts')
	})
})
