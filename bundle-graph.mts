/**
 * What a page downloads before its first frame and what it downloads later,
 * read from the bundler's own import graph.
 *
 * Both size gates use it: `check-package-size.mts` for each `@vctrl/*`
 * package and the app's `scripts/check-route-js-budget.ts` for its routes.
 * They used to find imports with patterns over the emitted code and to name
 * the lazy chunks by hand; the graph rolldown already holds answers both
 * exactly.
 *
 * - First load: an entry and every chunk it imports statically, transitively.
 *   That is what a browser fetches before any `import()` runs.
 * - On demand: each module a reached chunk loads with `import()`, keyed by its
 *   source file, with the chunks it brings that the first load does not
 *   already hold. A feature that is off costs a visitor nothing past the line
 *   that would load it.
 */
import {
	appendFileSync,
	existsSync,
	readFileSync,
	writeFileSync
} from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import type { Plugin } from 'vite'

/**
 * The most one on-demand chunk may bring, in KB gz, unless a gate names it.
 * One feature's lazy code is a few KB; a chunk past this is a library riding
 * along, and naming it says why a visitor who turns the feature on pays for it.
 */
export const ON_DEMAND_CAP_KB = 20

/** A share of its budget past which a measurement passes with a warning. */
export const WARN_AT = 0.97

export interface DynamicImport {
	/** The module `import()` names, as a source path (`bundleGraph` keys). */
	module: string
	/** The module whose `import()` it is. */
	importer: string
	/** The chunk that holds `module`. */
	chunk: string
}

export interface GraphChunk {
	entry: boolean
	/** Chunks this one imports statically, external modules left out. */
	imports: string[]
	dynamicImports: DynamicImport[]
}

export interface BundleGraph {
	chunks: Record<string, GraphChunk>
	stylesheets: string[]
}

export interface OnDemand {
	module: string
	importers: string[]
	/** The chunks it brings that the first load does not already hold. */
	files: string[]
}

const WORKSPACE = import.meta.dirname

/**
 * A module id as the budgets name it: a package path from its last
 * `node_modules`, so a version bump does not rename it, and a workspace
 * file relative to the repository root.
 */
export function moduleKey(id: string): string {
	const file = id.replace(/^\0/, '').split('?')[0].replaceAll('\\', '/')
	const installed = file.lastIndexOf('/node_modules/')
	if (installed !== -1) return file.slice(installed + '/node_modules/'.length)
	const relative = path.relative(WORKSPACE, file).replaceAll(path.sep, '/')
	return relative.startsWith('..') ? file : relative
}

/** Where `bundleGraph` writes an output directory's graph: beside it, so nothing published or served carries it. */
export const bundleGraphFile = (outDir: string) =>
	`${outDir.replace(/[\\/]+$/, '')}.bundle-graph.json`

/**
 * Writes each build output's chunk graph next to its directory, for the size
 * gates to read. Written once the bundle is final, so the stylesheet Vite
 * emits late is in it.
 */
export function bundleGraph(): Plugin {
	// Keyed by output directory: one build can write several outputs into one
	// (`@vctrl/embed` ships ES and a classic script), each its own bundle.
	const graphs = new Map<string, BundleGraph>()
	return {
		name: 'vctrl-bundle-graph',
		apply: 'build',
		writeBundle(options, bundle) {
			const dir = options.dir
			if (!dir)
				this.error(
					'bundleGraph needs `output.dir`: the gates read the graph beside it.'
				)
			const graph = graphs.get(dir) ?? { chunks: {}, stylesheets: [] }
			graphs.set(dir, graph)
			const chunkOf = new Map<string, string>()
			for (const output of Object.values(bundle))
				if (output.type === 'chunk')
					for (const id of output.moduleIds) chunkOf.set(id, output.fileName)

			for (const output of Object.values(bundle)) {
				if (output.type === 'asset') {
					if (
						output.fileName.endsWith('.css') &&
						!graph.stylesheets.includes(output.fileName)
					)
						graph.stylesheets.push(output.fileName)
					continue
				}
				const dynamicImports: DynamicImport[] = []
				for (const id of output.moduleIds)
					for (const target of this.getModuleInfo(id)?.dynamicallyImportedIds ??
						[]) {
						const chunk = chunkOf.get(target)
						if (chunk && chunk !== output.fileName)
							dynamicImports.push({
								module: moduleKey(target),
								importer: moduleKey(id),
								chunk
							})
					}
				graph.chunks[output.fileName] = {
					entry: output.isEntry,
					imports: output.imports.filter((file) => file in bundle),
					dynamicImports
				}
			}
			// A rebuild in the same process (watch mode) empties the directory first:
			// what is no longer on disk is no longer in the graph.
			const onDisk = (file: string) => existsSync(path.join(dir, file))
			graph.stylesheets = graph.stylesheets.filter(onDisk)
			for (const file of Object.keys(graph.chunks))
				if (!onDisk(file)) delete graph.chunks[file]
			writeFileSync(bundleGraphFile(dir), JSON.stringify(graph))
		}
	}
}

