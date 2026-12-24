// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { beforeEach, expect, it, vi } from 'vitest'

import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { useDeliveryFigures } from './use-delivery-figures'

import type { ReactNode } from 'react'

const sizes = vi.hoisted(() => ({ live: null as null | number }))

vi.mock('./use-publish-size-projection', async (original) => ({
	...(await original<typeof import('./use-publish-size-projection')>()),
	useDownloadExtras: () => ({ environmentBytes: 70, sideAssetBytes: 5 }),
	useLiveDownloadBytes: () => sizes.live
}))
vi.mock(
	'../sidebars/compose-sidebar/lighting-settings/use-bake-preview',
	() => ({ useSizeLeavesOut: () => ['GPU textures'] })
)

const read = (currentSceneBytes: number, projected: null | number) => {
	const store = createStore()
	store.set(optimizationRuntimeAtom, (prev) => ({
		...prev,
		optimizedSceneBytes: projected
	}))
	return renderHook(() => useDeliveryFigures(currentSceneBytes), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
	}).result.current
}

beforeEach(() => {
	sizes.live = null
})

it('counts what a visitor downloads beside the model', () => {
	expect(read(1000, null)).toMatchObject({
		visitorBytes: 1075,
		nextBytes: null,
		visitorLeavesOut: ['GPU textures']
	})
})

it('leads with the live file, which leaves nothing out, while a publish would differ', () => {
	sizes.live = 2000
	expect(read(1000, 400)).toMatchObject({
		visitorBytes: 2000,
		nextBytes: 475,
		visitorLeavesOut: [],
		nextLeavesOut: ['GPU textures']
	})
})

// The resolved size falls back to the published file, which would print the
// live size twice.
it('has no next publish before one is measured', () => {
	sizes.live = 2000
	expect(read(2000, null).nextBytes).toBeNull()
})
