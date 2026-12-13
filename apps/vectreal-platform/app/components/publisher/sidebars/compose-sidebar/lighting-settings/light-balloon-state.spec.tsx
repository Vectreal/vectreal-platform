// @vitest-environment jsdom
/**
 * The light balloon in the scene and the Lighting panel: the panel tells it
 * what to draw, from its draft, and applies what its knobs and grips ask.
 */
import { act, render, renderHook, screen } from '@testing-library/react'
import {
	ENVIRONMENT_LIGHTS,
	LIGHTING_SETUPS,
	resolveLighting,
	type LightingSettings as Lighting
} from '@vctrl/core'
import { ModelProvider } from '@vctrl/hooks/use-load-model'
import { createStore, Provider } from 'jotai'
import { createElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'

import {
	balloonLightOpenAtom,
	balloonLightTurnAtom,
	balloonTurnAtom,
	enterPreviewModeAtom,
	isLightBalloonShownAtom,
	lightingPanelStateAtom,
	processAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	lightingAtom,
	lookThroughAtom
} from '../../../../../lib/stores/scene-settings-store'
import {
	lightBalloonOf,
	setupPlacesOn,
	useLightBalloon
} from './light-balloon-state'
import { withLight } from './lighting-edits'
import LightingSettings from './lighting-settings-panel'

// The sliders and the globe measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const studio = LIGHTING_SETUPS[0].lighting

const renderPanel = (lighting: Lighting = studio) => {
	const store = createStore()
	store.set(lightingAtom, lighting)
	const view = render(
		<Provider store={store}>
			<ModelProvider>
				<LightingSettings />
			</ModelProvider>
		</Provider>
	)
	return { store, view }
}

const keyOf = (lighting: Lighting | undefined) =>
	resolveLighting({ lighting }).lights.find((light) => light.role === 'key')

describe('what the balloon draws', () => {
	it('the studio lights that give light, before the environment’s turn', () => {
		const lighting: Lighting = {
			...studio,
			environment: { ...studio.environment, rotation: 40 }
		}
		const balloon = lightBalloonOf(lighting, 'key')
		const resolved = resolveLighting({ lighting })
		expect(balloon.rotation).toBe(40)
		expect(balloon.openRole).toBe('key')
		expect(balloon.lights.map((light) => light.role)).toEqual(
			resolved.lights
				.filter((light) => light.enabled && light.intensity > 0)
				.map((light) => light.role)
		)
		expect(balloon.lights[0]).toMatchObject({
			name: 'Key light',
			azimuth: keyOf(lighting)?.azimuth
		})
		expect(balloon.brightSpots).toBe(
			ENVIRONMENT_LIGHTS[resolved.environment.map]
		)
	})

	it('each light’s place in every setup on the scene’s map', () => {
		const { environment } = resolveLighting({ lighting: studio })
		const onMap = LIGHTING_SETUPS.filter(
			(setup) =>
				resolveLighting({ lighting: setup.lighting }).environment.map ===
				environment.map
		)
		const places = setupPlacesOn(environment.map)
		expect(places.key).toHaveLength(
			onMap.filter((setup) => keyOf(setup.lighting)).length
		)
		expect(places.key).toContainEqual({
			azimuth: keyOf(studio)?.azimuth,
			elevation: keyOf(studio)?.elevation
		})
		// A map no setup uses has no setup places.
		expect(setupPlacesOn('no-such-map')).toEqual({})
	})
})

describe('the Lighting panel and the balloon', () => {
	it('tells the balloon its draft, and stops when it closes', () => {
		const { store, view } = renderPanel()
		expect(store.get(lightingPanelStateAtom)).toEqual({
			lighting: studio,
			openRole: null
		})
		view.unmount()
		expect(store.get(lightingPanelStateAtom)).toBeNull()
	})

	it('moves one studio light from its knob, in the draft the balloon draws', () => {
		const { store } = renderPanel()
		act(() =>
			store.set(balloonLightTurnAtom, {
				role: 'key',
				turn: { azimuth: 33, elevation: 44 }
			})
		)
		const drawn = store.get(lightingPanelStateAtom)?.lighting
		expect(keyOf(drawn)).toMatchObject({ azimuth: 33, elevation: 44 })
		// Only that light.
		expect(
			resolveLighting({ lighting: drawn }).lights.filter(
				(light) => light.role !== 'key'
			)
		).toEqual(
			resolveLighting({ lighting: studio }).lights.filter(
				(light) => light.role !== 'key'
			)
		)
		expect(store.get(balloonLightTurnAtom)).toBeNull()
	})

	it('turns everything from a grip', () => {
		const { store } = renderPanel()
		act(() => store.set(balloonTurnAtom, 75))
		const drawn = store.get(lightingPanelStateAtom)?.lighting
		expect(resolveLighting({ lighting: drawn }).environment.rotation).toBe(75)
		expect(keyOf(drawn)?.azimuth).toBe(keyOf(studio)?.azimuth)
	})

	it('opens a light whose knob was pressed, which the balloon then shows open', async () => {
		const { store } = renderPanel()
		act(() => store.set(balloonLightOpenAtom, 'key'))
		expect(await screen.findByText('Key light')).toBeTruthy()
		expect(store.get(lightingPanelStateAtom)?.openRole).toBe('key')
		expect(store.get(balloonLightOpenAtom)).toBeNull()
	})
})

const openTool = (
	store: ReturnType<typeof createStore>,
	tool: 'lighting' | 'camera-controls'
) =>
	store.set(processAtom, (state) => ({
		...state,
		mode: 'compose',
		showSidebar: true,
		activeComposeTool: tool
	}))

describe('when the balloon shows', () => {
	it('while the Lighting tool is open, not with another tool', () => {
		const store = createStore()
		openTool(store, 'lighting')
		expect(store.get(isLightBalloonShownAtom)).toBe(true)
		openTool(store, 'camera-controls')
		expect(store.get(isLightBalloonShownAtom)).toBe(false)
	})

	it('not in Preview', () => {
		const store = createStore()
		openTool(store, 'lighting')
		store.set(enterPreviewModeAtom)
		expect(store.get(isLightBalloonShownAtom)).toBe(false)
	})

	it('not while looking through a camera', () => {
		const store = createStore()
		openTool(store, 'lighting')
		store.set(lookThroughAtom, {} as never)
		expect(store.get(isLightBalloonShownAtom)).toBe(false)
	})
})

describe('the balloon the route draws', () => {
	const setUp = () => {
		const store = createStore()
		openTool(store, 'lighting')
		store.set(lightingPanelStateAtom, { lighting: studio, openRole: null })
		const wrapper = ({ children }: { children: ReactNode }) =>
			createElement(Provider, { store }, children)
		const { result } = renderHook(() => useLightBalloon(), { wrapper })
		return { store, result }
	}

	it('stays the same object while nothing it draws changes', () => {
		const { store, result } = setUp()
		const first = result.current.lightBalloon
		expect(first).not.toBeNull()
		// A Strength move: the draft changes, the balloon does not.
		act(() =>
			store.set(lightingPanelStateAtom, {
				lighting: withLight(studio, 'key', { intensity: 0.37 }),
				openRole: null
			})
		)
		expect(result.current.lightBalloon).toBe(first)
	})

	it('follows a light that moves', () => {
		const { store, result } = setUp()
		const first = result.current.lightBalloon
		act(() =>
			store.set(lightingPanelStateAtom, {
				lighting: withLight(studio, 'key', { azimuth: 12 }),
				openRole: null
			})
		)
		expect(result.current.lightBalloon).not.toBe(first)
		expect(result.current.lightBalloon?.lights[0].azimuth).toBe(12)
	})

	it('follows a turn of everything', () => {
		const { store, result } = setUp()
		act(() =>
			store.set(lightingPanelStateAtom, {
				lighting: {
					...studio,
					environment: { ...studio.environment, rotation: 75 }
				},
				openRole: null
			})
		)
		expect(result.current.lightBalloon?.rotation).toBe(75)
	})
})
