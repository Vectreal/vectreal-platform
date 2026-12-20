// @vitest-environment jsdom
/**
 * The Lighting tool's two kinds of light, each in its own section with its
 * own Add: the environment lights (Key, Fill, Rim) with the globe, and the
 * scene lights (Glow, Spot), each with its place and an on switch. Add puts a
 * Glow or Spot on the light balloon around the model and opens it; a light's
 * settings edit only that light, and its place reads as its knob's.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { ModelProvider } from '@vctrl/hooks/use-load-model'
import { createStore, Provider } from 'jotai'
import { BoxGeometry, Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'

import {
	placeOf,
	positionAt
} from '../../../../../lib/domain/scene/scene-local-light-placement'
import {
	balloonTurnAtom,
	localLightMoveAtom,
	localLightPickAtom,
	localLightPlacementAtom,
	processAtom,
	sceneLightOpenAtom,
	shownLocalLightIdAtom
} from '../../../../../lib/stores/publisher-config-store'
import { pendingSceneEditsAtom } from '../../../../../lib/stores/scene-history-store'
import { lightingAtom } from '../../../../../lib/stores/scene-settings-store'
import LightingSettings from './lighting-settings-panel'

import type { LocalLightPlacementRequest } from '../../../../../lib/domain/scene/scene-local-light-placement'
import type { LightingSettings as Lighting, SceneLocalLight } from '@vctrl/core'

// A 2 m box at the origin: bounds center [0, 0, 0], radius √3.
const model = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('@vctrl/hooks/use-load-model', async (importActual) => {
	const actual =
		await importActual<typeof import('@vctrl/hooks/use-load-model')>()
	return {
		...actual,
		useModelContext: () => ({
			...actual.useModelContext(),
			file: { model: model.current }
		})
	}
})
model.current = new Mesh(new BoxGeometry(2, 2, 2))
const BOUNDS = {
	center: [0, 0, 0] as [number, number, number],
	radius: Math.sqrt(3)
}

// The sliders and the globe measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const renderPanel = (lighting: Lighting = {}) => {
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

/** What the editor does for a click on the model: hand it to the panel. */
const pick = (
	store: ReturnType<typeof createStore>,
	request: LocalLightPlacementRequest
) => {
	store.set(localLightPickAtom, {
		request,
		hit: { point: [0, 1, 0], normal: [0, 1, 0] },
		radius: 1
	})
	store.set(localLightPlacementAtom, null)
}

const glow = (id: string, name = id): SceneLocalLight => ({
	id,
	name,
	type: 'glow',
	position: [0, 1, 0]
})

const studioKey: Lighting = {
	lights: [{ role: 'key', azimuth: 45, elevation: 35 }]
}

const section = (name: string) =>
	within(
		screen.getByRole('heading', { name }).closest('section') as HTMLElement
	)

