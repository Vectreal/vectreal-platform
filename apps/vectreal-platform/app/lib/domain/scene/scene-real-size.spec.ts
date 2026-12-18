import {
	computeBakeSignature,
	groundBakeSignatureOptions,
	resolveLighting,
	type LightingSettings,
	type SceneSettings
} from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import { planRealSize, toRealSize } from './scene-real-size'

// Normalization shrank a 50 m model to 5 m: every stored point is a tenth of
// where it stands on the model's own scale.
const SCALE = 0.1

const lighting: LightingSettings = {
	localLights: [{ id: 'lamp', type: 'glow', position: [1, 2, 3], reach: 2 }]
}

const normalized = (baked?: SceneSettings['shadows']): SceneSettings => ({
	normalization: { enabled: true, minSize: 0.5, maxSize: 5 },
	hotspots: [
		{
			id: '00000000-0000-4000-8000-000000000001',
			name: 'Nose',
			worldPosition: [1, 2, 3],
			visible: true,
			internalOnly: false,
			stylePreset: 'dot',
			linkedCameraId: 'cam'
		}
	],
	camera: {
		cameras: [
			{
				cameraId: 'cam',
				name: 'cam',
				kind: 'hotspot',
				position: [4, 5, 6],
				target: [1, 2, 3]
			},
			{ cameraId: 'old', name: 'old', kind: 'scene', lookAt: [2, 0, 0] }
		]
	},
	controls: { minDistance: 1, maxDistance: 4 },
	lighting,
	shadows: baked
})

const bakeOf = (settings: SceneSettings, footprint: number, radius: number) =>
	computeBakeSignature(
		groundBakeSignatureOptions(resolveLighting(settings)),
		footprint,
		radius,
		900
	)

describe('toRealSize', () => {
	it('moves every stored point to the model’s own scale', () => {
		const { settings } = toRealSize(normalized(), SCALE)

		expect(settings.normalization).toBeUndefined()
		expect(settings.hotspots?.[0].worldPosition).toEqual([10, 20, 30])
		expect(settings.camera?.cameras?.[0]).toMatchObject({
			position: [40, 50, 60],
			target: [10, 20, 30]
		})
		expect(settings.camera?.cameras?.[1].lookAt).toEqual([20, 0, 0])
		expect(settings.controls).toMatchObject({
			minDistance: 10,
			maxDistance: 40
		})
		expect(settings.lighting?.localLights?.[0]).toMatchObject({
			position: [10, 20, 30],
			reach: 20
		})
	})

	it('keeps a valid bake valid at the new size', () => {
		const base = normalized()
		const signature = bakeOf(base, 2, 1)
		const { settings, rebake } = toRealSize(
			normalized({
				baked: {
					assetId: 'bake',
					signature,
					basis: { footprint: 2, radius: 1, vertexCount: 900 }
				}
			}),
			SCALE
		)

		expect(rebake).toBe(false)
		expect(settings.shadows?.baked).toEqual({
			assetId: 'bake',
			signature: bakeOf(settings, 20, 10),
			basis: { footprint: 20, radius: 10, vertexCount: 900 }
		})
	})

	it('reports a bake with no basis, which no longer matches the model', () => {
		const { rebake } = toRealSize(
			normalized({ baked: { assetId: 'bake', signature: 'v1:abc' } }),
			SCALE
		)
		expect(rebake).toBe(true)
	})
})

describe('planRealSize', () => {
	it('converts by the scale the viewer applied to the saved model', () => {
		const plan = planRealSize(
			normalized(),
			{ diagonal: 50 },
			{ diagonal: 50.01 }
		)
		expect(plan).toMatchObject({ action: 'convert', scale: 0.1 })
	})

	it('refuses a scene whose published model is another model', () => {
		const plan = planRealSize(normalized(), { diagonal: 50 }, { diagonal: 40 })
		expect(plan.action).toBe('refuse')
	})

	it('refuses a model measured too near the end of the range', () => {
		const plan = planRealSize(normalized(), { diagonal: 5.02 }, null)
		expect(plan.action).toBe('refuse')
	})

	it('refuses a model it could not measure', () => {
		const plan = planRealSize(
			normalized(),
			{ refused: 'node "arm" is skinned' },
			null
		)
		expect(plan).toEqual({
			action: 'refuse',
			reason: 'saved model: node "arm" is skinned'
		})
	})
})
