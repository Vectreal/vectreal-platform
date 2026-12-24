/**
 * The publisher's "which tool is active" predicate.
 *
 * This exists because the answer was written by hand three times and one copy
 * got it wrong: the hotspot editor asked `activeComposeTool === 'hotspots'` and
 * kept its gizmo, its click-to-select and its click-to-place alive after the
 * author had closed the drawer - the tool bar stopped highlighting the button
 * while the canvas went on offering the tool. A scene tool has to be scoped to
 * its tool, so the predicate lives in one place and is pinned here.
 */
import { resolveEnvironmentFiles } from '@vctrl/core'
import { createStore } from 'jotai'
import { describe, expect, it } from 'vitest'

import {
	defaultEnvOptions,
	EDITOR_CONTROLS
} from '../../constants/viewer-defaults'
import {
	cameraAimArmedAtom,
	cameraGizmosAtom,
	cameraLimitsDrawingAtom,
	cameraLimitsFocusAtom,
	cameraToolPathAtom,
	enterPreviewModeAtom,
	environmentLoadFailedAtom,
	environmentLoadingAtom,
	settledEnvironmentAtom,
	cameraToolOpenRequestAtom,
	comparedEnvironmentQualityAtom,
	exitPreviewModeAtom,
	isComparingEnvironmentQualityAtom,
	isPreviewModeAtom,
	openCameraInCameraToolAtom,
	openComposeToolAtom,
	openHotspotInHotspotToolAtom,
	processAtom,
	processInitialState,
	selectCameraInSceneAtom,
	shownCameraIdAtom,
	stageLightingAtom,
	viewArrivedAtom,
	viewHasOwnLensAtom,
	viewMovedAtom,
	viewportControlsAtom
} from './publisher-config-store'
import {
	activeHotspotIdAtom,
	cameraAtom,
	controlsAtom,
	environmentAtom,
	exitHotspotCameraAtom,
	hotspotCameraModeAtom,
	hotspotsAtom,
	lightingAtom,
	lookThroughAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom
} from './scene-settings-store'

import type { ProcessState } from '../../types/publisher-config'

const storeWith = (overrides: Partial<ProcessState>) => {
	const store = createStore()
	store.set(processAtom, { ...processInitialState, ...overrides })
	return store
}

describe('openComposeToolAtom', () => {
	it('names the tool whose panel is open', () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true
		})

		expect(store.get(openComposeToolAtom)).toBe('hotspots')
	})

	it('goes null when the drawer closes, though the tool stays selected', () => {
		// Closing a tool flips `showSidebar` and leaves `activeComposeTool` exactly
		// where it was, which is the whole reason reading that field alone is wrong.
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: false
		})

		expect(store.get(processAtom).activeComposeTool).toBe('hotspots')
		expect(store.get(openComposeToolAtom)).toBeNull()
	})

	it('goes null outside compose mode', () => {
		const store = storeWith({
			mode: 'optimize',
			activeComposeTool: 'hotspots',
			showSidebar: true
		})

		expect(store.get(openComposeToolAtom)).toBeNull()
	})

	it('names no tool before the author has opened one', () => {
		// The default is a real tool, not null, which is the other half of the trap.
		const store = createStore()

		expect(processInitialState.activeComposeTool).toBe('lighting')
		expect(store.get(openComposeToolAtom)).toBeNull()
	})

	it('follows the author from one tool to the next', () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true
		})
		store.set(processAtom, (previous) => ({
			...previous,
			activeComposeTool: 'lighting'
		}))

		expect(store.get(openComposeToolAtom)).toBe('lighting')
	})
})

/**
 * Preview mode can be entered from anywhere, so leaving it has to put the
 * publisher back the way the author had it. It used to reopen the Camera tool
 * whatever had been open, because the only way in was the Camera tool.
 */
