import {
	BoxGeometry,
	Color,
	DirectionalLight,
	Group,
	LinearFilter,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera,
	Scene,
	Texture,
	WebGLRenderTarget,
	type WebGLRenderer
} from 'three'
import { describe, expect, it } from 'vitest'

import { ProgressiveLightMap } from './progressive-light-map'

/** The renderer calls `clear` makes, and nothing that needs a GL context. */
const stubRenderer = () =>
	({
		getClearColor: (target: Color) => target,
		getClearAlpha: () => 1,
		getRenderTarget: () => null,
		setClearColor: () => undefined,
		setRenderTarget: () => undefined,
		clear: () => undefined,
		render: () => undefined
	}) as unknown as WebGLRenderer

describe('ProgressiveLightMap', () => {
	it('silences the scene lights for a frame and puts back what they had then', () => {
		const scene = new Scene()
		const sceneLight = new DirectionalLight('white', 2)
		const bakeLights = new Group()
		const bakeLight = new DirectionalLight('white', 5)
		bakeLights.add(bakeLight)
		scene.add(sceneLight, bakeLights)

		const lightMap = new ProgressiveLightMap(stubRenderer(), scene, 8)
		lightMap.clear(bakeLights)
		// The scene changes the light while the bake runs, without a restart.
		sceneLight.intensity = 3

		lightMap.silenced(() => {
			expect(sceneLight.intensity).toBe(0)
			expect(bakeLight.intensity).toBe(5)
			expect(bakeLights.visible).toBe(true)
		})
		expect(sceneLight.intensity).toBe(3)
		expect(bakeLights.visible).toBe(false)
	})

	it('draws no silenced light’s shadow map during a frame, and puts its updating back', () => {
		const scene = new Scene()
		const sceneLight = new DirectionalLight('white', 2)
		sceneLight.castShadow = true
		sceneLight.shadow.map = new WebGLRenderTarget(1, 1)
		// An editor's empty slot, whose map is drawn once and never again.
		const emptySlot = new DirectionalLight('white', 0)
		emptySlot.shadow.autoUpdate = false
		emptySlot.shadow.map = new WebGLRenderTarget(1, 1)
		const bakeLights = new Group()
		const bakeLight = new DirectionalLight('white', 5)
		bakeLights.add(bakeLight)
		scene.add(sceneLight, emptySlot, bakeLights)
		const lightMap = new ProgressiveLightMap(stubRenderer(), scene, 8)
		lightMap.clear(bakeLights)

		lightMap.silenced(() => {
			expect(sceneLight.shadow.autoUpdate).toBe(false)
			expect(emptySlot.shadow.autoUpdate).toBe(false)
			// The bake's own lights keep drawing theirs.
			expect(bakeLight.shadow.autoUpdate).toBe(true)
		})
		expect(sceneLight.shadow.autoUpdate).toBe(true)
		expect(emptySlot.shadow.autoUpdate).toBe(false)
	})

	it('draws the shadow map of a light that has none yet', () => {
		// A light mounted while the bake runs has no map until three draws one.
		// Skipped, its shadow sampler has no depth map to read, and WebGL
		// rejects the bake's draw, which blanks the light map.
		const scene = new Scene()
		const newLight = new DirectionalLight('white', 2)
		newLight.castShadow = true
		const bakeLights = new Group()
		scene.add(newLight, bakeLights)
		const lightMap = new ProgressiveLightMap(stubRenderer(), scene, 8)
		lightMap.clear(bakeLights)

		lightMap.silenced(() => {
			expect(newLight.intensity).toBe(0)
			expect(newLight.shadow.autoUpdate).toBe(true)
		})
		expect(newLight.shadow.autoUpdate).toBe(true)
	})

	it('silences a light the scene mounts after the bake started', () => {
		const scene = new Scene()
		const bakeLights = new Group()
		scene.add(bakeLights)
		const lightMap = new ProgressiveLightMap(stubRenderer(), scene, 8)
		lightMap.clear(bakeLights)

		const mounted = new DirectionalLight('white', 4)
		scene.add(mounted)
		lightMap.silenced(() => expect(mounted.intensity).toBe(0))
		expect(mounted.intensity).toBe(4)
	})

	it('puts the scene back when a frame throws', () => {
		const scene = new Scene()
		const bakeLights = new Group()
		const light = new DirectionalLight('white', 2)
		const material = new MeshBasicMaterial()
		const model = new Mesh(new BoxGeometry(), material)
		scene.add(bakeLights, light, model)
		const lightMap = new ProgressiveLightMap(stubRenderer(), scene, 8)
		lightMap.clear(bakeLights)

		expect(() =>
			lightMap.silenced(() => {
				throw new Error('frame failed')
			})
		).toThrow('frame failed')
		expect(light.intensity).toBe(2)
		expect(model.material).toBe(material)
		expect(bakeLights.visible).toBe(false)
	})

	it('bakes without the environment, which the hemisphere samples stand in for', () => {
		const scene = new Scene()
		const environment = new Texture()
		scene.environment = environment
		let litBy: Texture | null | undefined
		const renderer = {
			...stubRenderer(),
			render: (rendered: Scene) => {
				litBy = rendered.environment
			}
		} as unknown as WebGLRenderer

		const lightMap = new ProgressiveLightMap(renderer, scene, 8)
		lightMap.update(new Mesh(), new PerspectiveCamera(), 1)
		expect(litBy).toBeNull()
		expect(scene.environment).toBe(environment)
	})

	it('draws the shadow filtered, whichever buffer was written last', () => {
		// The ground plane magnifies this texture; nearest filtering drew every
		// texel as a hard square on a close-up.
		const lightMap = new ProgressiveLightMap(stubRenderer(), new Scene(), 8)
		for (let frame = 0; frame < 2; frame++) {
			expect(lightMap.texture.magFilter).toBe(LinearFilter)
			expect(lightMap.texture.minFilter).toBe(LinearFilter)
			lightMap.update(new Mesh(), new PerspectiveCamera(), 1)
		}
	})
})
