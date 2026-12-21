// @vitest-environment jsdom
/**
 * The Materials tool's previews land on the model on screen: the studio
 * finish's baked copy while it is shown, the model itself otherwise. The
 * hidden one is left as it was, whichever way the finish switches.
 */
import { act, render } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import {
	BoxGeometry,
	EventDispatcher,
	Group,
	Mesh,
	MeshStandardMaterial,
	PerspectiveCamera
} from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	materialHoverAtom,
	materialPreviewAtom
} from '../../lib/stores/publisher-config-store'
import { PublisherEditorScene } from './publisher-editor-scene'

import type { MaterialDescription } from '@vctrl/core/material-overrides'
import type { Object3D } from 'three'

const three = vi.hoisted(() => ({
	state: null as null | Record<string, unknown>,
	model: null as null | Object3D
}))

vi.mock('@react-three/fiber', () => ({
	useThree: (select?: (state: unknown) => unknown) =>
		select ? select(three.state) : three.state,
	useFrame: () => undefined
}))
vi.mock('@react-three/drei', () => ({
	GizmoHelper: () => null,
	GizmoViewcube: () => null,
	TransformControls: () => null
}))
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ file: { model: three.model } })
}))
vi.mock('@vctrl/viewer', () => ({ useCanvasCursor: () => undefined }))
vi.mock('./publisher-view-cube', () => ({ PublisherViewCube: () => null }))
vi.mock('./use-local-light-placement', () => ({
	useLocalLightPlacement: () => () => undefined
}))
vi.mock('./use-source-materials', () => ({
	useSourceMaterials: () => ({
		materials: [{ index: 0, name: 'Body' } as MaterialDescription],
		textures: [],
		source: null,
		byFingerprint: false
	})
}))

/** A model of one part whose material is named `Body`, as both models are. */
const modelWithBody = () => {
	const material = new MeshStandardMaterial({ roughness: 0.2 })
	material.name = 'Body'
	const model = new Group()
	model.add(new Mesh(new BoxGeometry(), material))
	return { model, material }
}

const unlit = (material: MeshStandardMaterial) =>
	material.emissive.getHex() === 0 && material.emissiveIntensity === 1

let source: ReturnType<typeof modelWithBody>
let finish: ReturnType<typeof modelWithBody>

beforeEach(() => {
	window.matchMedia = (() => ({
		matches: false
	})) as unknown as typeof window.matchMedia
	document.body.innerHTML = ''
	const canvas = document.createElement('canvas')
	document.body.append(canvas)
	three.state = {
		camera: new PerspectiveCamera(),
		controls: new EventDispatcher(),
		gl: { domElement: canvas },
		get: () => three.state,
		invalidate: () => undefined
	}
	source = modelWithBody()
	finish = modelWithBody()
	three.model = source.model
})

const mount = (displayedModel?: Object3D) => {
	const store = createStore()
	const view = render(
		<Provider store={store}>
			<PublisherEditorScene displayedModel={displayedModel} />
		</Provider>
	)
	const show = (next?: Object3D) =>
		view.rerender(
			<Provider store={store}>
				<PublisherEditorScene displayedModel={next} />
			</Provider>
		)
	return { store, show }
}

describe('PublisherEditorScene material previews', () => {
	it('glows the hovered part on the shown finish, not the hidden model', () => {
		const { store } = mount(finish.model)
		act(() => store.set(materialHoverAtom, 0))
		expect(unlit(finish.material)).toBe(false)
		expect(unlit(source.material)).toBe(true)
	})

	it('shows a dragged value on the shown finish', () => {
		const { store } = mount(finish.model)
		act(() =>
			store.set(materialPreviewAtom, {
				materials: [{ index: 0, name: 'Body' }],
				patch: { roughness: 0.9 }
			})
		)
		expect(finish.material.roughness).toBe(0.9)
		expect(source.material.roughness).toBe(0.2)
	})

	it('moves a preview with the finish, leaving the hidden model unlit', () => {
		const { store, show } = mount(finish.model)
		act(() => store.set(materialHoverAtom, 0))

		show(undefined)
		expect(unlit(source.material)).toBe(false)
		expect(unlit(finish.material)).toBe(true)

		show(finish.model)
		expect(unlit(finish.material)).toBe(false)
		expect(unlit(source.material)).toBe(true)

		act(() => store.set(materialHoverAtom, null))
		expect(unlit(finish.material)).toBe(true)
		expect(unlit(source.material)).toBe(true)
	})
})
