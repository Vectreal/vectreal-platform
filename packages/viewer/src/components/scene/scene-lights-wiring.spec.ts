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
			/<SceneLights\s+lighting=\{resolvedLighting\}\s+environmentFiles=\{shownEnvironment\.files\}\s+environmentMap=\{shownEnvironment\.map\}/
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
		expect(lights).toMatch(/if \(!isLit && !hasLocalLights[^)]*\) return null/)
		expect(lights).toContain('const localLights = drawnLocalLights(lighting)')
		expect(lights).toMatch(
			/<SceneLocalLights\s+lights=\{localLights\}\s+environmentLight=\{irradiance \* lighting\.environment\.intensity\}/
		)
		expect(localLights).toContain(
			'light ? localLightCandela(light, environmentLight) : 0'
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

describe('a host that edits lights', () => {
	it('reserves a slot for each, so editing them recompiles nothing', () => {
		expect(viewer).toMatch(
			/reserveLights=\{onShownLocalLightMove !== undefined\}/
		)
		expect(lights).toMatch(/reserve=\{reserveLights\}/)
		expect(lights).toMatch(
			/const slots = studioLightSlots\(lighting, reserveLights\)/
		)
		expect(localLights).toMatch(
			/const \{ glows, spots \} = localLightSlots\(lights, reserve\)/
		)
	})

	it('draws a three light in every slot, a dark one included, which three counts', () => {
		// three counts every visible light, at any intensity.
		expect(localLights).not.toMatch(/visible/)
		expect(localLights).toMatch(
			/const GlowLight = \(\{ light, intensity \}: SlotProps\) => \(\s*<pointLight/
		)
		expect(localLights).toMatch(
			/const SpotLight = \(\{ light, intensity \}: SlotProps\) => \{\s*const \[target\] = useState\(\(\) => new Object3D\(\)\)\s*return \(\s*<>\s*<primitive object=\{target\}[^>]*\/>\s*<spotLight/
		)
	})

	it('keeps the slots mounted before any light is added', () => {
		expect(lights).toMatch(
			/if \(!isLit && !hasLocalLights && !props\.reserveLights\) return null/
		)
		expect(lights).toMatch(
			/\{\(reserveLights \|\| litLights\(lighting\)\.length > 0\) && \(\s*<StudioLightRig/
		)
	})

	it('draws a shadow-casting three light in every studio slot, an empty one included', () => {
		// three counts every visible light and every shadow, at any intensity.
		expect(lights).toMatch(
			/<EmptyLightSlot key=\{slot\} center=\{center\} target=\{target\} \/>/
		)
		const empty = lights.slice(lights.indexOf('const EmptyLightSlot'))
		expect(empty).toMatch(/<directionalLight[^>]*intensity=\{0\}\s+castShadow/)
		// Its shadow map is drawn once, never each frame.
		expect(empty).toMatch(/shadow-autoUpdate=\{false\}\s+shadow-needsUpdate/)
		// A scene light's own `beamVisible` field is not a light's prop.
		expect(lights).not.toMatch(/\bvisible\b/)
	})

	it('keys each lit studio light by its slot while reserving', () => {
		expect(lights).toContain('key={reserveLights ? slot : light.role}')
	})

	it('keys each light by its slot, so a slot’s three light outlives the light in it', () => {
		expect(localLights).toMatch(/key=\{`glow-\$\{slot\}`\}/)
		expect(localLights).toMatch(/key=\{`spot-\$\{slot\}`\}/)
	})

	/*
	  Baked lights are switched on per material, and a material variant puts
	  other materials on the model: without the variant in these effects'
	  dependencies, a swapped-in material keeps its light map dark.
	*/
	it('apply the baked lights again when the model shows another material variant', () => {
		expect(viewer).toMatch(
			/<SceneLights[^>]*materialVariant=\{materialVariants\.shown\}/
		)
		expect(lights).toContain('}, [isLit, drawn, materialVariant])')
		expect(lights).toContain(
			'}, [drawn, signature, intensity, materialVariant])'
		)
		expect(viewer).toMatch(
			/<SceneModel[^>]*materialVariant=\{materialVariants\.shown\}/
		)
	})
})