describe('preview mode', () => {
	it('closes every panel on the way in', () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true
		})

		store.set(enterPreviewModeAtom)

		expect(store.get(isPreviewModeAtom)).toBe(true)
		expect(store.get(processAtom).showSidebar).toBe(false)
		expect(store.get(processAtom).showPublishPanel).toBe(false)
	})

	it('reopens the tool that was open before', () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true
		})

		store.set(enterPreviewModeAtom)
		store.set(exitPreviewModeAtom)

		expect(store.get(isPreviewModeAtom)).toBe(false)
		expect(store.get(openComposeToolAtom)).toBe('hotspots')
	})

	it('reopens the publish panel when that was what was open', () => {
		const store = storeWith({ showPublishPanel: true })

		store.set(enterPreviewModeAtom)
		store.set(exitPreviewModeAtom)

		expect(store.get(processAtom).showPublishPanel).toBe(true)
	})

	it('keeps the first snapshot when entered twice', () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'lighting',
			showSidebar: true
		})

		store.set(enterPreviewModeAtom)
		// A second entry sees the closed panels and must not record them.
		store.set(enterPreviewModeAtom)
		store.set(exitPreviewModeAtom)

		expect(store.get(openComposeToolAtom)).toBe('lighting')
	})

	describe('camera', () => {
		const sceneWithHotspotCamera = () => {
			const store = createStore()
			store.set(cameraAtom, (prev) => ({
				...prev,
				cameras: [
					{ cameraId: 'front', name: 'Front' },
					{ cameraId: 'side', name: 'Side' },
					{ cameraId: 'hotspot-camera-1790000000000-a1b2', name: 'Knob' }
				]
			}))
			// The author left your view on a hotspot's camera.
			store.set(viewCameraIdAtom, 'hotspot-camera-1790000000000-a1b2')
			store.set(selectedCameraIdAtom, 'side')
			return store
		}

		it('starts on the default camera, as a visitor would', () => {
			const store = sceneWithHotspotCamera()

			store.set(enterPreviewModeAtom)

			expect(store.get(viewCameraIdAtom)).toBe('front')
			// The selection is the Camera tool's, and stays.
			expect(store.get(selectedCameraIdAtom)).toBe('side')
		})

		it("puts your view's camera back on the way out", () => {
			const store = sceneWithHotspotCamera()

			store.set(enterPreviewModeAtom)
			// The visitor picks another camera while previewing.
			store.set(viewArrivedAtom, 'side')
			store.set(exitPreviewModeAtom)

			expect(store.get(viewCameraIdAtom)).toBe(
				'hotspot-camera-1790000000000-a1b2'
			)
		})

		it("keeps your view's camera when entered twice", () => {
			const store = sceneWithHotspotCamera()

			store.set(enterPreviewModeAtom)
			store.set(enterPreviewModeAtom)
			store.set(exitPreviewModeAtom)

			expect(store.get(viewCameraIdAtom)).toBe(
				'hotspot-camera-1790000000000-a1b2'
			)
		})
	})
})

/**
 * A hotspot's linked camera is edited in the Camera tool, so the link has to
 * land there with that camera in view, whatever was open before.
 */
describe('viewArrivedAtom', () => {
	it('puts your view on the camera it arrived at, unmoved, leaving the selection', () => {
		const store = createStore()
		store.set(selectedCameraIdAtom, 'side')
		store.set(viewMovedAtom, true)

		store.set(viewArrivedAtom, 'front')

		expect(store.get(viewCameraIdAtom)).toBe('front')
		expect(store.get(viewMovedAtom)).toBe(false)
		expect(store.get(selectedCameraIdAtom)).toBe('side')
	})
})

describe('openCameraInCameraToolAtom', () => {
	it('opens the Camera tool on that camera, leaving your view where it is', () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true,
			showPublishPanel: true
		})

		store.set(openCameraInCameraToolAtom, 'hotspot-camera-1')

		expect(store.get(openComposeToolAtom)).toBe('camera-controls')
		expect(store.get(processAtom).showPublishPanel).toBe(false)
		expect(store.get(selectedCameraIdAtom)).toBe('hotspot-camera-1')
		expect(store.get(viewCameraIdAtom)).toBe('default')
		expect(store.get(cameraToolOpenRequestAtom)).toBe('hotspot-camera-1')
	})
})

/**
 * The hotspot camera mode across the publisher's tools: entered by opening a
 * hotspot's camera in the Camera tool, never by editing the hotspot, and
 * ended by preview so preview never hands back a hotspot's close-up.
 */
