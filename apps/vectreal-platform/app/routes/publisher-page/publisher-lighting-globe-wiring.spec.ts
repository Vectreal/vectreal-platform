/**
 * The Lighting tool moves lights two ways: the globe turns the environment
 * and every light together, and a light's knob on the studio dome moves that
 * light alone, as its Direction and Height sliders do. The deprecated
 * single-light gizmo, which aimed the key light by a position, stays unused.
 *
 * A source guard: neither the route module nor the panel can be imported by a
 * test without the whole publisher.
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
const dome = read(LIGHTING, 'use-studio-dome.ts')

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

	it('turns the environment, and with it every light, from the globe', () => {
		expect(panel).toMatch(
			/<LightingGlobe[\s\S]*?rotation=\{wrapDegrees\(environment\.rotation\)\}[\s\S]*?environment: \{ \.\.\.prev\.environment, rotation \}/
		)
	})

	it('moves one light from its knob on the dome, writing only its angles', () => {
		expect(publisher).toMatch(
			/studioDome=\{studioDome\}\s+onStudioLightTurn=\{onStudioLightTurn\}\s+onStudioLightOpen=\{onStudioLightOpen\}/
		)
		expect(dome).toMatch(
			/\(role: SceneLightRole, turn: StudioLightTurn\) =>\s*preview\(\(prev\) => withLight\(prev, role, turn\)\)/
		)
	})

	it('opens the light whose knob is pressed, in the panel’s own path', () => {
		expect(dome).toMatch(/setPath\(\[lightViewId\(role\)\]\)/)
		expect(panel).toMatch(
			/const \[path, setPath\] = useAtom\(lightingToolPathAtom\)/
		)
	})

	it('draws the dome only while the Lighting tool is open, outside Preview and Look through', () => {
		const store = read('../../lib/stores/publisher-config-store.ts')
		expect(store).toMatch(
			/const isStudioDomeShownAtom = atom\(\s*\(get\) =>\s*get\(openComposeToolAtom\) === 'lighting' &&\s*!get\(isPreviewModeAtom\) &&\s*!get\(lookThroughAtom\)/
		)
		expect(dome).toMatch(/if \(!isShown\) return null/)
	})

	it('opens on its root each time the tool opens', () => {
		const sidebar = read('../../components/publisher/sidebars/tool-sidebar.tsx')
		expect(sidebar).toMatch(
			/if \(!isLightingToolOpen\) setLightingToolPath\(\[\]\)/
		)
	})
})
