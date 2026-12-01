// @vitest-environment jsdom
/**
 * The viewer's camera handles move a camera as the Position controls do, and
 * the route hands their drags to it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it } from 'vitest'

import { cameraOrbit } from '../../../../../lib/domain/scene/camera-limits'
import {
	cameraAtom,
	hotspotsAtom
} from '../../../../../lib/stores/scene-settings-store'
import { useAimCamera, useOrbitCamera } from './use-orbit-camera'

import type { ReactNode } from 'react'

const renderOrbit = () => {
	const store = createStore()
	store.set(cameraAtom, {
		cameras: [
			{
				cameraId: 'front',
				name: 'Front',
				position: [0, 0, 4],
				target: [0, 0, 0]
			},
			{ cameraId: 'knob', name: 'Knob', kind: 'hotspot', position: [0, 0, 3] },
			{ cameraId: 'side', name: 'Side', position: [4, 0, 0], target: [0, 0, 0] }
		]
	})
	store.set(hotspotsAtom, [
		{ id: 'h', linkedCameraId: 'knob', worldPosition: [0, 0, 1] } as never
	])
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	const { result } = renderHook(() => useOrbitCamera(), { wrapper })
	const aim = renderHook(() => useAimCamera(), { wrapper }).result
	const camera = (id: string) =>
		store.get(cameraAtom).cameras?.find((entry) => entry.cameraId === id)
	return { orbit: result.current, aim: aim.current, camera, store }
}

describe('useOrbitCamera', () => {
	it('moves the named camera to the place dragged to, and only it', () => {
		const { orbit, camera } = renderOrbit()
		act(() =>
			orbit('front', { distance: 2, azimuth: Math.PI / 2, elevation: 0 })
		)

		const [x, , z] = camera('front')?.position as number[]
		expect(x).toBeCloseTo(2)
		expect(z).toBeCloseTo(0)
		expect(camera('side')?.position).toEqual([4, 0, 0])
	})

	it('keeps a hotspot camera following its hotspot', () => {
		const { orbit, camera, store } = renderOrbit()
		act(() => orbit('knob', { distance: 1, azimuth: 0, elevation: 30 }))

		expect(camera('knob')?.target).toBeUndefined()
		expect(
			cameraOrbit(camera('knob')!, store.get(hotspotsAtom))?.anchor.elevation
		).toBeCloseTo(30)
	})
})

describe('useAimCamera', () => {
	it('aims the named camera at the point, moving it along', () => {
		const { aim, camera } = renderOrbit()
		act(() => aim('front', [1, 0, 0]))

		expect(camera('front')?.target).toEqual([1, 0, 0])
		const [x = 0, y = 0, z = 0] = (camera('front')?.position ?? []) as number[]
		expect([x, y, z].map((axis) => axis.toFixed(6))).toEqual(
			[1, 0, 4].map((axis) => axis.toFixed(6))
		)
		expect(camera('side')?.target).toEqual([0, 0, 0])
	})

	it('lets a hotspot camera dragged back onto its hotspot follow it', () => {
		const { aim, camera } = renderOrbit()
		act(() => aim('knob', [1, 0, 1]))
		expect(camera('knob')?.target).toEqual([1, 0, 1])

		act(() => aim('knob', [0, 0, 1]))
		expect(camera('knob')?.target).toBeUndefined()
	})
})

describe('the Publisher’s viewer', () => {
	it('hands the shown camera’s drags to it', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../../../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		expect(route).toMatch(/const orbitCamera = useOrbitCamera\(\)/)
		expect(route).toMatch(
			/shownCameraId=\{shownCameraId\}\s+onShownCameraOrbit=\{orbitCamera\}/
		)
		// Off the camera it went to, your view stays put while it is dragged.
		expect(route).toMatch(/const isViewMoved = useAtomValue\(viewMovedAtom\)/)
		expect(route).toMatch(/viewMoved=\{isViewMoved\}/)
		expect(route).toMatch(/const aimCamera = useAimCamera\(\)/)
		expect(route).toMatch(/onShownCameraAim=\{aimCamera\}/)
		// Every camera drawn small, and a click on one selects it.
		expect(route).toMatch(
			/const cameraGizmos = useAtomValue\(cameraGizmosAtom\)\s*const selectCameraInScene = useSetAtom\(selectCameraInSceneAtom\)/
		)
		expect(route).toMatch(
			/cameraGizmos=\{cameraGizmos\}\s+onCameraSelect=\{selectCameraInScene\}/
		)
	})
})