describe('the hotspot camera mode across tools', () => {
	const arrangeScene = (overrides: Partial<ProcessState> = {}) => {
		const store = storeWith(overrides)
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', kind: 'scene', initial: true },
				{ cameraId: 'side', name: 'Side', kind: 'scene' },
				{ cameraId: 'handle-cam', name: 'Handle camera', kind: 'hotspot' }
			]
		})
		store.set(hotspotsAtom, [
			{
				id: 'handle',
				name: 'Handle',
				worldPosition: [0, 0, 0],
				visible: true,
				internalOnly: false,
				stylePreset: 'dot',
				linkedCameraId: 'handle-cam'
			}
		])
		store.set(selectedCameraIdAtom, 'side')
		return store
	}

	it('opens the Hotspot tool on a marker clicked on the canvas, view unmoved', () => {
		const store = arrangeScene({ mode: 'compose', showSidebar: false })

		store.set(openHotspotInHotspotToolAtom, 'handle')

		expect(store.get(openComposeToolAtom)).toBe('hotspots')
		expect(store.get(activeHotspotIdAtom)).toBe('handle')
		// Placing writes the hotspot's camera; standing on it would move the view.
		expect(store.get(selectedCameraIdAtom)).toBe('side')
		expect(store.get(hotspotCameraModeAtom)).toBeNull()
	})

	it('opens a hotspot’s camera in the Camera tool, and closing it returns', () => {
		const store = arrangeScene({
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true
		})
		store.set(activeHotspotIdAtom, 'handle')

		store.set(openCameraInCameraToolAtom, 'handle-cam')
		// The Hotspot tool's panel unmounts and drops its selection.
		store.set(activeHotspotIdAtom, null)
		expect(store.get(selectedCameraIdAtom)).toBe('handle-cam')

		// Closing the Camera tool.
		store.set(exitHotspotCameraAtom)
		expect(store.get(selectedCameraIdAtom)).toBe('side')
	})

	it('hands preview the scene camera, not the hotspot’s close-up', () => {
		const store = arrangeScene({
			mode: 'compose',
			activeComposeTool: 'camera-controls',
			showSidebar: true
		})
		store.set(openCameraInCameraToolAtom, 'handle-cam')

		store.set(enterPreviewModeAtom)
		expect(store.get(hotspotCameraModeAtom)).toBeNull()

		store.set(exitPreviewModeAtom)
		expect(store.get(selectedCameraIdAtom)).toBe('side')
	})
})

describe('environmentLoadFailedAtom', () => {
	const studio = { map: 'studio-key', resolution: '1k' } as const

	it('holds for the map that failed while the lighting still names it', () => {
		const store = createStore()
		store.set(lightingAtom, { environment: studio })
		store.set(settledEnvironmentAtom, {
			files: String(
				resolveEnvironmentFiles({
					preset: studio.map,
					environmentResolution: studio.resolution
				})
			),
			failed: true
		})

		expect(store.get(environmentLoadFailedAtom)).toBe(true)
	})

	it('lets go once the lighting names another map', () => {
		const store = createStore()
		store.set(lightingAtom, { environment: studio })
		store.set(settledEnvironmentAtom, {
			files: String(
				resolveEnvironmentFiles({
					preset: studio.map,
					environmentResolution: studio.resolution
				})
			),
			failed: true
		})

		store.set(lightingAtom, { environment: { ...studio, resolution: '4k' } })

		expect(store.get(environmentLoadFailedAtom)).toBe(false)
	})

	it('matches a list of files as the viewer reports it', () => {
		const files = ['/env/px.png', '/env/nx.png']
		const store = createStore()
		store.set(environmentAtom, { ...defaultEnvOptions, files })
		// What the route stores from `environment_load_failed { files }`.
		store.set(settledEnvironmentAtom, {
			files: String([...files]),
			failed: true
		})

		expect(store.get(environmentLoadFailedAtom)).toBe(true)
	})
})

