// @vitest-environment jsdom
/**
 * Applying settings and adopting them as the saved baseline are two different
 * things, and only one caller wants both.
 *
 * A scene loaded from its route manifest is the saved state, so it becomes the
 * baseline the unsaved-changes check diffs against. A draft restored from this
 * browser has never been saved: `hasUnsavedChanges` treats a null baseline as
 * "never saved, so everything is unsaved", and writing one makes a scene with no
 * server row report nothing to save - the Save button goes dead on the exact
 * flow the draft feature exists for.
 */
import { renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it } from 'vitest'

import { newSceneCameraOptions } from '../../constants/viewer-defaults'
import {
	cameraToolPathAtom,
	materialVariantPreviewAtom,
	lastSavedSettingsAtom
} from '../../lib/stores/publisher-config-store'
import { sceneHistoryAtom } from '../../lib/stores/scene-history-store'
import {
	animationAtom,
	animationDriftAtom,
	cameraAtom,
	hotspotsAtom,
	lightingAtom
} from '../../lib/stores/scene-settings-store'
import { useApplySceneSettings, useResetSceneState } from './use-scene-settings'

import type { SceneHistory } from '../../lib/domain/scene/client/scene-history'
import type {
	AnimationSettings,
	HotspotDefinition,
	SceneSettings
} from '@vctrl/core'
import type { ReactNode } from 'react'

const hotspot: HotspotDefinition = {
	id: '00000000-0000-4000-8000-000000000001',
	name: 'Nose cone',
	worldPosition: [1, 2, 3],
	visible: true,
	internalOnly: false,
	stylePreset: 'dot'
}

const settings = { hotspots: [hotspot] } as SceneSettings

const arrange = () => {
	const store = createStore()
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	const { result } = renderHook(() => useApplySceneSettings(), { wrapper })
	return { store, apply: result.current }
}

describe('useApplySceneSettings', () => {
	it('puts the settings into the atoms either way', () => {
		const { store, apply } = arrange()

		apply(settings, { isSavedBaseline: false, history: 'start' })

		expect(store.get(hotspotsAtom)).toEqual([hotspot])
	})

	it('adopts a manifest load as the baseline', () => {
		const { store, apply } = arrange()

		apply(settings, { isSavedBaseline: true, history: 'start' })

		expect(store.get(lastSavedSettingsAtom)).not.toBeNull()
	})

	it('starts a new undo history from the scene it opens, with nothing to undo', () => {
		const { store, apply } = arrange()
		store.set(sceneHistoryAtom, {
			past: [{} as SceneHistory['past'][number]],
			future: [],
			present: null
		})

		apply(settings, { isSavedBaseline: true, history: 'start' })

		const history = store.get(sceneHistoryAtom)
		expect(history.past).toEqual([])
		expect(history.present?.settings.hotspots).toEqual([hotspot])
	})

	it('keeps the undo history for the scene a first save just made', () => {
		const { store, apply } = arrange()
		const step = {} as SceneHistory['past'][number]
		store.set(sceneHistoryAtom, { past: [step], future: [], present: null })

		apply(settings, { isSavedBaseline: true, history: 'keep' })

		const history = store.get(sceneHistoryAtom)
		expect(history.past).toEqual([step])
		expect(history.present?.settings.hotspots).toEqual([hotspot])
	})

	it('leaves a restored draft with no baseline, so it still reads unsaved', () => {
		const { store, apply } = arrange()

		apply(settings, { isSavedBaseline: false, history: 'start' })

		expect(store.get(lastSavedSettingsAtom)).toBeNull()
	})
})

describe('a scene saved before lighting', () => {
	it('opens in the editor with its lighting migrated, as the baseline too', () => {
		const { store, apply } = arrange()
		const legacy: SceneSettings = {
			environment: { preset: 'night-city' },
			shadows: { enabled: true }
		}

		apply(legacy, { isSavedBaseline: true, history: 'start' })

		const lighting = store.get(lightingAtom)
		expect(lighting.environment?.map).toBe('night-city')
		expect(lighting.lights?.map((light) => light.role)).toEqual(['key'])
		expect(store.get(lastSavedSettingsAtom)?.lighting).toBe(lighting)
	})
})

describe('a scene\u2019s animation settings', () => {
	const animation: AnimationSettings = {
		enabled: true,
		mode: 'sequence',
		autoplay: false,
		loopSequence: true,
		showControls: true,
		clips: []
	}

	it('are applied, adopted as the baseline, and clear a previous scene\u2019s report', () => {
		const { store, apply } = arrange()
		store.set(animationDriftAtom, { added: ['x'], dropped: [], remapped: [] })

		apply({ animation }, { isSavedBaseline: true, history: 'start' })

		expect(store.get(animationAtom)).toBe(animation)
		expect(store.get(lastSavedSettingsAtom)?.animation).toBe(animation)
		expect(store.get(animationDriftAtom)).toBeNull()
	})

	it('are cleared with the scene', () => {
		const store = createStore()
		store.set(animationAtom, animation)
		store.set(animationDriftAtom, { added: ['x'], dropped: [], remapped: [] })
		const { result } = renderHook(() => useResetSceneState(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
		})

		store.set(sceneHistoryAtom, {
			past: [{} as SceneHistory['past'][number]],
			future: [],
			present: null
		})

		result.current()

		expect(store.get(animationAtom)).toBeUndefined()
		expect(store.get(animationDriftAtom)).toBeNull()
		// The scene that came before took its undo history with it.
		expect(store.get(sceneHistoryAtom).past).toEqual([])
	})
})

describe('a new scene', () => {
	it('opens with them before any reset, as a generation does', () => {
		expect(createStore().get(cameraAtom)).toBe(newSceneCameraOptions)
	})

	it('starts with the new-scene cameras, which carry the default limits', () => {
		const store = createStore()
		store.set(cameraAtom, { cameras: [{ cameraId: 'old', name: 'Old' }] })
		const { result } = renderHook(() => useResetSceneState(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
		})

		result.current()

		expect(store.get(cameraAtom)).toBe(newSceneCameraOptions)
	})
})

describe('the Camera tool’s open view', () => {
	it('belongs to the scene it was opened in', () => {
		const opened = arrange()
		opened.store.set(cameraToolPathAtom, ['camera'])
		opened.apply(settings, { isSavedBaseline: true, history: 'start' })
		expect(opened.store.get(cameraToolPathAtom)).toEqual([])

		const store = createStore()
		store.set(cameraToolPathAtom, ['camera', 'limits'])
		const { result } = renderHook(() => useResetSceneState(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
		})
		result.current()
		expect(store.get(cameraToolPathAtom)).toEqual([])
	})
})

describe('the Variants tool’s preview', () => {
	it('belongs to the scene it was looked at in, which opens on its saved variant', () => {
		const opened = arrange()
		opened.store.set(materialVariantPreviewAtom, { variant: 'Peacock' })
		opened.apply(settings, { isSavedBaseline: true, history: 'start' })
		expect(opened.store.get(materialVariantPreviewAtom)).toBeNull()

		const store = createStore()
		store.set(materialVariantPreviewAtom, { variant: null })
		const { result } = renderHook(() => useResetSceneState(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
		})
		result.current()
		expect(store.get(materialVariantPreviewAtom)).toBeNull()
	})
})
