// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	currentSceneIdAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
	sceneMetaAtom
} from '../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import {
	presentationAtom,
	sceneViewerSettingsAtom
} from '../../../lib/stores/scene-settings-store'
import {
	usePublicationState,
	useSavesArePrivate,
	useUnpublishedSettings
} from './use-publication-state'

import type { SceneStatsData } from '../../../types/api'

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ optimizer: { report: null } })
}))

let store: ReturnType<typeof createStore>
const read = <T,>(hook: () => T) =>
	renderHook(hook, {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(Provider, { store }, children)
	}).result.current
const open = (stats: Partial<SceneStatsData>) => {
	const meta = { name: 'Chair', description: '', thumbnailUrl: '' }
	store.set(currentSceneIdAtom, 'scene-1')
	store.set(sceneMetaAtom, meta)
	store.set(lastSavedSceneMetaAtom, meta)
	store.set(lastSavedSettingsAtom, store.get(sceneViewerSettingsAtom))
	store.set(optimizationRuntimeAtom, (prev) => ({
		...prev,
		latestSceneStats: {
			sceneId: 'scene-1',
			publishedIsCurrent: true,
			live: null,
			...stats
		} as SceneStatsData
	}))
}
const editInfoButton = () => {
	cleanup()
	store.set(presentationAtom, (prev) => ({ ...prev, showInfoPopover: false }))
}

beforeEach(() => {
	store = createStore()
})

describe('a live scene whose saves are private', () => {
	it('is current as opened, and changed by any edit on screen', () => {
		open({ savesArePrivate: true })
		expect(read(usePublicationState)).toBe('current')

		editInfoButton()
		expect(read(useUnpublishedSettings)).toEqual(['Publish settings'])
		expect(read(usePublicationState)).toBe('changed')
	})

	it('stays changed once saved, against the version visitors see', () => {
		open({
			savesArePrivate: true,
			live: {
				name: 'Old chair',
				description: '',
				settings: store.get(sceneViewerSettingsAtom)
			}
		})
		expect(read(useUnpublishedSettings)).toEqual(['Name'])
	})
})

describe('a live scene whose saves go live', () => {
	it('has nothing waiting for a publish, edited or not', () => {
		open({ savesArePrivate: false })
		editInfoButton()

		expect(read(useUnpublishedSettings)).toEqual([])
		expect(read(usePublicationState)).toBe('current')
	})

	it('promises nothing from the stats of another scene', () => {
		open({ savesArePrivate: true })
		store.set(currentSceneIdAtom, 'scene-2')
		expect(read(useSavesArePrivate)).toBe(false)
	})
})
