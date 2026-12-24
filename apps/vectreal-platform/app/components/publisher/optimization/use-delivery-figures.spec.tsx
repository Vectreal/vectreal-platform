// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { beforeEach, expect, it, vi } from 'vitest'

import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { useDeliveryFigures } from './use-delivery-figures'

import type { ReactNode } from 'react'

const scene = vi.hoisted(() => ({
	changedLiveBytes: null as null | number,
	editedMap: 70,
	savesArePrivate: true
}))

vi.mock('./use-publish-size-projection', async (original) => ({
	...(await original<typeof import('./use-publish-size-projection')>()),
	useDownloadExtras: (settings = 'edited') => ({
		environmentBytes: settings === 'live' ? 70 : scene.editedMap,
		sideAssetBytes: 5
	}),
	useLiveDownloadBytes: () => scene.changedLiveBytes
}))
vi.mock('./use-publication-state', () => ({
	useSavesArePrivate: () => scene.savesArePrivate
}))
vi.mock(
	'../sidebars/compose-sidebar/lighting-settings/use-bake-preview',
	() => ({ useSizeLeavesOut: () => ['GPU textures'] })
)

const read = (
	resolvedBytes: number,
	projected: null | number,
	publishedBytes: null | number
) => {
	const store = createStore()
	store.set(optimizationRuntimeAtom, (prev) => ({
		...prev,
		optimizedSceneBytes: projected,
		latestSceneStats: { currentSceneBytes: publishedBytes } as never
	}))
	return renderHook(() => useDeliveryFigures(resolvedBytes), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
	}).result.current
}

beforeEach(() => {
	Object.assign(scene, {
		changedLiveBytes: null,
		editedMap: 70,
		savesArePrivate: true
	})
})

it('is what a first publish would ship, and what beside it, for a draft', () => {
	scene.editedMap = 500
	expect(read(1000, null, null)).toMatchObject({
		visitorBytes: 1505,
		nextDiffers: false,
		visitorLeavesOut: ['GPU textures']
	})
})

it('leads with the live file, which leaves nothing out, while a publish would differ', () => {
	scene.changedLiveBytes = 2075
	expect(read(1000, 400, 2000)).toMatchObject({
		visitorBytes: 2075,
		nextDiffers: true,
		nextBytes: 475,
		visitorLeavesOut: [],
		nextLeavesOut: ['GPU textures']
	})
})

// The resolved size falls back to the published file, which would print the
// live size twice.
it('has no next publish before one is measured', () => {
	scene.changedLiveBytes = 2075
	expect(read(2000, null, 2000)).toMatchObject({
		nextDiffers: true,
		nextBytes: null
	})
})

// Visitors keep the old map: until the publish, or until the save.
it.each([
	[true, 2505],
	[false, null]
])(
	'keeps an edited map out of what visitors download (private saves: %s)',
	(priv, nextBytes) => {
		scene.savesArePrivate = priv
		scene.editedMap = 500
		expect(read(2000, null, 2000)).toMatchObject({
			visitorBytes: 2075,
			nextBytes
		})
	}
)
