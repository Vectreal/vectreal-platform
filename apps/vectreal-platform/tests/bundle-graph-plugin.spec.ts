// @vitest-environment node
/**
 * `bundleGraph()` writes the graph both size gates read. These cases run it
 * over a real build of a small fixture, so a change in how rolldown reports
 * imports shows here rather than as a wrong number in CI.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
	type BundleGraph,
	bundleGraph,
	firstLoad,
	onDemand,
	readBundleGraph
} from '../../../bundle-graph.mts'

describe('bundleGraph', () => {
	let dir: string
	let outDir: string
	let graph: BundleGraph

	beforeAll(async () => {
		dir = mkdtempSync(path.join(tmpdir(), 'bundle-graph-'))
		outDir = path.join(dir, 'out')
		const files: Record<string, string> = {
			'entry.js':
				"import './style.css'\nimport { shared } from './shared.js'\n" +
				"export const load = () => import('./lazy.js')\nexport { shared }\n",
			'shared.js': 'export const shared = 1\n',
			'lazy.js':
				"import { shared } from './shared.js'\nexport const lazy = shared + 1\n",
			'style.css': '.viewer { color: red }\n'
		}
		for (const [name, source] of Object.entries(files))
			writeFileSync(path.join(dir, name), source)

		await build({
			root: dir,
			configFile: false,
			logLevel: 'silent',
			plugins: [bundleGraph()],
			build: {
				outDir,
				emptyOutDir: true,
				lib: {
					entry: path.join(dir, 'entry.js'),
					formats: ['es'],
					fileName: () => 'index.js',
					cssFileName: 'style'
				}
			}
		})
		graph = readBundleGraph(outDir)
	}, 30_000)

	afterAll(() => rmSync(dir, { recursive: true, force: true }))

	it('counts the entry and its static imports as the first load, not what import() loads', () => {
		const first = firstLoad(graph, ['index.js'])
		expect(first).toHaveLength(2)
		expect(first[0]).toBe('index.js')
		expect(first[1]).toMatch(/^shared-[\w-]+\.m?js$/)
	})

	it('attributes the dynamic import to the module it names and its importer, outside the first load', () => {
		const [lazy, ...rest] = onDemand(graph, ['index.js'])
		expect(rest).toEqual([])
		expect(lazy.module.endsWith('/lazy.js')).toBe(true)
		expect(lazy.importers.map((id) => path.basename(id))).toEqual(['entry.js'])
		expect(lazy.files).toHaveLength(1)
		expect(lazy.files[0]).toMatch(/^lazy-[\w-]+\.m?js$/)
	})

	it('records the stylesheet the entry imports, which the gate counts with the first load', () => {
		expect(graph.stylesheets).toEqual(['style.css'])
	})
})
