/**
 * The Lighting tool moves studio lights two ways: the globe, and the Turn
 * grips on the light balloon in the scene, turn the environment and every
 * light together, the Glow and Spot lights around the model with them; a light's knob on the balloon moves that light alone, as
 * its Direction and Height sliders do, and catches on the environment's
 * bright spots so it is easy to keep on them. The deprecated single-light
 * gizmo, which aimed the key light by a position, stays unused.
 *
 * This replaces the guard that the publisher drew no in-scene light handle
 * at all: a knob moves one light exactly as its sliders always could.
 *
 * A source guard: neither the route module nor the panel can be imported by a
 * test without the whole publisher. `light-balloon-state.spec.tsx` proves
 * what the knobs and grips write.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (...path: string[]) =>
	readFileSync(join(import.meta.dirname, ...path), 'utf8')

const LIGHTING =
	'../../components/publisher/sidebars/compose-sidebar/lighting-settings'
const publisher = read('publisher.$sceneId.tsx')
const panel = read(LIGHTING, 'lighting-settings-panel.tsx')
const balloon = read(LIGHTING, 'light-balloon-state.ts')
const store = read('../../lib/stores/publisher-config-store.ts')

describe('the Lighting tool', () => {
	it('never uses the deprecated single-light gizmo', () => {
		for (const prop of [
			'shadowLightEditable',
			'editableLightRole',
			'onShadowLightChange'
		]) {
			expect(publisher).not.toContain(prop)
		}
	})

	it('turns everything from the globe and from a grip, in one draft write', () => {
		expect(panel).toMatch(
			/const turnEverything = useCallback\(\s*\(rotation: number\) =>\s*preview\(\(prev\) => withTurn\(prev, rotation, bounds\)\)/
		)
		expect(panel).toMatch(
			/<LightingGlobe[\s\S]*?rotation=\{wrapDegrees\(environment\.rotation\)\}[\s\S]*?onRotationChange=\{turnEverything\}/
		)
		expect(panel).toMatch(/turn: turnEverything/)
		expect(balloon).toMatch(/turnEverything\(turn\)/)
	})

	it('draws the light balloon, and hears its knobs and grips', () => {
		expect(publisher).toMatch(
			/lightBalloon=\{lightBalloon\}\s+onBalloonLightTurn=\{onBalloonLightTurn\}\s+onBalloonLightOpen=\{onBalloonLightOpen\}\s+onBalloonTurn=\{onBalloonTurn\}/
		)
	})

	it('moves one light from its knob through the draft', () => {
		expect(balloon).toMatch(
			/preview\(\(prev\) => withLight\(prev, lightTurn\.role, lightTurn\.turn\)\)/
		)
		// Never straight to the scene, which would rebake on every move.
		expect(balloon).not.toMatch(/commit\(/)
	})

	it('opens a pressed knob’s light through the panel’s own navigation', () => {
		expect(panel).toMatch(
			/\(role: SceneLightRole\) => navigate\(\[lightViewId\(role\)\]\)/
		)
		expect(panel).toMatch(/open: openStudioLight/)
	})

	it('draws the balloon only while the Lighting tool is open, outside Preview and Look through', () => {
		expect(store).toMatch(
			/const isLightBalloonShownAtom = atom\(\s*\(get\) =>\s*get\(openComposeToolAtom\) === 'lighting' &&\s*!get\(isPreviewModeAtom\) &&\s*!get\(lookThroughAtom\)/
		)
		expect(balloon).toMatch(/get\(isLightBalloonShownAtom\) && panel\s*\?/)
	})

	it('shows every scene light’s chip while the balloon shows, and opens a pressed one', () => {
		expect(publisher).toMatch(
			/const sceneLightsShown = useAtomValue\(isLightBalloonShownAtom\)/
		)
		expect(publisher).toMatch(
			/sceneLightsShown=\{sceneLightsShown\}[\s\S]*?onSceneLightOpen=\{openSceneLight\}/
		)
		expect(panel).toMatch(
			/setLocalLightId\(chipOpened\)\s*navigate\(\[LOCAL_LIGHT_VIEW\]\)/
		)
	})
})
