/**
 * The viewport fit is wired into the camera layer and kept out of captures.
 *
 * A source guard, because `SceneCamera` needs a WebGL context this package's
 * runner does not have, and dropping any of these calls type-checks cleanly:
 * core's `viewport-framing.spec.ts` keeps passing while a phone crops the
 * subject again, or a thumbnail shrinks.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, path), 'utf8')

const camera = read('scene-camera.tsx')
const flight = read('use-camera-flight.ts')
const model = read('scene-model.tsx')
const viewer = read('../../vectreal-viewer.tsx')

const slice = (source: string, start: string, end: string) =>
	source.slice(
		source.indexOf(start),
		source.indexOf(end, source.indexOf(start))
	)

describe('the camera layer fits what it shows', () => {
	it('resolves every selection for the live viewport, perspective cameras only', () => {
		const resolve = slice(
			camera,
			'export function resolveCameraSelection(',
			'export const SceneCamera'
		)
		expect(resolve).toContain('viewportAspect: viewportAspectOf(sceneCamera)')
	})

	it('starts each framing at the live aspect, before the first pose is shown', () => {
		const init = slice(
			camera,
			'const initializeCamera = useCallback(',
			'applyCameraInstantly(selection)'
		)
		expect(init).toContain(
			'framing.current = new CameraFraming(viewportAspectOf(sceneCamera) ?? 1)'
		)
	})

	it('resets the fit and opens the limits before a bounds fit, which no stored view limits', () => {
		const init = slice(
			camera,
			'const initializeCamera = useCallback(',
			'if (!hasInitialFramingCompleted.current)'
		)
		const reset = init.indexOf(
			'framing.current.reset(viewportAspectOf(sceneCamera) ?? 1)'
		)
		expect(reset).toBeGreaterThan(
			init.indexOf('applyCameraInstantly(selection)')
		)
		expect(init.indexOf('syncConstraints(anchorsOnFit)', reset)).toBeLessThan(
			init.indexOf('applyInitialFraming(')
		)
	})

	it('records the fit of a pose shown at once, before update() clamps it', () => {
		const instant = slice(
			camera,
			'const applyCameraInstantly = useCallback(',
			'const startTransition'
		)
		expect(instant).toContain(
			'framing.current?.show(selection.framing, progress)'
		)
		// The pose shown now wins over a flight still playing, read before it stops.
		expect(instant).toContain('const progress = flight.progress()')
		expect(instant.indexOf('flight.progress()')).toBeLessThan(
			instant.indexOf('flight.stop()')
		)
		expect(instant.indexOf('flight.stop()')).toBeGreaterThan(-1)
		expect(instant.indexOf('flight.stop()')).toBeLessThan(
			instant.indexOf('framing.current?.show(')
		)
		expect(instant.indexOf('syncConstraints()')).toBeGreaterThan(-1)
		expect(instant.indexOf('syncConstraints()')).toBeLessThan(
			instant.indexOf('controls.update?.()')
		)
	})

	it('carries an interrupted flight’s progress into the next one', () => {
		const start = slice(
			camera,
			'const startTransition = useCallback(',
			'const executeViewerCommand'
		)
		expect(start).toContain(
			'framing.current?.fly(selection.framing, flight.progress())'
		)
		expect(start.indexOf('flight.progress()')).toBeLessThan(
			start.indexOf('flight.start(')
		)
	})

	it('reports the progress of the pose the camera holds, not the clock’s', () => {
		expect(flight).toMatch(
			/const progress = useCallback\(\(\) => \{\s*return runtimeRef\.current\?\.shown \?\? null\s*\}/
		)
		const frame = slice(flight, 'useFrame(() => {', 'invalidate()\n\t})')
		expect(frame).toContain(
			'runtime.shown = easeFlightProgress(rawProgress, runtime.flight.easing)'
		)
		expect(frame.indexOf('runtime.shown =')).toBeGreaterThan(
			frame.indexOf('activeCamera.position.copy(frame.position)')
		)
	})

	it('resets the fit before SceneModel’s refit frames the model for this viewport', () => {
		const reset = slice(
			camera,
			'framingReset.current = () => {',
			'return () => {'
		)
		expect(reset.indexOf('flight.stop()')).toBeGreaterThan(-1)
		expect(reset.indexOf('flight.stop()')).toBeLessThan(
			reset.indexOf(
				'framing.current?.reset(viewportAspectOf(sceneCamera) ?? 1)'
			)
		)
		expect(reset).toContain('syncConstraints()')
		const call = model.indexOf('framingReset?.current?.()')
		expect(call).toBeGreaterThan(-1)
		expect(call).toBeLessThan(
			model.indexOf('bounds.refresh(objectRef.current).fit()')
		)
		for (const layer of ['<SceneCamera', '<SceneModel']) {
			const start = viewer.indexOf(layer)
			expect(viewer.slice(start, viewer.indexOf('/>', start))).toContain(
				'framingReset={resetCameraFraming}'
			)
		}
	})

	it('hands the view to the destination when a flight lands', () => {
		expect(camera).toMatch(
			/useCameraFlight\(modelRef, \(\) => \{\s*framing\.current\?\.land\(\)\s*syncConstraints\(\)/
		)
		const landing = slice(flight, 'if (rawProgress >= 1) {', 'invalidate()')
		expect(landing).toContain('onLandRef.current?.()')
	})

	it('refits the view, or both flight ends, on resize', () => {
		const resize = slice(
			camera,
			'const aspect = viewportAspectOf(sceneCamera)',
			'useFrame('
		)
		expect(resize).toMatch(
			/const view = \{ position: camera\.position, target, fov: camera\.fov \}\s*const moved = framing\.current\.refit\(aspect, view, flight\.ends\(\)\)/
		)
		// A camera inside the model refits by its lens.
		expect(resize).toMatch(
			/if \(view\.fov !== camera\.fov\) \{\s*camera\.fov = view\.fov\s*camera\.updateProjectionMatrix\(\)/
		)
		expect(resize).toContain('size.width')
		expect(resize).toContain('size.height')
	})

	it('re-syncs the limits whenever the controls are recreated, fit moved or not', () => {
		const resync = slice(
			camera,
			'// The controls were recreated',
			'useEffect(() => {\n\t\tconst aspect'
		)
		expect(resync).toMatch(
			/hold\.constraints = constraintsFor\(hold\.cameraId\)\s*\}\s*syncConstraints\(\)\s*\}, \[constraintsFor, controls, syncConstraints\]\)/
		)
	})

	it('stores what is on screen without its fit, in snapshots and the opening pose', () => {
		const snapshot = slice(
			camera,
			'const readStoredView =',
			'onCameraSnapshotCaptureReady?.(captureCameraSnapshot)'
		)
		expect(snapshot).toMatch(
			/const captureCameraSnapshot = useCallback<SceneCameraSnapshotCapture>\(\s*async \(\) => readStoredView\(\)/
		)
		expect(snapshot).toMatch(/storedView\.current = readStoredView/)
		expect(snapshot).toMatch(
			/framing\.current\?\.storedPose\(\s*activeCamera\.position,\s*controlsTarget,\s*activeCamera\.fov,\s*activeCamera\.aspect,\s*flight\.progress\(\),\s*boundsOf\(modelRef\.current\)\s*\)/
		)
		expect(snapshot).toContain('viewportAspect: activeCamera.aspect')
		expect(snapshot).toMatch(
			/position: \[stored\.position\.x, stored\.position\.y, stored\.position\.z\]/
		)
		expect(snapshot).toContain('framingAspect: stored.framingAspect')
		// The camera's own lens, not one widened for this viewport.
		expect(snapshot).toContain('fov: stored.fov,')
		// Which fit it carries, for a hotspot camera made from it.
		expect(snapshot).toContain('insideModel: stored.insideModel')

		const opening = slice(
			camera,
			'const completeInitialFraming',
			"type: 'initial_framing_completed'"
		)
		expect(opening).toMatch(
			/framing\.current\.storedPose\(\s*cameraPosition,\s*target,\s*\(sceneCamera as PerspectiveCamera\)\.fov,\s*\(sceneCamera as PerspectiveCamera\)\.aspect,\s*null,\s*boundsOf\(modelRef\.current\)\s*\)/
		)
		expect(opening).toContain('framingAspect: stored.framingAspect')
	})

	it('is handed each camera’s limits by the viewer, and the capture the host’s distances', () => {
		const layer = (tag: string) => {
			const start = viewer.indexOf(tag)
			return viewer.slice(start, viewer.indexOf('/>', start))
		}
		expect(layer('<SceneCamera')).toContain('constraintsFor={constraintsFor}')
		expect(layer('<SceneModel')).toContain(
			'distanceLimits={orbitDistanceLimits}'
		)
	})
})

describe('captures render the pose the viewer shows at their aspect', () => {
	const capture = slice(
		model,
		'if (options.targetCameraId && cameraOptions?.cameras) {',
		'// Two frames let the scene settle'
	)

	// The rule itself is proven in screenshot-pose.spec.ts; this pins that
	// the capture goes through it rather than resolving a pose of its own.
	it('resolves every stored pose through resolveCapturePose, never the live rig', () => {
		expect(capture).not.toContain('resolveCameraPose(')
		expect(capture).not.toContain('resolveCameraSelection(')
		expect(capture.match(/resolveCapturePose\(/g)).toHaveLength(2)
	})

	it('never clamps against the live, view-fitted limits', () => {
		expect(capture).not.toMatch(/limits: controls\s*[},]/)
		expect(capture).toContain(
			'captureOrbitLimits(limits, captureDistanceLimits, 1)'
		)
	})
})

describe('a camera inside the model widens its lens rather than backing off', () => {
	it('is resolved against the model at every selection', () => {
		expect(camera).toMatch(
			/const boundsOf = \(model: null \| Object3D \| undefined\) =>\s*model \? worldBounds\(model, fitBox\) : undefined/
		)
		expect(camera.match(/resolveCameraSelection\(/g)).toHaveLength(7)
		// Six selections, and the two stored poses (snapshot, opening pose).
		expect(camera.match(/boundsOf\(modelRef\.current\)\s*\)/g)).toHaveLength(8)
		expect(camera).toMatch(
			/viewportAspect: viewportAspectOf\(sceneCamera\),\s*modelBounds\s*\}/
		)
	})

	it('keeps the fit owning a widened lens through a lens-only edit', () => {
		const edit = slice(camera, 'if (isLensEdit) {', '} else if (inView')
		// A lens the fit owns takes the new one and widens it, orbited or not.
		expect(edit).toMatch(
			/if \(lens && shown\?\.lens && activeCamera\.fov === fittedFov\(shown\.lens\)\) \{\s*shown\.lens\.fov = lens\.fov\s*activeCamera\.fov = fittedFov\(shown\.lens\)/
		)
		// A view on the camera's own pose that no widening fit holds gets it.
		expect(edit).toMatch(
			/activeCamera\.position\.distanceTo\(selection\.targetPosition\) <\s*POSE_EPSILON\s*\) \{\s*framing\.current\.view = \{ \.\.\.selection\.framing!, lens: \{ \.\.\.lens \} \}\s*activeCamera\.fov = selection\.targetFov/
		)
		// Anywhere else, the stored lens.
		expect(edit).toMatch(
			/\} else \{\s*activeCamera\.fov = lens \? lens\.fov : selection\.targetFov\s*\}/
		)
	})

	it('frames the opening bounds fit with the camera’s own lens', () => {
		const init = slice(camera, 'const initializeCamera', 'applyInitialFraming(')
		expect(init).toMatch(
			/framing\.current\.reset\([^)]*\)[\s\S]*const lens = selection\.framing\?\.lens\s*if \(lens\) \{\s*sceneCamera\.fov = lens\.fov\s*sceneCamera\.updateProjectionMatrix\(\)/
		)
	})

	it('and so are captures and the editor’s camera drawings', () => {
		expect(model).toMatch(/modelBounds: worldBounds\(object\)/)
		const drawing = read('camera-limits-drawing.tsx')
		expect(drawing).toMatch(
			/modelBounds: model \? worldBounds\(model\) : undefined/
		)
		expect(drawing).toMatch(/modelBounds: bounds\s*\}/)
	})
})
