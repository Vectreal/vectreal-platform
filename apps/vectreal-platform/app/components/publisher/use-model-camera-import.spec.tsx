// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { createStore } from 'jotai'
import { Provider } from 'jotai/react'
import { describe, expect, it } from 'vitest'

import {
	lastSavedSettingsAtom,
	modelCamerasAtom
} from '../../lib/stores/publisher-config-store'
import { nextUndoStepAtom } from '../../lib/stores/scene-history-store'
import {
	cameraAtom,
	writeSceneSettingsAtom,
	newSceneSettings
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

const importInto = (store: ReturnType<typeof createStore>) => {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	renderHook(() => useModelCameraImport(), { wrapper }).result.current(cameras)
}

describe('useModelCameraImport', () => {
	it("adds a new upload's cameras without an undo step", () => {
		const store = createStore()
		importInto(store)

		expect(store.get(cameraAtom).cameras?.map((c) => c.name)).toContain('Hero')
		expect(store.get(nextUndoStepAtom)).toBeNull()
		expect(store.get(modelCamerasAtom)).toEqual(cameras)
	})

	it('leaves a saved scene with the cameras its author kept', () => {
		const store = createStore()
		store.set(lastSavedSettingsAtom, {})
		const before = store.get(cameraAtom)
		importInto(store)

		expect(store.get(cameraAtom)).toBe(before)
	})

	// An upload reports its cameras while it is ingested, then resets the
	// scene; the upload applies them again after the reset.
	it('applies them again after an upload resets the scene', () => {
		const store = createStore()
		importInto(store)
		store.set(writeSceneSettingsAtom, newSceneSettings)
		expect(store.get(cameraAtom).cameras?.map((c) => c.name)).not.toContain(
			'Hero'
		)

		store.set(applyModelCamerasAtom)
		expect(store.get(cameraAtom).cameras?.map((c) => c.name)).toContain('Hero')
	})
})
