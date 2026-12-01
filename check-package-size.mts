/**
 * Checks one published package's build output against its size budget.
 *
 * Run as `check-size` on each `@vctrl/*` project, after `build-ci`, so CI
 * enforces it on every PR that touches a package.
 *
 * `manifestExternals` in `vite.library.mts` fails a build that inlines a
 * package the manifest declares. What it cannot see is a package the manifest
 * does not declare: rolldown inlines an undeclared import silently, and every
 * host that installs the package ships the copy. Size is where that shows.
 *
 * Two numbers per package:
 * - code: every `.js` and `.css` file, each gzipped, summed. The most a host's
 *   bundler can pull in from this package. An inlined dependency lands here.
 * - files: every file in the build output, raw. The backstop for what the
 *   tarball carries besides docs (`copy-md` adds those later), declarations
 *   included.
 *
 * Over a budget fails; within 3% of one passes with a warning on the PR, so
 * the change that eats the last headroom is seen before the one that fails.
 *
 * A package that is over gets smaller, or the PR names the new budget and why:
 * a budget never moves silently.
 *
 * The budgets sit about 5% above the sizes measured on 27 Nov 2026, built from
 * main at 62adb42 (3.5.0 plus a few days).
 */
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

type Budget = { codeKB: number; filesKB: number }

/** Measured 27 Nov 2026: code KB gz, then files KB raw. */
const BUDGETS: Record<string, Budget> = {
	// 61.5, 435.3
	core: { codeKB: 65, filesKB: 455 },
	// 11.9, 85.9
	hooks: { codeKB: 12.5, filesKB: 90 },
	// 56.0, 397.5; 60.0, 412.8 on 28 Nov with the poster entry
	// (`@vctrl/viewer/poster`, 1.4 KB gz, which a host loads instead of the
	// viewer, not beside it); 63.1, 424.7 on 29 Nov with the editor's camera
	// limits drawing, a 2.6 KB gz chunk only a host passing
	// `cameraLimitsFocus` loads, so code 63 -> 65; 64.6, 437.6 on 29 Nov
	// with the editor's shown camera on main: +1.8 drawing chunk, +1.0
	// index (`shownCameraId`, `onCameraShowReady`), +2.1 types, so files
	// 435 -> 438; 65.2, 439.8 on 29 Nov with the poster and loading
	// thumbnail drawing the thumbnail's sizes over its blurred placeholder
	// (#1512): +0.6 code for the shared image core, +2.2 files with its types,
	// so code 65 -> 66 and files 438 -> 440; 65.2, 335.9 on 30 Nov once
	// only the declarations a types entry reaches ship (39 of 122), so files
	// 440 -> 340; 57.6, 293.5 on 30 Nov with whitespace removed from the
	// ES output (`whitespaceMinified`), so code 66 -> 60 and files 340 -> 300;
	// 60.9, 302.6 on 30 Nov with the shown camera's handles (body, orbit ring,
	// distance) on the shared `EditorHandle` and `viewMoved`: +2.3 gz in the
	// drawing chunk only a host passing `shownCameraId` loads, +0.1 index,
	// +1.0 types, so code 60 -> 61 and files 300 -> 303; 61.6, 304.7 on
	// 30 Nov with the look-at handle sliding over the model and snapping to
	// hotspots: +0.52 drawing chunk, +0.09 the on-demand surface query
	// (`nearestHit`), +0.03 index (`onShownCameraAim`), +0.5 types, so code
	// 61 -> 62 and files 303 -> 305
	// 63.3, 309.8 on 30 Nov with the orbit sphere on the shown camera (knob,
	// turn arc, the sphere revealed on hover, a drag's ghost and trail, the
	// level detent): +1.7 gz all in the drawing chunk only a host passing
	// `shownCameraId` loads (index -0.04), so code 62 -> 64 and files 305 -> 310
	// 63.4, 310.1 on 30 Nov with the orbit knob shared by every drawing
	// (`OrbitKnobHandles`, moved out of the camera's handles): +0.1 gz,
	// +0.3 files for the module and its types, so files 310 -> 311;
	// 64.1, 312.4 on 30 Nov with the one-time orbit hint beside the knob (its
	// arrow and tag, mounted from the drawing chunk; two viewer props), so
	// code 64 -> 65 and files 311 -> 313
	// 66.0, 318.8 on 30 Nov with a local light's handles on the orbit sphere
	// (knob, height circle, turn arc, Distance dot, aim point, Reach dot):
	// +1.7 gz in a chunk only a host passing `shownLocalLightId` loads, the
	// rest in the editor chunks it shares with the camera's handles and in
	// index (the props), so code 65 -> 67 and files 313 -> 320;
	// 66.5, 321.8 on 1 Dec with handles drawn as controls (a disc with an
	// icon over the canvas, faint behind the model) and lines no longer
	// pressable: +0.5 gz, mostly the editor chunk and the disc's styles, so
	// files 320 -> 323
	viewer: { codeKB: 67, filesKB: 323 },
	// 4.7, 38.0; 5.1, 42.1 on 28 Nov with `waiting_for_visitor` and
	// `loadScene()` for scenes that load on click
	embed: { codeKB: 5.4, filesKB: 44 },
	// 4.4, 70.9; 4.8, 76.6 on 29 Nov with the save schema for local lights
	// (`lighting.localLights`), which every scene save is checked against, so
	// code 4.7 -> 5 and files 75 -> 79
	sdk: { codeKB: 5, filesKB: 79 },
	// 19.4, 58.8
	cli: { codeKB: 20.5, filesKB: 62 }
}

