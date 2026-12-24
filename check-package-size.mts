/**
 * Checks one published package's build output against the promises it makes
 * to the pages that load it.
 *
 * Run as `check-size` on each `@vctrl/*` project, after `build-ci`, so CI
 * enforces it on every PR that touches a package.
 *
 * `manifestExternals` in `vite.library.mts` fails a build that inlines a
 * package the manifest declares. What it cannot see is a package the manifest
 * does not declare: rolldown inlines an undeclared import silently, and every
 * host that installs the package ships the copy. Size is where that shows.
 *
 * Three checks per package, read from the build's import graph
 * (`bundle-graph.mts`):
 * - first load: for every entry a host can import, the entry and every chunk
 *   it imports statically, each gzipped, summed, plus the package's
 *   stylesheet for the main entry (`exports['.']`), which renders with it.
 *   What a page downloads from this package before its first `import()`.
 * - on demand: every chunk an `import()` loads, with whatever it brings past
 *   the first load, under `ON_DEMAND_CAP_KB` each. A prop that is off costs a
 *   page nothing, so an editing feature grows its own chunk, not the first
 *   load, and needs no budget of its own.
 * - files: every file in the build output, raw. The backstop for what the
 *   tarball carries besides docs (`copy-md` adds those later), declarations
 *   included.
 *
 * Over a limit fails; within 3% of one passes with a warning on the PR, so
 * the change that eats the last headroom is seen before the one that fails.
 *
 * A package that is over gets smaller, or the PR names the new limit and why:
 * a limit never moves silently, and its history is the git log of this file.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import {
	firstLoad,
	gzBytes,
	onDemand,
	onDemandCapKB,
	readBundleGraph,
	verdict,
	warnNearBudget
} from './bundle-graph.mts'

/**
 * Each package's promise: `firstLoadKB` gz is the most any one entry loads
 * before its first `import()`; `filesKB` raw is the most the build output
 * carries. A promise is set by what a page can afford, rounded, not by last
 * week's measurement plus a margin; it moves only when that judgement does.
 * The measurement on 12 Dec 2026 (main at f7fc6f185) is noted beside each.
 */
const BUDGETS: Record<string, { firstLoadKB: number; filesKB: number }> = {
	// A browser host loads core's index beside the viewer, so it stays a
	// fraction of the viewer's; its parsers and encoders stay behind `import()`.
	// 42.1 (index), 372.4. 46 since 20 Dec 2026 (Moritz): material edits
	// that remove a texture put the root at 45.02.
	core: { firstLoadKB: 46, filesKB: 455 },
	// Hooks over core for a host's own loading and optimizing UI. 9.6, 66.1.
	hooks: { firstLoadKB: 12, filesKB: 90 },
	// Every embed runs the viewer, on a merchant's page, on a phone, cold: a
	// visitor downloads at most 60 KB gz of it before the first frame, however
	// many editing features grow behind props. 55.6 (index and style.css),
	// 350.3. Files raised from 350 on 18 Dec 2026 (Moritz) for per-material
	// shadows and the material tool after it, and from 360 to 365 on 21 Dec
	// 2026 (Moritz) for the material variant picker, its track and the
	// stepper it shares with the camera switcher (362.8), and from 365 to 367
	// on 21 Dec 2026 (Moritz) for that picker's variant swatches (366.6), and
	// from 367 to 369 for the fade a variant switch makes (368.1), which the
	// staggered entrance of the bottom controls fits in too (368.8), and from
	// 369 to 373 on 22 Dec 2026 (Moritz) for the zoom and turn buttons (372.8),
	// the cap he set for those three together; still far below what an inlined
	// dependency adds.
	viewer: { firstLoadKB: 60, filesKB: 373 },
	// The script tag a merchant pastes, loaded before anything shows. 2.4, 41.0.
	embed: { firstLoadKB: 3, filesKB: 44 },
	// The scene API client and the save schema it checks against. 4.8, 80.0.
	// Files raised from 79 to 84 on 24 Dec 2026 for publishing without a file
	// and what is unpublished, both mostly doc comments in the types.
	sdk: { firstLoadKB: 5, filesKB: 84 },
	// A Node program, read from disk once per command. 20.1, 61.5. Files
	// raised from 62 to 63 on 21 Dec 2026 (Moritz) after #1728's upgrade URL
	// line put them at 62.02, and to 67 on 24 Dec 2026 for the same publish
	// (63.7), whose tool descriptions are most of it.
	cli: { firstLoadKB: 25, filesKB: 67 }
}

