// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { Group, Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { exampleSceneById } from '../../lib/samples/example-scenes'
import ExampleSceneClient from './example-scene-client'

import type { Object3D } from 'three'

/* `useGLTF` caches by URL: every caller of one model gets this same scene. */
const cachedScene = new Group().add(new Mesh())
vi.mock('@react-three/drei', () => ({
	useGLTF: () => ({ scene: cachedScene })
}))

const shownModels: Object3D[] = []
const shownPickers: (boolean | undefined)[] = []
const shownZoom: (boolean | undefined)[] = []
vi.mock('@vctrl/viewer', () => ({
	VectrealViewer: ({
		model,
		showMaterialVariantPicker,
		controlsOptions
	}: {
		model: Object3D
		showMaterialVariantPicker?: boolean
		controlsOptions?: { enableZoom?: boolean }
	}) => {
		shownModels.push(model)
		shownPickers.push(showMaterialVariantPicker)
		shownZoom.push(controlsOptions?.enableZoom)
		return null
	}
}))

describe('ExampleSceneClient', () => {
	it('gives each viewer of one model its own copy of the scene', () => {
		// An object has one parent, so two viewers handed the cached scene left
		// the first one empty: the second example on a page took its model.
		const telephoto = exampleSceneById('camera-fov-telephoto')
		const wide = exampleSceneById('camera-fov-wide')
		if (!telephoto || !wide) throw new Error('missing example')

		render(
			<>
				<ExampleSceneClient example={telephoto} />
				<ExampleSceneClient example={wide} />
			</>
		)

		const [first, second] = shownModels
		expect(first).not.toBe(cachedScene)
		expect(second).not.toBe(cachedScene)
		expect(first).not.toBe(second)
		expect(first.children).toHaveLength(cachedScene.children.length)
	})

	it('draws the variant picker only for an example whose presentation turns it on', () => {
		// The home page's chair switches its fabric; the camera examples have none to switch.
		const chair = exampleSceneById('sheen-chair-compressed')
		const telephoto = exampleSceneById('camera-fov-telephoto')
		if (!chair || !telephoto) throw new Error('missing example')
		shownPickers.length = 0

		render(
			<>
				<ExampleSceneClient example={chair} />
				<ExampleSceneClient example={telephoto} />
			</>
		)

		expect(shownPickers.slice(0, 2)).toEqual([true, false])
	})

	it("turns the wheel zoom off where the page asks, and leaves the scene's own setting otherwise", () => {
		// The home page scrolls past the chair: a zoom would take the page's scroll.
		const chair = exampleSceneById('sheen-chair-compressed')
		if (!chair) throw new Error('missing example')
		shownZoom.length = 0

		render(
			<>
				<ExampleSceneClient example={chair} zoom={false} />
				<ExampleSceneClient example={chair} />
			</>
		)

		expect(shownZoom.slice(0, 2)).toEqual([false, true])
	})
})
