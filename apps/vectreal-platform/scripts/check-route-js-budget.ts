/**
 * Checks each public route's first-load JavaScript against its budget, and
 * fails the build when three.js or the newsroom articles reach it statically.
 *
 * Run by `build-ci`, right after the build, so CI enforces it on every PR.
 *
 * Twice this year heavy code reached a marketing route and no gate noticed:
 * the home page's static imports carried three.js, React Three Fiber and
 * postprocessing, and later a barrel carried every newsroom article into the
 * home page, the converters and pricing. The bundler warns about neither. Both
 * were found by hand, by walking the static imports from a route's chunk in the
 * emitted build. This is that walk, kept.
 *
 * A route's first load is the client entry, the route's chunk and the chunk of
 * every layout above it up to root, plus every chunk those import statically,
 * gzipped, read from the build's import graph (`bundle-graph.mts`). Counting
 * the route alone let the nav layout, which every marketing page loads, grow
 * 4.7 KB with no budget moving. Dynamic imports load later, on a condition,
 * which is how the 3D on the marketing pages stays off their first load; on
 * the embed, each is capped on its own (`EMBED_ON_DEMAND_KB`).
 *
 * A budget is a limit. A route over its budget fails the build; a route within
 * 3% of it passes with a warning on the PR and a line in the job summary, so
 * the change that eats the last of the headroom is seen before the one that
 * breaks the build. A forbidden module on a first load, or a budgeted route
 * that no longer exists, fails too.
 *
 * A route that is over gets smaller. The number does not move to make a
 * build pass: raising one is a decision with Moritz's OK, with the reason in
 * the PR.
 *
 * The budgets sit a little above the sizes measured on 18 Oct 2026.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
	firstLoad,
	gzBytes,
	lowerBudgetTo,
	onDemand,
	onDemandCapKB,
	readBundleGraph,
	verdict,
	warnNearBudget
} from '../../../bundle-graph.mts'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const CLIENT = path.resolve(
	scriptDir,
	'../../../build/apps/vectreal-platform/client'
)
const ASSETS = path.join(CLIENT, 'assets')

/**
 * Route id, as `app/routes.tsx` gives it, and its budget in KB gzipped.
 * Measured on 18 Oct 2026, once the entry and the layouts were counted: 399,
 * 390, 392, 395, 389, and the two newsroom routes 392 and 400. Home had read
 * 298, because its own chunk never imports the router runtime the entry loads.
 */
const BUDGETS_KB: Record<string, number> = {
	'home-index': 405,
	'routes/layouts/convert-layout': 395,
	'routes/pricing-page/pricing-page': 395,
	'routes/contact-page': 400,
	'routes/docs/index': 395,
	'routes/news-room-page/news-room-page': 395,
	'routes/news-room-page/news-room-article-page': 405,
	// The letter funnel: every visit is a phone scan, often on a slow network.
	'routes/free-model-page': 395,
	'routes/agency-page': 395
}

/**
 * The embed, which runs on merchants' pages, on phones, cold every time.
 * Three.js is its job, so only the size is checked.
 *
 * The promise is 800 KB gz before the first frame. The budget starts at 861,
 * main's first load rounded up to the next KB: 860.0 at f7fc6f185 on 12 Dec
 * 2026, a few bytes over the 860 the old budget held. From there it only
 * comes down: a change that cuts the first load lowers it to the new
 * measurement in the same PR (the gate fails a route more than
 * `EMBED_SLACK_KB` under it). A raise is a decision with Moritz's OK, with
 * the reason in the PR.
 *
 * 752 once `three/examples` left its vendor group: 751.6, under the promise.
 * The loaders a published scene needs load by `import()` once its file is
 * fetched, so they are capped on demand, not here: glTF 13.0 and Draco 2.9 at
 * the default cap, KTX2 23.4 in the table below. A Draco scene's first frame
 * is then 767.5, a KTX2 one's 790.9: still under 800, which is why the budget
 * keeps coming down past it.
 *
 * 690 once the root loaded its consent UI with `import()`: 689.3.
 */
const EMBED_ROUTE = 'routes/embed-page/embed-scene'
const EMBED_BUDGET_KB = 690
const EMBED_TARGET_KB = 800
const EMBED_SLACK_KB = 1

/**
 * On-demand chunks the embed may load past `ON_DEMAND_CAP_KB`, each by the
 * module its `import()` names, at the size in its comment (measured 12 and 13
 * Dec 2026) plus a margin clear of the 3% warning.
 */