describe('environmentLoadingAtom', () => {
	const studio = { map: 'studio-key', resolution: '1k' } as const
	const noon = { map: 'outdoor-noon', resolution: '1k' } as const
	const filesOf = (environment: typeof studio | typeof noon) =>
		String(
			resolveEnvironmentFiles({
				preset: environment.map,
				environmentResolution: environment.resolution
			})
		)

	it('says nothing before the viewer reports its first map, while its own loader shows', () => {
		const store = createStore()
		store.set(lightingAtom, { environment: noon })

		expect(store.get(environmentLoadingAtom)).toBe(false)
	})

	it('holds while the stage is still on an earlier map, until the new one lights it', () => {
		const store = createStore()
		store.set(lightingAtom, { environment: studio })
		store.set(settledEnvironmentAtom, { files: filesOf(studio), failed: false })
		expect(store.get(environmentLoadingAtom)).toBe(false)

		store.set(lightingAtom, { environment: noon })
		expect(store.get(environmentLoadingAtom)).toBe(true)

		store.set(settledEnvironmentAtom, { files: filesOf(noon), failed: false })
		expect(store.get(environmentLoadingAtom)).toBe(false)
	})

	it('lets go when the new map fails, which the panel says instead', () => {
		const store = createStore()
		store.set(lightingAtom, { environment: noon })
		store.set(settledEnvironmentAtom, { files: filesOf(noon), failed: true })

		expect(store.get(environmentLoadingAtom)).toBe(false)
		expect(store.get(environmentLoadFailedAtom)).toBe(true)
	})
})

describe('comparing environment qualities', () => {
	const comparing = (map: 'studio-natural' | 'night-city') => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'lighting',
			showSidebar: true
		})
		store.set(lightingAtom, {
			environment: { map, quality: 'compressed' }
		})
		store.set(isComparingEnvironmentQualityAtom, true)
		return store
	}

	it('shows the other quality on the stage, and saves the chosen one', () => {
		const store = comparing('studio-natural')
		expect(store.get(comparedEnvironmentQualityAtom)).toBe('lossless')
		expect(store.get(stageLightingAtom).environment?.quality).toBe('lossless')
		expect(store.get(lightingAtom).environment?.quality).toBe('compressed')
	})

	it('compares nothing on a map that loads lossless either way', () => {
		const store = comparing('night-city')
		expect(store.get(comparedEnvironmentQualityAtom)).toBeNull()
		expect(store.get(stageLightingAtom)).toBe(store.get(lightingAtom))
	})

	it('ends with the Lighting tool: no other tool shows an unsaved quality', () => {
		const store = comparing('studio-natural')
		store.set(processAtom, (previous) => ({
			...previous,
			activeComposeTool: 'hotspots'
		}))
		expect(store.get(comparedEnvironmentQualityAtom)).toBeNull()
	})
})

describe('viewportControlsAtom', () => {
	const restricted = {
		enableZoom: false,
		autoRotate: true,
		maxPolarAngle: Math.PI / 4
	}

	it('moves the editor freely, whatever the scene allows visitors', () => {
		const store = createStore()
		store.set(controlsAtom, restricted)

		expect(store.get(viewportControlsAtom)).toBe(EDITOR_CONTROLS)
		expect(EDITOR_CONTROLS).toMatchObject({
			enableZoom: true,
			autoRotate: false,
			maxPolarAngle: Math.PI
		})
	})

	it('applies the scene interaction in preview', () => {
		const store = createStore()
		store.set(controlsAtom, restricted)
		store.set(enterPreviewModeAtom)

		expect(store.get(viewportControlsAtom)).toBe(restricted)

		store.set(exitPreviewModeAtom)
		expect(store.get(viewportControlsAtom)).toBe(EDITOR_CONTROLS)
	})
})

describe('preview keeps the editor view', () => {
	const view = {
		position: [4, 4, 4] as [number, number, number],
		rotation: [0, 0, 0] as [number, number, number],
		target: [1, 1, 1] as [number, number, number],
		fov: 40,
		framingAspect: 16 / 9,
		viewportAspect: 16 / 9
	}

	it("hands back the view entering recorded, with your view's camera put back", () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'opening', name: 'Opening', initial: true },
				{ cameraId: 'detail', name: 'Detail' }
			]
		})
		store.set(viewCameraIdAtom, 'detail')

		store.set(enterPreviewModeAtom, view)
		expect(store.get(viewCameraIdAtom)).toBe('opening')
		expect(store.set(exitPreviewModeAtom)).toEqual({ view, viewMoved: false })
		expect(store.get(viewCameraIdAtom)).toBe('detail')
		// A second exit has nothing left to hand back.
		expect(store.set(exitPreviewModeAtom)).toBeNull()
	})

	it('remembers that the view had moved off the camera', () => {
		const store = createStore()
		store.set(viewMovedAtom, true)
		store.set(enterPreviewModeAtom, view)
		expect(store.set(exitPreviewModeAtom)).toEqual({ view, viewMoved: true })
	})

	it('hands nothing back when entering read no view', () => {
		const store = createStore()
		store.set(enterPreviewModeAtom)
		expect(store.set(exitPreviewModeAtom)).toBeNull()
	})
})

