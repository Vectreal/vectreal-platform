// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { createStore } from 'jotai'
import { Provider } from 'jotai/react'
import { describe, expect, it } from 'vitest'

import { useApplySceneSettings } from '../../hooks/scene-loader/use-scene-settings'
import { modelCamerasAtom } from '../../lib/stores/publisher-config-store'
import { nextUndoStepAtom } from '../../lib/stores/scene-history-store'
import {
	cameraAtom,
	newSceneSettings,
	writeSceneSettingsAtom
} from '../../lib/stores/scene-settings-store'
import {
	applyModelCamerasAtom,
	useModelCameraImport
} from './use-model-camera-import'

import type { ModelCamera } from '@vctrl/viewer'
import type { ReactNode } from 'react'

const cameras: ModelCamera[] = [
	{ name: 'Hero', position: [0, 1, 5], target: [0, 1, 0], fov: 35, aspect: 1 },
	{ name: 'Fly-in', skipped: 'animated' }
]

type Store = ReturnType<typeof createStore>

const reporter = (store: Store) => {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	return renderHook(() => useModelCameraImport(), { wrapper }).result.current
}

const names = (store: Store) =>
	store.get(cameraAtom).cameras?.map((camera) => camera.name)

/** What `openModel` does around the load: start, then the new scene. */
const startUpload = (store: Store) =>
	store.set(modelCamerasAtom, {
		cameras: [],
		reported: false,
		import: 'loading'
	})
const finishUpload = (store: Store) => {
	store.set(writeSceneSettingsAtom, newSceneSettings)
	store.set(modelCamerasAtom, (previous) => ({ ...previous, import: 'ready' }))
	store.set(applyModelCamerasAtom)
}

describe("an upload's own cameras", () => {
	it('are added once the new scene stands, though reported before it', () => {
		const store = createStore()
		startUpload(store)
		reporter(store)(cameras)
		expect(names(store)).not.toContain('Hero')

		finishUpload(store)
		expect(names(store)).toContain('Hero')
		expect(store.get(nextUndoStepAtom)).toBeNull()
	})

	it('are added when reported after the new scene stands', () => {
		const store = createStore()
		startUpload(store)
		finishUpload(store)
		reporter(store)(cameras)
		expect(names(store)).toContain('Hero')
	})

	it('are added once, so a camera deleted afterwards stays deleted', () => {
		const store = createStore()
		const report = reporter(store)
		startUpload(store)
		finishUpload(store)
		report(cameras)
		store.set(writeSceneSettingsAtom, newSceneSettings)

		report(cameras)
		expect(names(store)).not.toContain('Hero')
	})

	it('are never added by a load that is not an upload', () => {
		const store = createStore()
		reporter(store)(cameras)
		expect(names(store)).not.toContain('Hero')
	})

	it("settle with an upload that has none, so the next model's stay out", () => {
		const store = createStore()
		const report = reporter(store)
		startUpload(store)
		finishUpload(store)
		report([])

		report(cameras)
		expect(names(store)).not.toContain('Hero')
	})

	it('stay out of a saved scene opened before the upload reported', () => {
		const store = createStore()
		const report = reporter(store)
		startUpload(store)
		finishUpload(store)
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
		renderHook(() => useApplySceneSettings(), { wrapper }).result.current(
			{},
			{ isSavedBaseline: true, history: 'start' }
		)

		report(cameras)
		expect(names(store)).not.toContain('Hero')
	})
})