describe('the two kinds of light', () => {
	it('lists each kind in its own section, each light with its place', () => {
		renderPanel({ ...studioKey, localLights: [glow('a', 'Cabin')] })
		const rows = (name: string) =>
			section(name)
				.getAllByRole('button', { name: /Key light|Cabin/ })
				.map((row) => row.textContent)
		expect(rows('Environment lights')).toEqual(['Key light45° right · 35° up'])
		expect(rows('Scene lights')).toEqual(['CabinInside · 0.58×'])
		// The globe belongs to the environment lights.
		expect(
			section('Environment lights').getByRole('slider', { name: /Turn/ })
		).toBeTruthy()
	})

	it('moves between scene lights on Up and Down, past each switch', () => {
		renderPanel({ localLights: [glow('a', 'Cabin'), glow('b', 'Porch')] })
		const [cabin, porch] = section('Scene lights').getAllByRole('button', {
			name: /^(Cabin|Porch)/
		})
		act(() => cabin.focus())
		act(() => {
			fireEvent.keyDown(cabin, { key: 'ArrowDown' })
		})
		expect(document.activeElement).toBe(porch)
	})

	it('says a scene has no scene lights yet', () => {
		renderPanel(studioKey)
		expect(section('Scene lights').getByText('None yet.')).toBeTruthy()
	})

	it('opens a scene light whose chip was pressed in the scene', async () => {
		const { store } = renderPanel({
			localLights: [glow('a', 'Cabin'), glow('b', 'Trunk')]
		})
		act(() => store.set(sceneLightOpenAtom, 'b'))

		expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveProperty(
			'value',
			'Trunk'
		)
		expect(store.get(sceneLightOpenAtom)).toBeNull()
	})

	it('turns one light off from its row', () => {
		const { store } = renderPanel({
			...studioKey,
			localLights: [glow('a', 'Cabin'), glow('b', 'Trunk')]
		})
		fireEvent.click(screen.getByRole('switch', { name: 'Trunk on' }))
		fireEvent.click(screen.getByRole('switch', { name: 'Key light on' }))
		const lighting = store.get(lightingAtom)
		expect(lighting.localLights?.map((light) => light.enabled)).toEqual([
			undefined,
			false
		])
		expect(lighting.lights?.[0].enabled).toBe(false)
	})

	it('offers no scene light before the model is measured', () => {
		const loaded = model.current
		model.current = null
		try {
			renderPanel(studioKey)
			expect(
				screen
					.getByRole('button', { name: 'Add scene light' })
					.hasAttribute('disabled')
			).toBe(true)
		} finally {
			model.current = loaded
		}
	})

	it('adds a lamp shining all around on the balloon, and opens it', async () => {
		const { store } = renderPanel(studioKey)
		fireEvent.click(screen.getByRole('button', { name: 'Add scene light' }))

		expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveProperty(
			'value',
			'Lamp 1'
		)
		const [lamp] = store.get(lightingAtom).localLights ?? []
		expect(lamp.type).toBe('glow')
		expect(placeOf(lamp.position, BOUNDS).distance).toBeCloseTo(1)
		const checked = (name: string) =>
			screen.getByRole('radio', { name }).getAttribute('aria-checked')
		expect(checked('All around')).toBe('true')
		// On the balloon, around the model, not inside it.
		expect(checked('Around the model')).toBe('true')
		// No click on the model is asked for.
		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('turns a lamp to shine one way at the model’s center, and back, a step each', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		let writes = 0
		store.sub(lightingAtom, () => writes++)
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(await screen.findByRole('radio', { name: 'One way' }))

		expect(writes).toBe(1)
		const [spot] = store.get(lightingAtom).localLights ?? []
		expect(spot).toMatchObject({ type: 'spot', target: [0, 0, 0] })
		// Its aim, now there.
		expect(screen.getByText('Aims at')).toBeTruthy()

		fireEvent.click(screen.getByRole('radio', { name: 'All around' }))
		expect(writes).toBe(2)
		expect(store.get(lightingAtom).localLights?.[0].type).toBe('glow')
		expect(screen.queryByText('Aims at')).toBeNull()
	})

	it('shows a lamp’s light in the air, with a haze, in one step', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		expect(screen.queryByRole('slider', { name: /Haze/ })).toBeNull()

		let writes = 0
		store.sub(lightingAtom, () => writes++)
		fireEvent.click(await screen.findByRole('switch', { name: /Visible beam/ }))
		expect(writes).toBe(1)
		expect(store.get(lightingAtom).localLights?.[0].beamVisible).toBe(true)
		expect(screen.getByText('Shows its light in the air, as a soft halo.'))
		expect(screen.getByRole('slider', { name: /Haze/ })).toBeTruthy()
	})

	it('shows a beam only for a lamp that shines one way', async () => {
		const spot = renderPanel({
			localLights: [{ ...glow('a', 'Cabin'), type: 'spot' }]
		})
		await openAdvanced(/Cabin/)
		expect(
			await screen.findByRole('slider', { name: /Beam width/ })
		).toBeTruthy()
		spot.view.unmount()

		renderPanel({ localLights: [glow('a', 'Cabin')] })
		await openAdvanced(/Cabin/)
		expect(await screen.findByRole('slider', { name: /Reach/ })).toBeTruthy()
		expect(screen.queryByRole('slider', { name: /Beam width/ })).toBeNull()
	})

	it('stops picking an aim when a lamp goes back to shining all around', async () => {
		const { store } = renderPanel({
			localLights: [{ ...glow('a', 'Cabin'), type: 'spot' }]
		})
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(await screen.findByRole('switch', { name: /Pick a point/ }))
		expect(store.get(localLightPlacementAtom)).toEqual({ kind: 'aim', id: 'a' })

		fireEvent.click(screen.getByRole('radio', { name: 'All around' }))
		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('stops picking an aim when an undo turns the lamp back to all around', async () => {
		const { store } = renderPanel({
			localLights: [{ ...glow('a', 'Cabin'), type: 'spot' }]
		})
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(await screen.findByRole('switch', { name: /Pick a point/ }))

		act(() => store.set(lightingAtom, { localLights: [glow('a', 'Cabin')] }))
		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('adds the first environment light the lighting has none of, and opens it', async () => {
		const { store } = renderPanel(studioKey)
		fireEvent.click(
			screen.getByRole('button', { name: 'Add environment light' })
		)
		// Its own view, not the front page, which has no Remove.
		expect(
			await screen.findByRole('button', { name: /Remove light/ })
		).toBeTruthy()
		expect(store.get(lightingAtom).lights?.map((light) => light.role)).toEqual([
			'key',
			'fill'
		])
	})

	it('offers no fourth environment light', () => {
		renderPanel({
			lights: [{ role: 'key' }, { role: 'fill' }, { role: 'rim' }]
		})
		expect(
			screen
				.getByRole('button', { name: 'Add environment light' })
				.hasAttribute('disabled')
		).toBe(true)
	})

	it('offers no fifth scene light', () => {
		renderPanel({
			...studioKey,
			localLights: ['a', 'b', 'c', 'd'].map((id) => glow(id))
		})
		expect(
			screen
				.getByRole('button', { name: 'Add scene light' })
				.hasAttribute('disabled')
		).toBe(true)
		expect(screen.getByText('A scene can have 4 scene lights.')).toBeTruthy()
	})
})

describe('Turn', () => {
	it('turns the environment in one write and leaves a Glow or Spot where it was placed', () => {
		const placed = positionAt(
			{ azimuth: 10, elevation: 20, distance: 1.5 },
			BOUNDS
		)
		const { store } = renderPanel({
			localLights: [{ ...glow('a', 'Lamp'), position: placed }]
		})

		let writes = 0
		store.sub(lightingAtom, () => writes++)

		// A Turn grip's drag, as the balloon reports it: two moves, then a pause.
		act(() => store.set(balloonTurnAtom, 20))
		act(() => store.set(balloonTurnAtom, 40))
		act(() => {
			for (const flush of store.get(pendingSceneEditsAtom).drafts) flush()
		})

		const lighting = store.get(lightingAtom)
		expect(writes).toBe(1)
		expect(lighting.environment?.rotation).toBe(40)
		expect(lighting.localLights?.[0].position).toEqual(placed)
	})
})

describe('a Glow or Spot’s place', () => {
	it('moves inside the model and back out, keeping its turn and height', async () => {
		const start = positionAt(
			{ azimuth: 60, elevation: 20, distance: 0.5 },
			BOUNDS
		)
		const { store } = renderPanel({
			localLights: [{ ...glow('a', 'Cabin'), position: start }]
		})
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		const flush = () =>
			act(() => {
				for (const flush of store.get(pendingSceneEditsAtom).drafts) flush()
			})
		const placed = () =>
			placeOf(
				store.get(lightingAtom).localLights?.[0].position ?? [0, 0, 0],
				BOUNDS
			)
		const around = await screen.findByRole('radio', {
			name: 'Around the model'
		})
		const inside = screen.getByRole('radio', { name: 'Inside the model' })
		expect(inside.getAttribute('aria-checked')).toBe('true')

		fireEvent.click(around)
		flush()
		expect(placed().distance).toBeCloseTo(1)
		expect(placed().azimuth).toBeCloseTo(60)
		expect(placed().elevation).toBeCloseTo(20)
		// And reads as on the balloon, not a hair inside it.
		expect(around.getAttribute('aria-checked')).toBe('true')

		fireEvent.click(inside)
		flush()
		expect(placed().distance).toBeCloseTo(0.3)
		expect(placed().azimuth).toBeCloseTo(60)
		expect(placed().elevation).toBeCloseTo(20)
	})

	it('aims a Spot at the model’s center', async () => {
		const { store } = renderPanel({
			localLights: [{ ...glow('a', 'Beam'), type: 'spot', target: [1, 1, 1] }]
		})
		fireEvent.click(screen.getByRole('button', { name: /Beam/ }))
		fireEvent.click(await screen.findByRole('button', { name: 'The center' }))
		expect(store.get(lightingAtom).localLights?.[0].target).toEqual([0, 0, 0])
	})
})

/** Opens a light's Advanced view, where Move to a point is. */
const openAdvanced = async (name: RegExp) => {
	fireEvent.click(screen.getByRole('button', { name }))
	fireEvent.click(await screen.findByRole('button', { name: /Advanced/ }))
}

describe('a Glow or Spot', () => {
	it('keeps an edit still settling when a click lands', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
			target: { value: 'Dome' }
		})

		// Within the draft's settle delay.
		act(() => pick(store, { kind: 'move', id: 'a' }))

		const [light] = store.get(lightingAtom).localLights ?? []
		expect(light.name).toBe('Dome')
		expect(light.position).toEqual([0, 1.15, 0])
	})

	it('hands an edit still settling to an undo that comes first', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
			target: { value: 'Dome' }
		})

		act(() => {
			for (const flush of store.get(pendingSceneEditsAtom).drafts) flush()
		})

		expect(store.get(lightingAtom).localLights?.[0].name).toBe('Dome')
	})

	it('disarms Move to a point on Escape, and when the author moves to another view', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		await openAdvanced(/Cabin/)
		const move = await screen.findByRole('switch', { name: /Move to a point/ })
		fireEvent.click(move)
		expect(store.get(localLightPlacementAtom)).toEqual({
			kind: 'move',
			id: 'a'
		})
		fireEvent.keyDown(window, { key: 'Escape' })
		expect(store.get(localLightPlacementAtom)).toBeNull()

		fireEvent.click(move)
		fireEvent.click(screen.getByRole('button', { name: /^Back/ }))

		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('leaves Escape in a field to the field', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		await openAdvanced(/Cabin/)
		fireEvent.click(
			await screen.findByRole('switch', { name: /Move to a point/ })
		)

		fireEvent.keyDown(screen.getAllByRole('spinbutton')[0], {
			key: 'Escape'
		})

		expect(store.get(localLightPlacementAtom)).toEqual({
			kind: 'move',
			id: 'a'
		})
	})

	/*
	  An undo can take away the light whose view is open. The panel goes back
	  to the list rather than show an empty view, and a move armed for that
	  light ends with it.
	*/
	it('leaves the view of a light an undo took away', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		await openAdvanced(/Cabin/)
		fireEvent.click(
			await screen.findByRole('switch', { name: /Move to a point/ })
		)

		act(() => store.set(lightingAtom, {}))

		expect(
			await screen.findByRole('button', { name: 'Add scene light' })
		).toBeTruthy()
		expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull()
		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('disarms when the panel goes', async () => {
		const { store, view } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		await openAdvanced(/Cabin/)
		fireEvent.click(
			await screen.findByRole('switch', { name: /Move to a point/ })
		)

		view.unmount()

		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('edits only the light it opened', async () => {
		const { store } = renderPanel({
			localLights: [glow('a', 'Cabin'), glow('b', 'Trunk')]
		})

		fireEvent.click(screen.getByRole('button', { name: /Trunk/ }))
		fireEvent.click(await screen.findByRole('switch', { name: /^On/ }))

		expect(
			store.get(lightingAtom).localLights?.map((light) => light.enabled)
		).toEqual([undefined, false])
	})

	it('removes the light it opened', async () => {
		const { store } = renderPanel({
			localLights: [glow('a', 'Cabin'), glow('b', 'Trunk')]
		})

		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(await screen.findByRole('button', { name: /Remove light/ }))

		expect(
			store.get(lightingAtom).localLights?.map((light) => light.id)
		).toEqual(['b'])
	})

	it('shows the open light’s handles in the scene, and only while it is open', async () => {
		const { store, view } = renderPanel({
			localLights: [glow('a', 'Cabin'), glow('b', 'Trunk')]
		})
		const openTool = (tool: 'lighting' | 'hotspots') =>
			store.set(processAtom, (state) => ({
				...state,
				mode: 'compose',
				showSidebar: true,
				activeComposeTool: tool
			}))
		openTool('lighting')
		expect(store.get(shownLocalLightIdAtom)).toBeNull()

		fireEvent.click(screen.getByRole('button', { name: /Trunk/ }))
		await screen.findByRole('textbox', { name: 'Name' })
		expect(store.get(shownLocalLightIdAtom)).toBe('b')

		// Another tool takes the handles away, while the panel may still be
		// leaving.
		openTool('hotspots')
		expect(store.get(shownLocalLightIdAtom)).toBeNull()
		openTool('lighting')
		expect(store.get(shownLocalLightIdAtom)).toBe('b')

		fireEvent.click(screen.getByRole('button', { name: 'Back to Lighting' }))
		await screen.findByRole('button', { name: /Cabin/ })
		expect(store.get(shownLocalLightIdAtom)).toBeNull()

		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		await screen.findByRole('textbox', { name: 'Name' })
		view.unmount()
		expect(store.get(shownLocalLightIdAtom)).toBeNull()
	})

	it('applies a drag in the scene through the draft, keeping an edit still settling', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
			target: { value: 'Dome' }
		})

		act(() =>
			store.set(localLightMoveAtom, {
				id: 'a',
				move: { position: [1, 2, 3], reach: 4 }
			})
		)

		const [light] = store.get(lightingAtom).localLights ?? []
		expect(light).toMatchObject({
			name: 'Dome',
			position: [1, 2, 3],
			reach: 4
		})
		expect(store.get(localLightMoveAtom)).toBeNull()
	})
})