describe('the selected camera’s drawings', () => {
	/** The Camera tool open on `path`, Detail selected, your view on Hero. */
	const cameraTool = (path: string[]) => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'camera-controls',
			showSidebar: true
		})
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'hero', name: 'Hero', initial: true },
				{ cameraId: 'detail', name: 'Detail' }
			]
		})
		store.set(selectedCameraIdAtom, 'detail')
		store.set(viewCameraIdAtom, 'hero')
		store.set(cameraToolPathAtom, path)
		return store
	}

	it('draws the camera while its detail is open and your view is off it', () => {
		const store = cameraTool(['camera'])

		expect(store.get(shownCameraIdAtom)).toBe('detail')
		expect(store.get(cameraLimitsDrawingAtom)).toBeNull()
	})

	it('draws nothing once back on the camera list', () => {
		const store = cameraTool(['camera', 'limits'])
		store.set(cameraLimitsFocusAtom, { control: 'zoom' })

		store.set(cameraToolPathAtom, [])

		expect(store.get(shownCameraIdAtom)).toBeNull()
		expect(store.get(cameraLimitsDrawingAtom)).toBeNull()
	})

	it('draws nothing from inside the camera', () => {
		const store = cameraTool(['camera'])
		store.set(viewCameraIdAtom, 'detail')

		expect(store.get(shownCameraIdAtom)).toBeNull()
	})

	it('draws one drawing at a time: a limit in use owns the camera', () => {
		const store = cameraTool(['camera', 'limits'])
		expect(store.get(shownCameraIdAtom)).toBe('detail')

		store.set(cameraLimitsFocusAtom, { control: 'zoom' })

		expect(store.get(cameraLimitsDrawingAtom)).toEqual({
			control: 'zoom',
			cameraId: 'detail'
		})
		expect(store.get(shownCameraIdAtom)).toBeNull()
	})

	it('draws limits only from the Limits view', () => {
		const store = cameraTool(['camera'])
		store.set(cameraLimitsFocusAtom, { control: 'zoom' })

		expect(store.get(cameraLimitsDrawingAtom)).toBeNull()
		expect(store.get(shownCameraIdAtom)).toBe('detail')
	})

	it('draws nothing in Preview, while looking through, or with the tool closed', () => {
		const preview = cameraTool(['camera', 'limits'])
		preview.set(cameraLimitsFocusAtom, { control: 'zoom' })
		preview.set(enterPreviewModeAtom, null)
		// With the tool panel open in Preview, so only Preview stops it.
		preview.set(processAtom, (prev) => ({ ...prev, showSidebar: true }))
		expect(preview.get(shownCameraIdAtom)).toBeNull()
		expect(preview.get(cameraLimitsDrawingAtom)).toBeNull()

		const lookingThrough = cameraTool(['camera'])
		lookingThrough.set(lookThroughAtom, {
			cameraId: 'detail',
			before: { cameraId: 'detail', name: 'Detail' },
			returnView: null,
			returnViewCameraId: 'hero',
			returnViewMoved: false
		})
		expect(lookingThrough.get(shownCameraIdAtom)).toBeNull()

		const closed = cameraTool(['camera'])
		closed.set(processAtom, (prev) => ({ ...prev, showSidebar: false }))
		expect(closed.get(shownCameraIdAtom)).toBeNull()
	})
})