export function readBundleGraph(outDir: string): BundleGraph {
	return JSON.parse(readFileSync(bundleGraphFile(outDir), 'utf8'))
}

/** The entries and every chunk they import statically. */
export function firstLoad(
	graph: BundleGraph,
	entries: readonly string[]
): string[] {
	const seen = new Set<string>()
	const pending = [...entries]
	while (pending.length > 0) {
		const file = pending.pop() as string
		if (seen.has(file)) continue
		const chunk = graph.chunks[file]
		if (!chunk) throw new Error(`${file} is not a chunk of this build.`)
		seen.add(file)
		pending.push(...chunk.imports)
	}
	return [...seen].sort()
}

/**
 * Every module the entries can load with `import()`, at any depth, with what
 * each brings past the first load. A target the first load already holds
 * brings nothing and is left out.
 */
export function onDemand(
	graph: BundleGraph,
	entries: readonly string[]
): OnDemand[] {
	const first = new Set(firstLoad(graph, entries))
	const found = new Map<string, OnDemand>()
	const visited = new Set<string>()
	const pending = [...first]
	while (pending.length > 0) {
		const file = pending.pop() as string
		if (visited.has(file)) continue
		visited.add(file)
		for (const { module, importer, chunk } of graph.chunks[file]
			.dynamicImports) {
			const reached = firstLoad(graph, [chunk])
			const files = reached.filter((reachedFile) => !first.has(reachedFile))
			if (files.length === 0) continue
			const known = found.get(module)
			if (known) {
				if (!known.importers.includes(importer)) known.importers.push(importer)
			} else found.set(module, { module, importers: [importer], files })
			pending.push(...reached)
		}
	}
	return [...found.values()].sort((a, b) => a.module.localeCompare(b.module))
}

/** Each file gzipped on its own, summed: what a browser downloads for them. */
export function gzBytes(outDir: string, files: readonly string[]): number {
	return files.reduce(
		(sum, file) =>
			sum +
			gzipSync(readFileSync(path.join(outDir, ...file.split('/')))).length,
		0
	)
}

/** A cap from the named exceptions, else the default. */
export const onDemandCapKB = (
	module: string,
	named: Readonly<Record<string, number>> = {}
) => named[module] ?? ON_DEMAND_CAP_KB

/**
 * A budget that only comes down. A measurement more than `slackKB` under it
 * means room was won, and room left in a budget is spent by the next change
 * that does not have to look: the budget moves down to the measurement.
 */
export function lowerBudgetTo(
	bytes: number,
	budgetKB: number,
	slackKB: number
): number | undefined {
	return bytes < (budgetKB - slackKB) * 1024
		? Math.ceil(bytes / 1024)
		: undefined
}

/**
 * Measures against a limit: over it fails, within 3% warns. Compared in
 * bytes, so half a KB over does not round down to on it.
 */
export function verdict(bytes: number, limitKB: number) {
	if (bytes > limitKB * 1024) return 'over'
	if (bytes > limitKB * WARN_AT * 1024) return 'near'
	return 'within'
}

/*
  A warning annotation lands on the PR's checks; the summary line stays on the
  run page. Outside GitHub Actions the console line is all there is.
*/
export function warnNearBudget(title: string, lines: readonly string[]) {
	console.warn(`\n${lines.join('\n')}`)
	if (process.env['GITHUB_ACTIONS'])
		for (const line of lines)
			console.log(
				`::warning title=${title}::${line}. The next growth fails CI.`
			)
	const summary = process.env['GITHUB_STEP_SUMMARY']
	if (summary)
		appendFileSync(
			summary,
			lines.map((line) => `- ${title}: ${line}\n`).join('')
		)
}
