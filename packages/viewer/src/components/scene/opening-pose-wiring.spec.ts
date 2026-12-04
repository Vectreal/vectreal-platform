/**
 * The opening pose is recorded where framing completes and read wherever a
 * camera is selected after it.
 *
 * A source guard, because `SceneCamera` needs a WebGL context this package's
 * runner does not have, and dropping either half type-checks cleanly: the pure
 * rule keeps passing its own tests while a scene's pose-less default camera
 * goes back to being somewhere nothing can return to.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const source = readFileSync(
	join(import.meta.dirname, 'scene-camera.tsx'),
	'utf8'
)

describe('the opening pose is wired into SceneCamera', () => {
	it('applies it to the camera being selected', () => {
		// The resolver's pose math moved to `@vctrl/core`'s scene-camera module.
		const resolver = readFileSync(
			join(
				import.meta.dirname,
				'../../../../core/src/scene-camera/camera-pose.ts'
			),
			'utf8'
		)
		expect(resolver).toContain('withOpeningPose(foundCamera, openingPose)')
		expect(source).toContain('resolveCameraPose(')
	})

	it('records it once framing completes, by either route', () => {
		const record = source.slice(
			source.indexOf('const completeInitialFraming'),
			source.indexOf("type: 'initial_framing_completed'")
		)
		expect(record).toContain('openingPose.current = {')
		expect(source.match(/completeInitialFraming\(\)/g)).toHaveLength(2)
	})

	it('hands it to every selection made after framing', () => {
		// The camera command, the selection effect and Show; initialization runs
		// before any framing, so it has none to pass.
		expect(
			source.match(
				/sceneTransition(?:Ref\.current)?,\s*openingPose\.current,\s*boundsOf\(modelRef\.current\)\s*\)/g
			)
		).toHaveLength(3)
	})

	it('leaves it out of an edit to the camera already in view', () => {
		// Changing a pose-less camera's field of view must not fly it home.
		const edit = source.slice(
			source.indexOf('if (inView?.cameraId === selectionKey) {'),
			source.indexOf('startTransition(selection)')
		)
		expect(edit).toContain('applyCameraInstantly(')
		expect(edit).not.toContain('openingPose')
		expect(edit).not.toContain('applyCameraInstantly(selection)')
	})

	it('forgets it when it unmounts with its content', () => {
		// The viewer owns the ref and outlives SceneCamera, which unmounts with
		// its content before the reset below sees the model go.
		expect(source).toMatch(
			/useEffect\(\(\) => \{\s*return \(\) => \{\s*openingPose\.current = null\s*\}\s*\}, \[openingPose\]\)/
		)
	})

	it('forgets it with the model', () => {
		const reset = source.slice(source.indexOf('if (!hasModel) {'))
		expect(reset.slice(0, reset.indexOf('return'))).toContain(
			'openingPose.current = null'
		)
	})
})

/*
  The pose lives with the viewer, which hands the one ref to the camera that
  records it and to the model that captures from it. A copy in either would
  type-check and leave a screenshot of a pose-less camera rendering the live
  view.
*/
describe('the opening pose is shared with the capture', () => {
	const viewer = readFileSync(
		join(import.meta.dirname, '../../vectreal-viewer.tsx'),
		'utf8'
	)
	const model = readFileSync(
		join(import.meta.dirname, 'scene-model.tsx'),
		'utf8'
	)
	const element = (name: string) =>
		viewer.slice(
			viewer.indexOf(`<${name}`),
			viewer.indexOf('/>', viewer.indexOf(`<${name}`))
		)

	it('is one ref the viewer owns and hands to both', () => {
		expect(viewer).toContain(
			'const openingPose = useRef<OpeningPose | null>(null)'
		)
		expect(element('SceneCamera')).toContain('openingPose={openingPose}')
		expect(element('SceneModel')).toContain('openingPose={openingPose}')
		expect(source).not.toMatch(/useRef<OpeningPose/)
	})

	it('hands the capture the cameras the camera layer flies to', () => {
		expect(element('SceneCamera')).toContain('cameras={aimedCameras}')
		expect(element('SceneModel')).toContain(
			'cameraOptions={captureCameraOptions}'
		)
		expect(viewer).toMatch(
			/const captureCameraOptions = useMemo\(\s*\(\) => \(\{ \.\.\.cameraOptions, cameras: aimedCameras \}\)/
		)
	})

	it('is read by the capture when it resolves its camera', () => {
		const capture = model.slice(
			model.indexOf('const captureScreenshot'),
			model.indexOf('onScreenshotCaptureReady?.(captureScreenshot)')
		)
		expect(capture).toMatch(
			/resolveCapturePose\(\s*cameraOptions\.cameras,\s*targetCameraConfig\.cameraId,\s*live,\s*outputAspect,\s*openingPose\.current,/
		)
	})
})
