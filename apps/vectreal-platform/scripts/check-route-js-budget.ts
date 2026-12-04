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
 * gzipped. Counting the route alone let the nav layout, which every marketing
 * page loads, grow 4.7 KB with no budget moving. Dynamic imports are not
 * followed: they load later, on a condition, which is how the 3D on these pages
 * stays off the first load.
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
import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.resolve(
	scriptDir,
	'../../../build/apps/vectreal-platform/client/assets'
)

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
 * Three.js is its job, so only the size is checked. Measured on 9 Nov 2026
 * at 833.7 KB, once posthog-js left it and app code stopped sharing one
 * catch-all chunk (`vite.config.ts`); 1,054 KB before. Raised from 845 to
 * 850 on 27 Nov 2026 at 845.2 KB, for the read check that drops a camera's
 * unreadable stored limits (#1461): a soft tracker, and validation is never
 * cut to fit it. Raised from 850 to 855 on 29 Nov 2026 at 850.9 KB, for the
 * poster a click-to-load scene shows (#1479). Such a scene now fetches
 * nothing past this chunk until the click; this chunk still carries
 * three.js, and splitting it out is what brings the figure down. Raised from
 * 855 to 856 on 29 Nov 2026 at 855.1 KB, for the poster and loading thumbnail
 * drawing the thumbnail's sizes over its blurred placeholder (#1512).
 * Raised from 856 to 857 on 2 Dec 2026 at 856.1 KB, for the react-router
 * group bump (#1542). Raised from 857 to 858 on 3 Dec 2026 at 857.4 KB,
 * for the hand that shows a first-time visitor how to turn the scene; its
 * motion is a lazy chunk, loaded only while the hint shows. Raised from 858
 * to 859 on 3 Dec 2026 at 858.5 KB (857.5 before), for the ground shadow
 * following a lighting change from the shadow it shows instead of fading out
 * and in: the bake ships in the embed, and the live shadow is part of it.
 * Raised from 859 to 860 on 4 Dec 2026 at 859.4 KB (858.9 before), for
 * cameras inside the model widening their lens on a narrower screen instead
 * of backing off through it.
 */
const EMBED_ROUTE = 'routes/embed-page/embed-scene'
const EMBED_BUDGET_KB = 860

/**
 * The share of its budget at which a route starts to warn: 3% is about 12 KB on
 * a 400 KB route, one component's worth, so the warning arrives a PR early.
 */
const WARN_AT = 0.97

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

const STATIC_IMPORT = /(?:from|import)\s*"\.\/([^"]+\.js)"/g

function staticClosure(files: string[], entries: string[]) {
	const seen = new Set<string>()
	const todo = [...entries]
	while (todo.length) {
		const file = todo.pop() as string
		if (seen.has(file) || !files.includes(file)) continue
		seen.add(file)
		const source = readFileSync(path.join(ASSETS, file), 'utf8')
		for (const [, next] of source.matchAll(STATIC_IMPORT)) todo.push(next)
	}
	return seen
}

function main() {
	const files = readdirSync(ASSETS).filter((file) => file.endsWith('.js'))
	const { entry, routes } = routeManifest()
	const failures: string[] = []
	const nearBudget: string[] = []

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
		const closure = staticClosure(
			files,
			modules.map((module) => path.basename(module))
		)
		let bytes = 0
		const found = new Map<string, string>()
		for (const file of closure) {
			const source = readFileSync(path.join(ASSETS, file))
			bytes += gzipSync(source).length
			const text = source.toString('utf8')
			if (route === EMBED_ROUTE) continue
			for (const [what, marker] of Object.entries(FORBIDDEN))
				if (!found.has(what) && marker.test(text)) found.set(what, file)
		}
		// Compared in bytes: rounded to whole KB first, a route up to half a KB
		// over its budget read as on it and passed.
		const kb = (bytes / 1024).toFixed(1)
		console.log(
			`${route.padEnd(34)} ${kb.padStart(6)} KB gz of ${budget}, ${closure.size} chunks`
		)
		if (bytes > budget * 1024)
			failures.push(`${route}: ${kb} KB gz is over its ${budget} KB budget`)
		else if (bytes > budget * WARN_AT * 1024)
			nearBudget.push(
				`${route}: ${kb} KB gz is within ${Math.round((1 - WARN_AT) * 100)}% of its ${budget} KB budget`
			)
		for (const [what, file] of found)
			failures.push(`${route}: ${what} on its first load, via ${file}`)
	}

	if (nearBudget.length) warnNearBudget(nearBudget)
	if (failures.length) {
		console.error(`\n${failures.join('\n')}`)
		process.exit(1)
	}
}

/*
  A warning annotation lands on the PR's checks; the summary line stays on the
  run page. Outside GitHub Actions the console line is all there is.
*/
function warnNearBudget(lines: string[]) {
	console.warn(`\n${lines.join('\n')}`)
	if (process.env['GITHUB_ACTIONS'])
		for (const line of lines)
			console.log(
				`::warning title=Route JS near its budget::${line}. The next growth fails the build.`
			)
	const summary = process.env['GITHUB_STEP_SUMMARY']
	if (summary)
		appendFileSync(
			summary,
			lines.map((line) => `- Route JS near its budget: ${line}\n`).join('')
		)
}

main()
