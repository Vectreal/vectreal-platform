/**
 * A click on the model aims the selected camera only while the Camera tool is
 * open and Looks at › Pick a point is armed, through the click resolver
 * hotspots use.
 *
 * A source guard, as for local lights: the click needs a WebGL canvas this
 * runner does not have. `camera-controls-settings-panel.spec.tsx` proves the
 * panel arms it and applies the point; this proves the editor reaches the one
 * from the other.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const scene = readFileSync(
	join(import.meta.dirname, 'publisher-editor-scene.tsx'),
	'utf8'
)

describe('picking where a camera looks, in the editor', () => {
	it('is armed by Pick a point and the open Camera tool together', () => {
		expect(scene).toMatch(
			/isCameraAimArmed =\s*useAtomValue\(cameraAimArmedAtom\) && openComposeTool === 'camera-controls'/
		)
		expect(scene).toMatch(
			/<ClickToPlace\s+isActive=\{isCameraAimArmed\}\s+gizmoGrabbedRef=\{noGizmoRef\}\s+onPick=\{pickCameraAim\}/
		)
	})

	it('takes the view cube away while armed', () => {
		expect(scene).toMatch(
			/!isPlacementArmed &&\s*!isLightPlacementArmed &&\s*!isCameraAimArmed/
		)
	})

	it('hands the point on the model to the panel and disarms', () => {
		const pick = scene.slice(scene.indexOf('const pickCameraAim'))
		expect(pick).toMatch(
			/const point = resolveHotspotAnchor\(ray, modelRoot\)\s*if \(!point\) return\s*store\.set\(cameraAimPickAtom, point\)\s*store\.set\(cameraAimArmedAtom, false\)/
		)
	})
})