const EMBED_ON_DEMAND_KB: Record<string, number> = {
	// Analytics, loaded once a visitor consents; PostHog never starts on the
	// embed itself, but the entry every page shares holds the `import()`.
	// 115.3.
	'posthog-js/dist/module.mjs': 120,
	// The consent banner and preferences dialog with framer-motion and Radix's
	// dialog. The root renders them only off the embed, so a visitor of one
	// never loads them. 63.2.
	'apps/vectreal-platform/app/components/consent/consent-chrome.tsx': 66,
	// Live ambient occlusion, loaded only for a scene whose author turns it on.
	// 103.0.
	'n8ao/dist/N8AO.js': 108,
	// The GLB exporter and JSZip, loaded only to convert an FBX, OBJ or STL
	// source; a published scene is already GLB, so a visitor never loads it.
	// 41.6 since three's GLTFExporter left the first load for it, 31.7 before.
	'packages/core/src/model-exporter/index.ts': 44,
	// The KTX2 loader with its zstd decoder, for a scene with KTX2 textures.
	// 23.4.
	'three/examples/jsm/loaders/KTX2Loader.js': 25,
	// The FBX loader, only to import an FBX source. 19.2.
	'three/examples/jsm/loaders/FBXLoader.js': 21,
	// The TIFF loader and UTIF, only for a TIFF texture beside an FBX or OBJ
	// source. 25.1.
	'three/examples/jsm/loaders/TIFFLoader.js': 27
}

/*
  Which chunk is a route's module comes from React Router's own manifest, not
  from file names: a shared chunk can carry a route's name, as a component
  chunk called pricing sits beside the pricing page's module.
*/
function routeManifest() {
	const [manifest, ...more] = readdirSync(ASSETS).filter((file) =>
		/^manifest-[\w-]+\.js$/.test(file)
	)
	if (!manifest || more.length)
		throw new Error(`Expected one route manifest in ${ASSETS}`)
	const source = readFileSync(path.join(ASSETS, manifest), 'utf8')
	const json = source.slice(source.indexOf('=') + 1).replace(/;\s*$/, '')
	return JSON.parse(json) as {
		entry: { module: string }
		routes: Record<string, { module: string; parentId?: string }>
	}
}

/** What must never be on these first loads, each by a pattern only it emits. */
const FORBIDDEN: Record<string, RegExp> = {
	'three.js': /WebGLRenderer/,
	/*
	  A glob over the articles keys each one by its path. The article page's own
	  lazy glob maps a path to a loader, `"…/x.mdx":()=>…`, and loads one body;
	  any other value under that key is a body already in the chunk.
	*/
	'the newsroom articles': /news-room-page\/articles\/[^"]+\.mdx":(?!\(\)=>)/
}

function main() {
	const graph = readBundleGraph(CLIENT)
	const { entry, routes } = routeManifest()
	const failures: string[] = []
	const nearBudget: string[] = []
	const check = (line: string, bytes: number, limitKB: number) => {
		console.log(line)
		const result = verdict(bytes, limitKB)
		if (result === 'over') failures.push(`${line}, over it`)
		else if (result === 'near') nearBudget.push(`${line}, within 3% of it`)
	}

	for (const [route, budget] of Object.entries({
		...BUDGETS_KB,
		[EMBED_ROUTE]: EMBED_BUDGET_KB
	})) {
		if (!routes[route]) {
			failures.push(`${route}: no such route; was it renamed?`)
			continue
		}
		const modules = [entry.module]
		for (let id: string | undefined = route; id; id = routes[id].parentId)
			modules.push(routes[id].module)
		// The manifest names modules by URL, the graph by file in the output.
		const entries = modules.map((module) => module.replace(/^\//, ''))
		const closure = firstLoad(graph, entries)
		const bytes = gzBytes(CLIENT, closure)
		const kb = (bytes / 1024).toFixed(1)
		const line = `${route}: ${kb} KB gz of ${budget}, ${closure.length} chunks`
		if (route !== EMBED_ROUTE) {
			check(line, bytes, budget)
			const found = new Map<string, string>()
			for (const file of closure) {
				const text = readFileSync(path.join(CLIENT, file), 'utf8')
				for (const [what, marker] of Object.entries(FORBIDDEN))
					if (!found.has(what) && marker.test(text)) found.set(what, file)
			}
			for (const [what, file] of found)
				failures.push(`${route}: ${what} on its first load, via ${file}`)
			continue
		}

		// The embed's budget sits at its measurement, so only over it fails.
		console.log(
			`${line}, ${bytes > EMBED_TARGET_KB * 1024 ? 'aiming for' : 'under'} the ${EMBED_TARGET_KB} promise`
		)
		if (verdict(bytes, budget) === 'over') failures.push(`${line}, over it`)
		const lower = lowerBudgetTo(bytes, budget, EMBED_SLACK_KB)
		if (lower !== undefined)
			failures.push(
				`${line}: the first load came down, so EMBED_BUDGET_KB comes down to ${lower}`
			)
		for (const { module, importers, files } of onDemand(graph, entries)) {
			const chunkBytes = gzBytes(CLIENT, files)
			const capKB = onDemandCapKB(module, EMBED_ON_DEMAND_KB)
			check(
				`${route} on demand ${module}, by import() in ${importers.join(', ')}: ${(chunkBytes / 1024).toFixed(1)} KB gz of ${capKB}`,
				chunkBytes,
				capKB
			)
		}
	}

	if (nearBudget.length) warnNearBudget('Route JS near its budget', nearBudget)
	if (failures.length) {
		console.error(`\n${failures.join('\n')}`)
		process.exit(1)
	}
}

main()
