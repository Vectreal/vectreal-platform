// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { createStore } from 'jotai'
import { Provider } from 'jotai/react'
import { describe, expect, it } from 'vitest'

import {
	lastSavedSettingsAtom,
	skippedModelCamerasAtom
} from '../../lib/stores/publisher-config-store'
import { nextUndoStepAtom } from '../../lib/stores/scene-history-store'
import { cameraAtom } from '../../lib/stores/scene-settings-store'
import { useModelCameraImport } from './use-model-camera-import'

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
		expect(store.get(skippedModelCamerasAtom)).toEqual([cameras[1]])
	})

	it('leaves a saved scene with the cameras its author kept', () => {
		const store = createStore()
		store.set(lastSavedSettingsAtom, {})
		const before = store.get(cameraAtom)
		importInto(store)

		expect(store.get(cameraAtom)).toBe(before)
	})
})
