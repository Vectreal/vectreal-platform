// @vitest-environment jsdom
/**
 * The studio finish as Publish shows it: a switch over the same lighting the
 * Lighting tool writes, with what it costs said beside it.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it, vi } from 'vitest'

import { bakesKey } from '../../../../lib/domain/scene/studio-finish'
import {
	bakePreviewAtom,
	studioFinishPlanAtom
} from '../../../../lib/stores/publisher-config-store'
import { lightingAtom } from '../../../../lib/stores/scene-settings-store'
import { studioFinishCost, StudioFinishToggle } from './studio-finish-toggle'

import type { LightingSettings } from '@vctrl/core'

const document = {}

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		optimizer: { _getDocument: () => document },
		file: null
	})
}))

const report = (baked: string[]) => ({ baked, skipped: [] })

function renderToggle(
	lighting: LightingSettings,
	prepare: (store: ReturnType<typeof createStore>) => void = () => {}
) {
	const store = createStore()
	store.set(lightingAtom, lighting)
	prepare(store)
	render(
		<Provider store={store}>
			<StudioFinishToggle />
		</Provider>
	)
	return store
}

const toggle = () => screen.getByRole('switch', { name: /Studio finish/ })

describe('the studio finish in Publish', () => {
	it('reads off for a scene that does not ask for it, and turns depth on as Lighting does', () => {
		const store = renderToggle({ occlusion: { mode: 'off' } })
		expect(toggle().getAttribute('aria-checked')).toBe('false')

		fireEvent.click(toggle())

		expect(store.get(lightingAtom).occlusion?.mode).toBe('baked')
		expect(toggle().getAttribute('aria-checked')).toBe('true')
	})

	// Existing scenes keep it: the switch shows what they already ask for.
	it('reads on for a scene that asks for it, and turns it off without changing anything else', () => {
		const lit = { role: 'key' as const, azimuth: 30 }
		const store = renderToggle({
			occlusion: { mode: 'baked' },
			bake: { lights: true },
			lights: [lit]
		})
		expect(toggle().getAttribute('aria-checked')).toBe('true')

		fireEvent.click(toggle())

		const lighting = store.get(lightingAtom)
		expect(lighting.occlusion?.mode).toBe('live')
		expect(lighting.bake?.lights).toBe(false)
		expect(lighting.lights).toEqual([lit])
		expect(bakesKey(lighting)).toBeNull()
	})

	// Publish bakes only what the model can take: asking for depth no material
	// takes draws nothing, so the switch reads off and turning it on adds the
	// lights the model can take, leaving depth as it was.
	it('reads off when what the scene asks for cannot be drawn, and adds what can', () => {
		const lit = { role: 'key' as const, azimuth: 30 }
		const store = renderToggle(
			{ occlusion: { mode: 'baked' }, lights: [lit] },
			(store) =>
				store.set(studioFinishPlanAtom, {
					source: { document, passRevision: 0 },
					plan: { occlusion: report([]), lights: report(['body']) },
					inputs: { occlusion: 'o', lights: 'l', both: 'b' }
				})
		)
		expect(toggle().getAttribute('aria-checked')).toBe('false')

		fireEvent.click(toggle())

		const lighting = store.get(lightingAtom)
		expect(lighting.bake?.lights).toBe(true)
		expect(lighting.occlusion?.mode).toBe('baked')
		expect(toggle().getAttribute('aria-checked')).toBe('true')
	})

	it('says so, and cannot be turned on, when nothing in the model can take it', () => {
		renderToggle({ occlusion: { mode: 'off' } }, (store) =>
			store.set(studioFinishPlanAtom, {
				source: { document, passRevision: 0 },
				plan: { occlusion: report([]), lights: report([]) },
				inputs: { occlusion: 'o', lights: 'l', both: 'b' }
			})
		)

		expect(toggle().hasAttribute('disabled')).toBe(true)
		expect(screen.getByText('Nothing in this model can take it.')).toBeTruthy()
	})

	it('gives the time a preview took on this device once one has drawn', () => {
		const lighting: LightingSettings = { occlusion: { mode: 'baked' } }
		renderToggle(lighting, (store) =>
			store.set(bakePreviewAtom, {
				status: 'ready',
				source: {
					document,
					passRevision: 0,
					bakes: JSON.stringify(bakesKey(lighting))
				},
				shown: true,
				reports: { occlusion: report(['body']) },
				durationMs: 8_600
			})
		)

		expect(screen.getByText(studioFinishCost(8_600))).toBeTruthy()
		expect(studioFinishCost(8_600)).toContain('about 9 s')
	})

	it('gives a range before any preview has drawn', () => {
		renderToggle({ occlusion: { mode: 'baked' } })

		expect(screen.getByText(studioFinishCost(undefined))).toBeTruthy()
		expect(studioFinishCost(undefined)).toContain('a few seconds')
	})
})