function filesUnder(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const file = path.join(dir, name)
		return statSync(file).isDirectory() ? filesUnder(file) : [file]
	})
}

const kbOf = (bytes: number) => (bytes / 1024).toFixed(1)

function main() {
	const name = process.argv[2]
	const budget = BUDGETS[name]
	if (!budget)
		throw new Error(
			`No size budget for "${name}"; expected one of ${Object.keys(BUDGETS).join(', ')}`
		)

	const root = path.resolve(import.meta.dirname, 'build/packages/vctrl', name)
	const graph = readBundleGraph(root)
	const entries = Object.keys(graph.chunks).filter(
		(file) => graph.chunks[file].entry
	)
	const { exports } = JSON.parse(
		readFileSync(path.join(root, 'package.json'), 'utf8')
	) as { exports?: Record<string, { default?: string }> }
	const mainEntry = exports?.['.']?.default?.replace(/^\.\//, '')
	if (graph.stylesheets.length > 0 && !entries.includes(mainEntry ?? ''))
		throw new Error(
			`@vctrl/${name} ships ${graph.stylesheets.join(', ')}, but exports['.'].default names no entry of the build to count it with.`
		)

	const rows: [what: string, bytes: number, limitKB: number, unit: string][] =
		[]
	// Each entry on its own: a host that imports one entry has none of another's
	// chunks loaded, so an on-demand chunk costs the most from the entry that
	// holds the least of it.
	const lazy = new Map<string, { importers: string[]; bytes: number }>()
	for (const entry of entries.sort()) {
		rows.push([
			`first load ${entry}`,
			gzBytes(root, [
				...firstLoad(graph, [entry]),
				...(entry === mainEntry ? graph.stylesheets : [])
			]),
			budget.firstLoadKB,
			'KB gz'
		])
		for (const { module, importers, files } of onDemand(graph, [entry])) {
			const bytes = gzBytes(root, files)
			if (bytes > (lazy.get(module)?.bytes ?? -1))
				lazy.set(module, { importers, bytes })
		}
	}
	for (const [module, { importers, bytes }] of [...lazy].sort())
		rows.push([
			`on demand ${module}, by import() in ${importers.join(', ')}`,
			bytes,
			onDemandCapKB(module),
			'KB gz'
		])
	const files = filesUnder(root)
	rows.push([
		'files',
		files.reduce((sum, file) => sum + statSync(file).size, 0),
		budget.filesKB,
		'KB'
	])

	const failures: string[] = []
	const nearBudget: string[] = []
	for (const [what, bytes, limitKB, unit] of rows) {
		const line = `@vctrl/${name} ${what}: ${kbOf(bytes)} ${unit} of ${limitKB}`
		console.log(line)
		const result = verdict(bytes, limitKB)
		if (result === 'over') failures.push(`${line}, over it`)
		else if (result === 'near') nearBudget.push(`${line}, within 3% of it`)
	}

	if (nearBudget.length)
		warnNearBudget('Package near its size budget', nearBudget)
	if (failures.length) {
		// The largest files first: an inlined dependency is usually one of them.
		const largest = files
			.filter((file) => /\.(js|css)$/.test(file))
			.map((file) => ({ file, gz: gzipSync(readFileSync(file)).length }))
			.sort((a, b) => b.gz - a.gz)
			.slice(0, 8)
			.map(
				({ file, gz }) =>
					`  ${kbOf(gz).padStart(6)} KB gz  ${path.relative(root, file)}`
			)
		console.error(
			`\n${failures.join('\n')}\n\nLargest code files:\n${largest.join('\n')}`
		)
		process.exit(1)
	}
}

main()