const WARN_AT = 0.97

function filesUnder(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const file = path.join(dir, name)
		return statSync(file).isDirectory() ? filesUnder(file) : [file]
	})
}

function main() {
	const name = process.argv[2]
	const budget = BUDGETS[name]
	if (!budget)
		throw new Error(
			`No size budget for "${name}"; expected one of ${Object.keys(BUDGETS).join(', ')}`
		)

	const root = path.resolve(import.meta.dirname, 'build/packages/vctrl', name)
	const files = filesUnder(root)
	const code: { file: string; gz: number }[] = []
	let filesBytes = 0
	for (const file of files) {
		const bytes = readFileSync(file)
		filesBytes += bytes.length
		if (/\.(js|css)$/.test(file))
			code.push({
				file: path.relative(root, file),
				gz: gzipSync(bytes).length
			})
	}
	const codeBytes = code.reduce((sum, { gz }) => sum + gz, 0)

	const failures: string[] = []
	const nearBudget: string[] = []
	for (const [what, bytes, limitKB] of [
		['code', codeBytes, budget.codeKB],
		['files', filesBytes, budget.filesKB]
	] as const) {
		const kb = (bytes / 1024).toFixed(1)
		const unit = what === 'code' ? 'KB gz' : 'KB'
		console.log(
			`@vctrl/${name} ${what.padEnd(5)} ${kb.padStart(6)} ${unit} of ${limitKB}`
		)
		// Compared in bytes, so half a KB over does not round down to on it.
		if (bytes > limitKB * 1024)
			failures.push(
				`@vctrl/${name}: ${what} is ${kb} ${unit}, over its ${limitKB} budget`
			)
		else if (bytes > limitKB * WARN_AT * 1024)
			nearBudget.push(
				`@vctrl/${name}: ${what} is ${kb} ${unit}, within 3% of its ${limitKB} budget`
			)
	}

	if (nearBudget.length) warnNearBudget(nearBudget)
	if (failures.length) {
		// The largest files first: an inlined dependency is usually one of them.
		const largest = code
			.sort((a, b) => b.gz - a.gz)
			.slice(0, 8)
			.map(
				({ file, gz }) =>
					`  ${(gz / 1024).toFixed(1).padStart(6)} KB gz  ${file}`
			)
		console.error(
			`\n${failures.join('\n')}\n\nLargest code files:\n${largest.join('\n')}`
		)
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
				`::warning title=Package near its size budget::${line}. The next growth fails CI.`
			)
	const summary = process.env['GITHUB_STEP_SUMMARY']
	if (summary)
		appendFileSync(
			summary,
			lines.map((line) => `- Package near its size budget: ${line}\n`).join('')
		)
}

main()
