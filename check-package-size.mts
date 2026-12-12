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

import { codePaths, entryScripts } from './package-code-paths.mts'

/*
  A package with editing features splits its code budget in two: what a
  visitor's page can load (`embedKB`) and the lazy chunks only an editing
  host loads (`editorKB`), so editor growth never buys room on the embed
  path. `editorChunks` names the chunks the editing props load;
  `codePaths` derives the rest from the build.
*/
type Budget =
	| { codeKB: number; filesKB: number }
	| {
			embedKB: number
			editorKB: number
			editorChunks: readonly string[]
			filesKB: number
	  }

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
	// 66.6, 322.0 on 1 Dec with handles drawn as controls (a disc with an
	// icon over the canvas, faint behind the model) and lines no longer
	// pressable: +0.5 gz, mostly the editor chunk and the disc's styles, so
	// files 320 -> 323
	// From 1 Dec the code budget is two: 55.7 embed path (every entry, the
	// stylesheet and the chunks they load) and 11.2 editor chunks, so 57.5
	// and 11.5, about 3% each, so each editor PR still to come names its own
	// increase. On 30 Nov after the trim (fc95931) they were 54.8 and 3.6:
	// the editor handles since then (#1538-#1554) added 7.6 to the editor
	// chunks and 0.9 to the embed path.
	// 1 Dec, the light balloon (`lightBalloon`): editor 11.2 -> 13.9 (its
	// chunk is 2.65), embed path unchanged at 55.7, files 333.6; so, at
	// about 3% each, editor 11.5 -> 14.3 and files 323 -> 343.
	// 2 Dec, every camera drawn small in the Camera tool (`cameraGizmos`,
	// its own chunk; the selected camera's real-size body and cone gone):
	// editor 15.4, embed path 55.8, files 338.8; so editor 14.3 -> 15.9 and
	// files 343 -> 349.
	// 2 Dec, guides that fade from the camera or light and the Distance
	// grip under the knob (the wire sphere gone): editor 16.0, so 15.9 ->
	// 16.5; embed path and files within theirs.
	// 3 Dec, every scene light drawn as a square chip slid across the floor,
	// with a drop line and a Height grip (`sceneLightsShown`), in place of
	// the open light's orbit knob: editor 16.4 -> 17.1, embed path 55.8 and
	// files 343.4 within theirs; so editor 16.5 -> 17.6.
	// 3 Dec, a scene light's beam in the air (`beamVisible`), in its own
	// chunk loaded only for a scene that shows one, which the embed path
	// counts as a chunk a visitor's page can load: embed path 56.3 -> 57.6
	// (the chunk is 1.3, index unchanged), files 345.9 -> 348.7; then the
	// ground bake's faster settle (#1592), embed 57.8 and files 351.1; so,
	// at about 3% each, embed 57.5 -> 59.5 and files 349 -> 362.
	// Then the editor's guides drawn by the viewer's own `GuideLine`, which
	// keeps its shader while a guide moves (drei's `Line` relinked one per
	// move): editor 17.2 -> 18.1, the line now in an editor chunk of its own,
	// embed path unchanged; so editor 17.6 -> 18.6.
	// 3 Dec, the hand that shows a first-time visitor how to turn the scene
	// (`interaction-demo`, a chunk loaded only while the hint shows, 1.1;
	// the hint's demo state in index, 0.5): embed path 57.8 -> 59.7, files
	// 355.6 within its budget; so embed 59.5 -> 61.5.
	// 3 Dec, one layer for the visitor controls that a host insets from the
	// right (`--vctrl-viewer-chrome-inset-right`), so the Publisher's panel
	// lies over a canvas that keeps its size (#1611): files 362.0 -> 362.7,
	// embed path 61.2 within its budget; so files 362 -> 363.
	// Then `interactionHintMode` (the Publisher's hint stays while Hints is
	// on) and its README row: files 362.7 -> 363.0, at the edge of 363,
	// embed path 61.3 within its budget; so files 363 -> 364.
	// 4 Dec, cameras inside the model widen their lens on a narrower viewport
	// instead of backing off (the rule is in core; the viewer passes the
	// model's bounds and applies the lens, and a snapshot says which fit it
	// carries): files 363.5 -> 364.6, embed path 61.4 -> 61.6, over its budget,
	// editor 18.2 unchanged; so files 364 -> 366 and embed 61.5 -> 62.
	// 4 Dec, the shown camera's separate Turn and Height handles beside it,
	// placed on screen clear of the Distance grip, with the free move on its
	// body (#1627 took the orbit hint out first): editor 17.6 -> 18.7, over
	// its budget, files 362.2 -> 365.2 within its budget, embed path 61.5
	// unchanged; so editor 18.6 -> 18.8.
	// 12 Dec, only the declarations an entry reaches ship, statement by
	// statement rather than file by file (`prunedDeclarations`): files
	// 365.3 -> 335.9 at 2b55a3d, so files 366 -> 350, clear of the 3% warning.
	viewer: {
		embedKB: 62,
		editorKB: 18.8,
		// Loaded by `cameraLimitsFocus` and `shownCameraId`, `cameraGizmos`,
		// `shownLocalLightId` and `sceneLightsShown`, `lightBalloon` and
		// `shadowLightEditable`.
		editorChunks: [
			'camera-gizmos',
			'camera-limits-drawing',
			'light-balloon-drawing',
			'local-light-drawing',
			'shadow-light-gizmo'
		],
		filesKB: 350
	},
	// 4.7, 38.0; 5.1, 42.1 on 28 Nov with `waiting_for_visitor` and
	// `loadScene()` for scenes that load on click
	embed: { codeKB: 5.4, filesKB: 44 },
	// 4.4, 70.9; 4.8, 76.6 on 29 Nov with the save schema for local lights
	// (`lighting.localLights`), which every scene save is checked against, so
	// code 4.7 -> 5 and files 75 -> 79
	sdk: { codeKB: 5, filesKB: 79 },
	// 19.4, 58.8; 20.6, 61.7 on 3 Dec once `update_scene_settings` names the
	// visitor controls, a camera's own auto rotate and double-click focus and
	// the Publisher's transition names, so code 20.5 -> 21
	cli: { codeKB: 21, filesKB: 62 }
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
				// Forward-slashed, as the build's specifiers and `exports` are.
				file: path.relative(root, file).replaceAll(path.sep, '/'),
				gz: gzipSync(bytes).length
			})
	}
	const gzOf = (files: readonly string[]) =>
		code
			.filter(({ file }) => files.includes(file))
			.reduce((sum, { gz }) => sum + gz, 0)

	const rows: [what: string, bytes: number, limitKB: number][] = []
	if ('editorChunks' in budget) {
		const scripts = code
			.map(({ file }) => file)
			.filter((file) => file.endsWith('.js'))
		const { exports } = JSON.parse(
			readFileSync(path.join(root, 'package.json'), 'utf8')
		) as { exports: Record<string, unknown> }
		const { embed, editor } = codePaths(
			new Map(
				scripts.map((file) => [
					file,
					readFileSync(path.join(root, ...file.split('/')), 'utf8')
				])
			),
			entryScripts(exports, scripts),
			budget.editorChunks
		)
		const styles = code
			.map(({ file }) => file)
			.filter((file) => file.endsWith('.css'))
		rows.push(
			['embed', gzOf([...embed, ...styles]), budget.embedKB],
			['editor', gzOf(editor), budget.editorKB]
		)
	} else {
		rows.push(['code', gzOf(code.map(({ file }) => file)), budget.codeKB])
	}
	rows.push(['files', filesBytes, budget.filesKB])

	const failures: string[] = []
	const nearBudget: string[] = []
	for (const [what, bytes, limitKB] of rows) {
		const kb = (bytes / 1024).toFixed(1)
		const unit = what === 'files' ? 'KB' : 'KB gz'
		console.log(
			`@vctrl/${name} ${what.padEnd(6)} ${kb.padStart(6)} ${unit} of ${limitKB}`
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
