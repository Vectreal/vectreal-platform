/**
 * Undo and Redo say what they will take back in the words the panels use, so
 * an author who reads "Undo: Key light strength" knows which slider it is.
 */
import { LIGHTING_SETUPS } from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import { changedSettingsPaths } from '../../lib/domain/scene/client/scene-history'
import { describeSceneStep } from './describe-scene-step'

import type {
	SceneEditSettings,
	SceneHistoryStep
} from '../../lib/domain/scene/client/scene-history'
import type {
	CameraConfig,
	HotspotDefinition,
	LightingSettings
} from '@vctrl/core'

const front: CameraConfig = {
	cameraId: 'front',
	name: 'Front',
	kind: 'scene',
	initial: true,
	position: [0, 1, 4],
	fov: 50
}
const detail: CameraConfig = {
	cameraId: 'detail',
	name: 'Detail',
	kind: 'scene',
	position: [1, 1, 2],
	fov: 35
}
const lens: HotspotDefinition = {
	id: 'lens',
	name: 'Lens',
	worldPosition: [0, 0, 0],
	visible: true,
	internalOnly: false,
	stylePreset: 'dot'
}

const base = {
	bounds: {},
	camera: { cameras: [front, detail] },
	controls: {},
	environment: {},
	lighting: {
		environment: { map: 'studio-key', intensity: 1, rotation: 0 },
		lights: [{ role: 'key', intensity: 1, azimuth: 30 }],
		localLights: [
			{ id: 'g1', name: 'Cabin', type: 'glow', position: [0, 1, 0] }
		]
	},
	shadows: {},
	normalization: { enabled: true },
	presentation: {},
	hotspots: [lens]
} as unknown as SceneEditSettings

const step = (
	after: Partial<SceneEditSettings>,
	from: Partial<SceneEditSettings> = {}
): SceneHistoryStep => {
	const previous = { ...base, ...from } as SceneEditSettings
	const next = { ...previous, ...after } as SceneEditSettings
	return {
		id: Symbol('step'),
		before: { settings: previous, thumbnail: { url: '', frame: null } },
		after: { settings: next, thumbnail: { url: '', frame: null } },
		paths: changedSettingsPaths(previous, next).join('\n'),
		gesture: 0,
		field: null,
		lastChangeAt: 0
	}
}

const lighting = (edit: (lighting: LightingSettings) => LightingSettings) =>
	describeSceneStep(step({ lighting: edit(base.lighting) }))

