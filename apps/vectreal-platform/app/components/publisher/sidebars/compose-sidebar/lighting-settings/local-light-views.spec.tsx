// @vitest-environment jsdom
/**
 * Lights in the scene, in the Lighting tool: adding one asks for its type and
 * then arms a click on the model, which the editor scene carries out; a light
 * just placed opens; its settings edit only that light.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ModelProvider } from '@vctrl/hooks/use-load-model'
import { createStore, Provider } from 'jotai'
import { describe, expect, it } from 'vitest'

import {
	localLightMoveAtom,
	localLightPickAtom,
	localLightPlacementAtom,
	processAtom,
	shownLocalLightIdAtom
} from '../../../../../lib/stores/publisher-config-store'
import { pendingSceneEditsAtom } from '../../../../../lib/stores/scene-history-store'
import { lightingAtom } from '../../../../../lib/stores/scene-settings-store'
import LightingSettings from './lighting-settings-panel'

import type { LocalLightPlacementRequest } from '../../../../../lib/domain/scene/scene-local-light-placement'
import type { LightingSettings as Lighting, SceneLocalLight } from '@vctrl/core'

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

describe('Lights in the scene', () => {
	it('says these lights cast no shadows', () => {
		renderPanel()
		expect(screen.getByText("These lights don't cast shadows.")).toBeTruthy()
	})

	it('asks for the type, then arms a click on the model for it', () => {
		const { store } = renderPanel()

		fireEvent.click(screen.getByRole('button', { name: /Add light/ }))
		fireEvent.click(screen.getByRole('button', { name: /Spot/ }))

		expect(store.get(localLightPlacementAtom)).toMatchObject({
			kind: 'add',
			type: 'spot'
		})
		expect(
			screen.getByText('Click on the model where the light should go.')
		).toBeTruthy()
	})

	it('disarms on Cancel and on Escape', () => {
		const { store } = renderPanel()
		const arm = () => {
			fireEvent.click(screen.getByRole('button', { name: /Add light/ }))
			fireEvent.click(screen.getByRole('button', { name: /Glow/ }))
		}

		arm()
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
		expect(store.get(localLightPlacementAtom)).toBeNull()

		arm()
		fireEvent.keyDown(window, { key: 'Escape' })
		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('applies the click and opens the light it placed', async () => {
		const { store } = renderPanel()
		fireEvent.click(screen.getByRole('button', { name: /Add light/ }))
		fireEvent.click(screen.getByRole('button', { name: /Glow/ }))
		const request = store.get(localLightPlacementAtom)
		if (request?.kind !== 'add') throw new Error('expected an armed add')

		act(() => pick(store, request))

		expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveProperty(
			'value',
			'Glow 1'
		)
		expect(store.get(lightingAtom).localLights).toHaveLength(1)
	})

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

	it('disarms when the author moves to another view', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(
			await screen.findByRole('switch', { name: /Move to a point/ })
		)
		expect(store.get(localLightPlacementAtom)).toEqual({
			kind: 'move',
			id: 'a'
		})

		fireEvent.click(screen.getByRole('button', { name: /Remove light/ }))

		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('leaves Escape in a field to the field', async () => {
		const { store } = renderPanel({ localLights: [glow('a', 'Cabin')] })
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(
			await screen.findByRole('switch', { name: /Move to a point/ })
		)

		fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), {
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
		fireEvent.click(screen.getByRole('button', { name: /Cabin/ }))
		fireEvent.click(
			await screen.findByRole('switch', { name: /Move to a point/ })
		)

		act(() => store.set(lightingAtom, {}))

		expect(
			await screen.findByRole('button', { name: /Add light/ })
		).toBeTruthy()
		expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull()
		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it('disarms when the panel goes', () => {
		const { store, view } = renderPanel()
		fireEvent.click(screen.getByRole('button', { name: /Add light/ }))
		fireEvent.click(screen.getByRole('button', { name: /Glow/ }))

		view.unmount()

		expect(store.get(localLightPlacementAtom)).toBeNull()
	})

	it(`offers no fifth light`, () => {
		renderPanel({ localLights: ['a', 'b', 'c', 'd'].map((id) => glow(id)) })
		expect(
			screen.getByRole('button', { name: /Add light/ }).hasAttribute('disabled')
		).toBe(true)
	})

	it('edits only the light it opened', async () => {
		const { store } = renderPanel({
			localLights: [glow('a', 'Cabin'), glow('b', 'Trunk')]
		})

		fireEvent.click(screen.getByRole('button', { name: /Trunk/ }))
		fireEvent.click(await screen.findByRole('switch', { name: 'On' }))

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
