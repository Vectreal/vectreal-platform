/**
 * The scene's lights reach the canvas, measured against the map it shows.
 *
 * A source guard, like `environment-prefetch-wiring.spec.ts`: the lights need
 * a WebGL context this runner does not have. `scene-lighting.spec.ts` proves
 * the rules; this proves the viewer reaches them. A well-tested light rig that
 * nothing mounts, or one measured against a different map than the scene
 * shows, type-checks and passes every unit test.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (file: string) =>
	readFileSync(join(import.meta.dirname, file), 'utf8')

const viewer = read('../../vectreal-viewer.tsx')
const lights = read('scene-lights.tsx')
const localLights = read('scene-local-lights.tsx')

describe('the scene lights', () => {
	it('are mounted from the resolved lighting, with the map the scene loads', () => {
		expect(viewer).toMatch(
			/<SceneLights\s+lighting=\{resolvedLighting\}\s+environmentFiles=\{sceneFiles\}/
		)
		expect(viewer).toMatch(/<SceneShadows\s+lighting=\{resolvedLighting\}/)
	})

	it('measure the map from the loader cache the environment fills', () => {
		expect(lights).toMatch(
			/const texture = useEnvironment\(\{\s*files: useCanvasEnvironmentFiles\(environmentFiles\)\s*\}\)/
		)
		expect(lights).toContain(
			'sceneIrradiance(texture, hostedMap) ?? FALLBACK_IRRADIANCE'
		)
	})

	it('scale each light by its strength, the measured map and its brightness', () => {
		expect(lights).toMatch(
			/light\.intensity \* irradiance \* lighting\.environment\.intensity/
		)
	})

	it('draw the local lights at the same environment light, with or without studio lights', () => {
		expect(lights).toContain('if (!isLit && !hasLocalLights) return null')
		expect(lights).toMatch(
			/<SceneLocalLights\s+lights=\{drawnLocalLights\(lighting\)\}\s+environmentLight=\{irradiance \* lighting\.environment\.intensity\}/
		)
		expect(localLights).toContain(
			'intensity={localLightCandela(light, environmentLight)}'
		)
		// No shadows: the studio lights own every shadow.
		expect(localLights).not.toContain('castShadow')
	})

	it('turn with the environment', () => {
		expect(lights).toContain('rotation={lighting.environment.rotation}')
		expect(lights).toContain('lightDirection(light, rotation)')
	})

	it('apply the baked lights of whatever is drawn, for the lighting shown', () => {
		expect(viewer).toMatch(
			/<SceneLights[^>]*model=\{model\}\s+displayedModel=\{displayedModel\}/
		)
		expect(lights).toContain('displayedModel ?? model')
		expect(lights).toContain(
			'useMemo(() => drawnLightsSignature(lighting), [lighting])'
		)
	})
})