describe('describeSceneStep', () => {
	it('names a material edit by its field and material', () => {
		expect(
			describeSceneStep(
				step(
					{
						materials: [
							{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', roughness: 0.6 }
						]
					},
					{ materials: [] }
				)
			)
		).toBe('Roughness, BrakeDisc')
	})

	it('names a studio light and the field the panel calls it by', () => {
		expect(
			lighting((l) => ({
				...l,
				lights: [{ role: 'key', intensity: 2, azimuth: 30 }]
			}))
		).toBe('Key light strength')
		expect(
			lighting((l) => ({
				...l,
				lights: [{ role: 'key', intensity: 1, azimuth: 90 }]
			}))
		).toBe('Key light direction')
		expect(
			lighting((l) => ({
				...l,
				lights: [{ role: 'key', intensity: 1, azimuth: 30, enabled: false }]
			}))
		).toBe('Turn key light off')
		expect(
			lighting((l) => ({
				...l,
				lights: [...(l.lights ?? []), { role: 'rim' }]
			}))
		).toBe('Add rim light')
	})

	it('names the environment field that moved', () => {
		expect(
			lighting((l) => ({
				...l,
				environment: { ...l.environment, rotation: 45 }
			}))
		).toBe('Lighting turn')
		expect(
			lighting((l) => ({
				...l,
				environment: { ...l.environment, intensity: 2 }
			}))
		).toBe('Environment brightness')
		expect(lighting((l) => ({ ...l, ground: { enabled: false } }))).toBe(
			'Ground shadow'
		)
	})

	it('names a lighting setup picked whole', () => {
		const dramatic = LIGHTING_SETUPS.find(
			(setup) => setup.label === 'Dramatic'
		)!
		expect(lighting(() => dramatic.lighting)).toBe('Lighting setup “Dramatic”')
		// Turning it afterwards is still Dramatic, and is called a turn.
		const turned = {
			...dramatic.lighting,
			environment: { ...dramatic.lighting.environment, rotation: 120 }
		}
		expect(
			describeSceneStep(
				step({ lighting: turned }, { lighting: dramatic.lighting })
			)
		).toBe('Lighting turn')
	})

	it('names a light in the scene by its name', () => {
		expect(
			lighting((l) => ({
				...l,
				localLights: [{ ...l.localLights![0], position: [1, 1, 0] }]
			}))
		).toBe('Move “Cabin”')
		expect(lighting((l) => ({ ...l, localLights: [] }))).toBe(
			'Remove light “Cabin”'
		)
	})

	it('names a light’s beam and haze', () => {
		const cabin = base.lighting!.localLights![0]
		expect(
			lighting((l) => ({
				...l,
				localLights: [{ ...cabin, beamVisible: true }]
			}))
		).toBe('“Cabin” beam on')
		expect(
			lighting((l) => ({ ...l, localLights: [{ ...cabin, haze: 0.7 }] }))
		).toBe('“Cabin” haze')
	})

	it('names how a light in the scene shines, aimed in the same step', () => {
		const cabin = base.lighting!.localLights![0]
		expect(
			lighting((l) => ({
				...l,
				localLights: [{ ...cabin, type: 'spot', target: [0, 0, 0] }]
			}))
		).toBe('“Cabin” shines one way')
		expect(
			describeSceneStep(
				step({ lighting: base.lighting }, {
					lighting: {
						...base.lighting,
						localLights: [{ ...cabin, type: 'spot' }]
					}
				} as Partial<SceneEditSettings>)
			)
		).toBe('“Cabin” shines all around')
	})

	it('names cameras by name, and what happened to them', () => {
		const cameras = (list: CameraConfig[]) =>
			describeSceneStep(step({ camera: { cameras: list } }))
		expect(
			cameras([front, detail, { ...detail, cameraId: 'top', name: 'Top' }])
		).toBe('Add camera “Top”')
		expect(cameras([front])).toBe('Delete camera “Detail”')
		expect(cameras([detail, front])).toBe('Camera order')
		expect(cameras([front, { ...detail, name: 'Close-up' }])).toBe(
			'Rename camera “Close-up”'
		)
		expect(cameras([front, { ...detail, fov: 20 }])).toBe(
			'“Detail” field of view'
		)
		expect(cameras([front, { ...detail, position: [3, 1, 2] }])).toBe(
			'Move camera “Detail”'
		)
		expect(
			cameras([
				{ ...front, initial: false },
				{ ...detail, initial: true }
			])
		).toBe('Opening camera')
	})

	it('names hotspots by name, ahead of the camera and interactions they write', () => {
		expect(
			describeSceneStep(
				step({
					hotspots: [{ ...lens, worldPosition: [1, 0, 0] }],
					camera: { cameras: [front, { ...detail, position: [9, 9, 9] }] }
				})
			)
		).toBe('Move hotspot “Lens”')
		expect(describeSceneStep(step({ hotspots: [] }))).toBe(
			'Delete hotspot “Lens”'
		)
		// The sequence is reordered through sequenceIndex, not the list.
		const strapSeq = { ...lens, id: 'strap', name: 'Strap', sequenceIndex: 1 }
		const lensSeq = { ...lens, sequenceIndex: 0 }
		expect(
			describeSceneStep(
				step(
					{
						hotspots: [
							{ ...lensSeq, sequenceIndex: 1 },
							{ ...strapSeq, sequenceIndex: 0 }
						]
					},
					{ hotspots: [lensSeq, strapSeq] }
				)
			)
		).toBe('Hotspot order')
		// Linking a hotspot to a scene camera drops the camera it had of its own.
		const own = {
			cameraId: 'cam-lens',
			name: 'Lens Camera',
			kind: 'hotspot'
		} as CameraConfig
		expect(
			describeSceneStep(
				step(
					{
						hotspots: [{ ...lens, linkedCameraId: 'front' }],
						camera: { cameras: [front, detail] }
					},
					{
						hotspots: [{ ...lens, linkedCameraId: 'cam-lens' }],
						camera: { cameras: [front, detail, own] }
					}
				)
			)
		).toBe('Hotspot “Lens”')
		// A new hotspot brings its own camera.
		const strap = {
			...lens,
			id: 'strap',
			name: 'Strap',
			linkedCameraId: 'cam-strap'
		}
		expect(
			describeSceneStep(
				step({
					hotspots: [lens, strap],
					camera: {
						cameras: [
							front,
							detail,
							{
								...detail,
								cameraId: 'cam-strap',
								name: 'Strap',
								kind: 'hotspot'
							}
						]
					}
				})
			)
		).toBe('Add hotspot “Strap”')
	})

	it('names an edit that lands back on a setup as the edit, not the setup', () => {
		const studio = LIGHTING_SETUPS[0].lighting
		const withoutLastLight = {
			...studio,
			lights: (studio.lights ?? []).map((light, index, all) =>
				index === all.length - 1 ? { ...light, enabled: false } : light
			)
		}
		const lastRole = (studio.lights ?? []).at(-1)!.role
		expect(
			describeSceneStep(
				step({ lighting: studio }, { lighting: withoutLastLight })
			)
		).toBe(`Turn ${lastRole} light on`)
	})

	it('names the Studio finish depth switch as the finish', () => {
		expect(
			lighting((l) => ({
				...l,
				occlusion: { mode: 'baked' },
				bake: { lights: true }
			}))
		).toBe('Studio finish')
		// The finish's lights alone, with depth handed back to live.
		expect(
			lighting((l) => ({
				...l,
				occlusion: { mode: 'live' },
				bake: { lights: true }
			}))
		).toBe('Studio finish')
		expect(lighting((l) => ({ ...l, occlusion: { mode: 'baked' } }))).toBe(
			'Studio finish'
		)
		expect(lighting((l) => ({ ...l, occlusion: { mode: 'off' } }))).toBe(
			'Live occlusion'
		)
	})

	it('names deleting a camera a hotspot links to as deleting the camera', () => {
		const linked = { ...lens, linkedCameraId: 'detail' }
		expect(
			describeSceneStep(
				step(
					{ camera: { cameras: [front] }, hotspots: [lens] },
					{ hotspots: [linked] }
				)
			)
		).toBe('Delete camera “Detail”')
	})

	it('names what has no name the way its list does', () => {
		expect(
			describeSceneStep(step({ hotspots: [{ ...lens, name: ' ' }] }))
		).toBe('Rename hotspot “Unnamed hotspot”')
		expect(
			describeSceneStep(
				step({
					camera: {
						cameras: [front, detail, { ...detail, cameraId: 'x', name: '' }]
					}
				})
			)
		).toBe('Add camera “Unnamed camera”')
	})

	it('falls back to the section when a step did more than one thing', () => {
		// One camera swapped for another: neither an add nor a delete.
		expect(
			describeSceneStep(
				step({
					camera: {
						cameras: [front, { ...detail, cameraId: 'top', name: 'Top' }]
					}
				})
			)
		).toBe('Cameras')
		const second = { ...lens, id: 'strap', name: 'Strap' }
		const renamedBoth = [
			{ ...lens, name: 'Lens cap' },
			{ ...second, name: 'Neck strap' }
		]
		expect(
			describeSceneStep(
				step({ hotspots: renamedBoth }, { hotspots: [lens, second] })
			)
		).toBe('Hotspots')
		expect(
			lighting((l) => ({
				...l,
				ground: { enabled: false },
				occlusion: { mode: 'off' }
			}))
		).toBe('Lighting')
		expect(describeSceneStep(step({ normalization: { enabled: false } }))).toBe(
			'Model size'
		)
	})
})
