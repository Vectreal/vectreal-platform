// @vitest-environment jsdom
/**
 * A Compose tool that edits data the model may lack shows only while the
 * model has it, and an open tool the model has nothing for closes.
 */
import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { AnimationClip } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resolveAnimationDraft } from '../../../../lib/domain/scene/scene-animation-draft'
import { processAtom } from '../../../../lib/stores/publisher-config-store'
import { animationDriftAtom } from '../../../../lib/stores/scene-settings-store'
import { useAvailableComposeTools } from './use-available-compose-tools'

import type { ComposeTool } from '../../../../types/publisher-config'
import type { ReactNode } from 'react'

const model = vi.hoisted(() => ({
	file: null as null | { animations: unknown[] },
	source: null as null | Uint8Array,
	variants: null as null | { names: string[] }
}))

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		file: model.file,
		optimizer: { getSource: () => model.source }
	})
}))
vi.mock('../../use-source-materials', () => ({
	useSourceMaterialVariants: () => model.variants
}))

/** A saved clip's config, as a drift report names one. */
const walkConfig = () =>
	resolveAnimationDraft(undefined, [new AnimationClip('Walk', 1, [])]).settings
		.clips[0]

const ALWAYS: ComposeTool[] = [
	'lighting',
	'background',
	'materials',
	'camera-controls',
	'hotspots'
]

const runHook = (store: ReturnType<typeof createStore>) =>
	renderHook(() => useAvailableComposeTools().map(({ value }) => value), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
	})

const openTool = (store: ReturnType<typeof createStore>, tool: ComposeTool) =>
	store.set(processAtom, (process) => ({
		...process,
		mode: 'compose',
		activeComposeTool: tool,
		showSidebar: true
	}))

beforeEach(() => {
	model.file = { animations: [] }
	model.source = new Uint8Array([1])
	model.variants = null
})

describe('useAvailableComposeTools', () => {
	it('leaves out Variants and Animation for a model with neither', () => {
		const { result } = runHook(createStore())

		expect(result.current).toEqual(ALWAYS)
	})

	it('shows Variants for a model with named variants', () => {
		model.variants = { names: ['Linen', 'Leather'] }

		const { result } = runHook(createStore())

		expect(result.current).toContain('variants')
	})

	it('leaves out Variants when no declared variant can be chosen', () => {
		model.variants = { names: [] }

		const { result } = runHook(createStore())

		expect(result.current).not.toContain('variants')
	})

	it('shows Animation for a model with clips', () => {
		model.file = { animations: [new AnimationClip('Walk', 1, [])] }

		const { result } = runHook(createStore())

		expect(result.current).toContain('animation')
	})

	it('keeps Animation while an unsaved change says the clips went away', () => {
		const store = createStore()
		store.set(animationDriftAtom, {
			added: [],
			dropped: [walkConfig()],
			remapped: []
		})

		const { result } = runHook(store)

		expect(result.current).toContain('animation')
	})

	it('closes an open tool once the next model and its source have nothing for it', () => {
		model.file = { animations: [new AnimationClip('Walk', 1, [])] }
		const store = createStore()
		openTool(store, 'animation')
		const { rerender } = runHook(store)

		// The next model is on screen; its source is still being read.
		model.file = { animations: [] }
		model.source = null
		act(() => rerender())
		expect(store.get(processAtom).showSidebar).toBe(true)

		model.source = new Uint8Array([2])
		act(() => rerender())
		expect(store.get(processAtom).showSidebar).toBe(false)
	})

	it('waits for the source before closing Variants on the next model', () => {
		model.variants = { names: ['Linen'] }
		const store = createStore()
		openTool(store, 'variants')
		const { rerender } = runHook(store)

		// While the next model's source is read, its variants are not known.
		model.source = null
		model.variants = null
		act(() => rerender())
		expect(store.get(processAtom).showSidebar).toBe(true)

		model.source = new Uint8Array([2])
		model.variants = { names: ['Leather'] }
		act(() => rerender())
		expect(store.get(processAtom).showSidebar).toBe(true)
	})

	it('leaves Animation open when a save clears the drift that kept it', () => {
		const store = createStore()
		store.set(animationDriftAtom, {
			added: [],
			dropped: [walkConfig()],
			remapped: []
		})
		openTool(store, 'animation')
		runHook(store)

		act(() => store.set(animationDriftAtom, null))

		expect(store.get(processAtom).showSidebar).toBe(true)
	})

	it('leaves an open tool alone while no model is loaded', () => {
		model.file = null
		model.source = null
		const store = createStore()
		openTool(store, 'animation')

		const { result } = runHook(store)

		expect(result.current).not.toContain('animation')
		expect(store.get(processAtom).showSidebar).toBe(true)
	})

	it('leaves a tool that always shows open', () => {
		const store = createStore()
		openTool(store, 'hotspots')

		runHook(store)

		expect(store.get(processAtom).showSidebar).toBe(true)
	})
})