describe('every camera drawn small', () => {
	/** The Camera tool open, Detail selected, your view on Hero. */
	const cameraTool = () => {
		const store = storeWith({
			mode: 'compose',
			activeComposeTool: 'camera-controls',
			showSidebar: true
		})
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'hero', name: 'Hero', initial: true },
				{ cameraId: 'detail', name: 'Detail' },
				{ cameraId: 'side', name: 'Side' },
				{ cameraId: 'knob-cam', name: 'Knob', kind: 'hotspot' }
			]
		})
		store.set(selectedCameraIdAtom, 'detail')
		store.set(viewCameraIdAtom, 'hero')
		return store
	}

	it('draws every camera, a hotspot’s too, but the one your view is on', () => {
		expect(cameraTool().get(cameraGizmosAtom)).toEqual({
			cameraIds: ['detail', 'side', 'knob-cam'],
			selectedId: null
		})
	})

	it('highlights the camera drawn with its handles, not one merely listed', () => {
		const store = cameraTool()
		store.set(cameraToolPathAtom, ['camera'])
		expect(store.get(cameraGizmosAtom)?.selectedId).toBe('detail')

		// The Limits view draws Detail itself, so no gizmo stands on it.
		store.set(cameraToolPathAtom, ['camera', 'limits'])
		store.set(cameraLimitsFocusAtom, { control: 'zoom' })
		expect(store.get(cameraGizmosAtom)).toEqual({
			cameraIds: ['side', 'knob-cam'],
			selectedId: null
		})
	})

	it('draws none while Pick a point waits for its click', () => {
		const store = cameraTool()
		store.set(cameraToolPathAtom, ['camera'])
		store.set(cameraAimArmedAtom, true)

		expect(store.get(cameraGizmosAtom)).toBeNull()
	})

	it('draws the camera your view is on once you move off it', () => {
		const store = cameraTool()
		store.set(viewMovedAtom, true)

		expect(store.get(cameraGizmosAtom)?.cameraIds).toEqual([
			'hero',
			'detail',
			'side',
			'knob-cam'
		])
	})

	it('draws a hotspot’s camera whether or not it is the selected one', () => {
		const store = cameraTool()
		const ids = () => store.get(cameraGizmosAtom)?.cameraIds
		expect(ids()).toContain('knob-cam')
		store.set(selectedCameraIdAtom, 'knob-cam')
		expect(ids()).toContain('knob-cam')
	})

	it('draws none outside the Camera tool, in Preview or looking through', () => {
		const closed = storeWith({ mode: 'compose', showSidebar: false })
		expect(closed.get(cameraGizmosAtom)).toBeNull()

		const looking = cameraTool()
		looking.set(lookThroughAtom, { cameraId: 'detail' } as never)
		expect(looking.get(cameraGizmosAtom)).toBeNull()

		const preview = cameraTool()
		preview.set(enterPreviewModeAtom)
		expect(preview.get(cameraGizmosAtom)).toBeNull()
	})

	it('selects a clicked camera and opens its detail, leaving your view', () => {
		const store = cameraTool()

		store.set(selectCameraInSceneAtom, 'side')

		expect(store.get(selectedCameraIdAtom)).toBe('side')
		expect(store.get(cameraToolPathAtom)).toEqual(['camera'])
		expect(store.get(viewCameraIdAtom)).toBe('hero')
		expect(store.get(shownCameraIdAtom)).toBe('side')
	})

	it('moves a click from the Limits view to the clicked camera’s detail', () => {
		const store = cameraTool()
		store.set(cameraToolPathAtom, ['camera', 'limits'])

		store.set(selectCameraInSceneAtom, 'side')

		expect(store.get(cameraToolPathAtom)).toEqual(['camera'])
		expect(store.get(cameraGizmosAtom)?.selectedId).toBe('side')
	})

	it('leaves a hotspot’s camera for the scene camera clicked', () => {
		const store = cameraTool()
		store.set(selectCameraInSceneAtom, 'knob-cam')
		expect(store.get(hotspotCameraModeAtom)).not.toBeNull()

		store.set(selectCameraInSceneAtom, 'side')

		expect(store.get(hotspotCameraModeAtom)).toBeNull()
		expect(store.get(selectedCameraIdAtom)).toBe('side')
	})
})

describe('viewHasOwnLensAtom', () => {
	it('is your view off a camera, outside Preview and Look through', () => {
		const store = createStore()
		expect(store.get(viewHasOwnLensAtom)).toBe(false)
		store.set(viewMovedAtom, true)
		expect(store.get(viewHasOwnLensAtom)).toBe(true)

		store.set(lookThroughAtom, { cameraId: 'detail' } as never)
		expect(store.get(viewHasOwnLensAtom)).toBe(false)
		store.set(lookThroughAtom, null)

		store.set(enterPreviewModeAtom)
		store.set(viewMovedAtom, true)
		expect(store.get(viewHasOwnLensAtom)).toBe(false)
	})
})
