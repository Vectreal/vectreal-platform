// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { cleanup, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { balancedPreset } from '../../../constants/optimizations'
import {
	currentSceneIdAtom,
	lastSavedAtAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
	processAtom,
	sceneMetaAtom
} from '../../../lib/stores/publisher-config-store'
import {
	optimizationAtom,
	optimizationRuntimeAtom
} from '../../../lib/stores/scene-optimization-store'
import {
	presentationAtom,
	sceneViewerSettingsAtom
} from '../../../lib/stores/scene-settings-store'
import {
	useGoesLive,
	usePublicationState,
	usePublishPanelState,
	useSavesArePrivate,
	useUnpublishedChanges,
	useUnpublishedSettings,
	useVisitorsVersionDate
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

it.each([
	[true, 'once you publish'],
	[false, 'as soon as you save']
])('says when a setting goes live (private saves: %s)', (priv, when) => {
	open({ savesArePrivate: priv })
	expect(read(useGoesLive)).toBe(when)
})

// The two panels that say it. Each would read as true with the sentence fixed.
it.each([
	'../sidebars/publish-sidebar/sections/publish-options.tsx',
	'../sidebars/compose-sidebar/hotspot-settings/hotspots-settings-panel.tsx'
])('is what %s says', (path) => {
	const source = readFileSync(join(import.meta.dirname, path), 'utf8')
	expect(source).toMatch(/embeds \$?\{goesLive\}\./)
	expect(source).not.toContain('as soon as you save')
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

describe('what a publish would change, by name', () => {
	it('is the model when the file differs and nothing named explains it', () => {
		open({ savesArePrivate: true, publishedIsCurrent: false })
		expect(read(useUnpublishedChanges)).toEqual(['Model'])
	})

	it('is the optimization when that differs from what visitors have', () => {
		open({
			savesArePrivate: true,
			publishedIsCurrent: false,
			live: {
				name: 'Chair',
				description: '',
				settings: store.get(sceneViewerSettingsAtom),
				optimizationSettings: balancedPreset
			}
		})
		expect(read(useUnpublishedChanges)).toEqual(['Optimization'])
	})

	// The copy of an original upload says so with null, which is not "unknown".
	it('is the optimization of a live original, not what was saved since', () => {
		open({
			savesArePrivate: true,
			publishedIsCurrent: false,
			optimizationSettings: balancedPreset,
			live: {
				name: 'Chair',
				description: '',
				settings: store.get(sceneViewerSettingsAtom),
				optimizationSettings: null
			}
		})
		store.set(optimizationAtom, (prev) => ({
			...prev,
			derivedFrom: balancedPreset
		}))
		expect(read(useUnpublishedChanges)).toEqual(['Optimization'])
	})

	// The server names it so for the scene page, from the file's own parts.
	it('is Publish settings when only the GPU texture switch differs', () => {
		open({
			savesArePrivate: true,
			publishedIsCurrent: false,
			live: {
				name: 'Chair',
				description: '',
				settings: store.get(sceneViewerSettingsAtom),
				optimizationSettings: balancedPreset
			}
		})
		store.set(optimizationAtom, (prev) => ({
			...prev,
			derivedFrom: balancedPreset
		}))
		store.set(presentationAtom, (prev) => ({
			...prev,
			compressTexturesForGpu: false
		}))
		expect(read(useUnpublishedChanges)).toEqual(['Publish settings'])
	})

	it('leaves the switch out when it keeps what the old preset did', () => {
		open({
			savesArePrivate: true,
			publishedIsCurrent: false,
			live: {
				name: 'Chair',
				description: '',
				settings: store.get(sceneViewerSettingsAtom),
				optimizationSettings: null
			}
		})
		// Off by the original's default before, and off by hand now.
		store.set(optimizationAtom, (prev) => ({
			...prev,
			derivedFrom: balancedPreset
		}))
		store.set(presentationAtom, (prev) => ({
			...prev,
			compressTexturesForGpu: false
		}))
		expect(read(useUnpublishedChanges)).toEqual(['Optimization'])
	})

	it('names a setting once when it is what the file differs in', () => {
		open({ savesArePrivate: true, publishedIsCurrent: false })
		editInfoButton()
		expect(read(useUnpublishedChanges)).toEqual(['Publish settings'])
	})

	it('is never empty while the scene reads as changed', () => {
		open({ savesArePrivate: false, publishedIsCurrent: false })
		expect(read(usePublicationState)).toBe('changed')
		expect(read(useUnpublishedChanges)).toEqual(['Model'])
	})
})

describe('the panel state', () => {
	const PUBLISHED_AT = '2026-12-20T09:00:00Z'
	const panel = (status: 'draft' | 'published' = 'published') =>
		read(() => usePublishPanelState({ status, publishedAt: PUBLISHED_AT }))

	it('is a draft whatever the stats still say', () => {
		open({ savesArePrivate: true, publishedIsCurrent: false })
		expect(panel('draft')).toBe('draft')
	})

	it.each([
		[true, 'live'],
		[false, 'changed']
	])(
		'follows the published file (current: %s)',
		(publishedIsCurrent, state) => {
			open({ savesArePrivate: true, publishedIsCurrent })
			expect(panel()).toBe(state)
		}
	)

	it.each([
		['2026-12-19T09:00:00Z', 'live'],
		['2026-12-21T09:00:00Z', 'unsure'],
		[null, 'unsure']
	])('of a publish nothing recorded, saved at %s, is %s', (savedAt, state) => {
		open({ savesArePrivate: true, publishedIsCurrent: null })
		store.set(lastSavedAtAtom, savedAt)
		expect(panel()).toBe(state)
	})

	it('of an unrecorded publish stays live through an edit nobody saved', () => {
		open({ savesArePrivate: false, publishedIsCurrent: null })
		store.set(lastSavedAtAtom, '2026-12-19T09:00:00Z')
		store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		expect(panel()).toBe('live')
	})
})

describe('the date of the version visitors see', () => {
	const PUBLISHED_AT = '2026-12-01T09:00:00.000Z'
	const LATER = '2026-12-10T09:00:00.000Z'
	const EARLIER = '2026-11-20T09:00:00.000Z'
	const version = (savedAt: string) => ({
		name: 'Chair',
		description: '',
		settings: store.get(sceneViewerSettingsAtom),
		savedAt
	})
	const date = () => read(() => useVisitorsVersionDate(PUBLISHED_AT))

	it('is the publish, when nothing went live after it', () => {
		open({ savesArePrivate: true, live: version(EARLIER) })
		store.set(lastSavedAtAtom, '2026-12-24T09:00:00.000Z')
		expect(date()).toBe(PUBLISHED_AT)
	})

	it('is a later save that went live before saves were private', () => {
		open({ savesArePrivate: true, live: version(LATER) })
		expect(date()).toBe(LATER)
	})

	it('is the last save, while the saved scene is what visitors get', () => {
		open({ savesArePrivate: true })
		store.set(lastSavedAtAtom, LATER)
		expect(date()).toBe(LATER)
	})

	it('is the publish while saves go live, as only the model waits then', () => {
		open({ savesArePrivate: false })
		store.set(lastSavedAtAtom, LATER)
		expect(date()).toBe(PUBLISHED_AT)
	})
})
