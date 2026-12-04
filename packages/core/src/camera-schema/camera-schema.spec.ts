import { describe, expect, it } from 'vitest'

import {
	cameraConstraintsSchema,
	cameraFovSchema,
	cameraSettingsSchema,
	cameraTransitionSchema,
	isCameraConstraints,
	isCameraFov,
	isCameraTransition,
	repairCameraEntry
} from '.'
import { normalizeCameraSettings } from '../scene-camera/camera-settings'

const scene = { cameraId: 'front', name: 'Front' }

describe('cameraFovSchema', () => {
	it.each([1, 60, 179.9])('accepts %s', (fov) => {
		expect(cameraFovSchema.safeParse(fov).success).toBe(true)
		expect(isCameraFov(fov)).toBe(true)
	})

	it.each([0, 180, -1, Number.NaN, Infinity, '60', null])(
		'refuses %s',
		(fov) => {
			expect(cameraFovSchema.safeParse(fov).success).toBe(false)
			expect(isCameraFov(fov)).toBe(false)
		}
	)
})

describe('cameraSettingsSchema', () => {
	it('accepts a scene camera and keeps fields it has no rule for', () => {
		const parsed = cameraSettingsSchema.parse({
			cameras: [
				{ ...scene, fov: 50, near: 0.1, position: { x: 1, y: 2, z: 3 } }
			]
		})
		expect(parsed.cameras[0]).toMatchObject({
			fov: 50,
			near: 0.1,
			position: [1, 2, 3]
		})
	})

	it('accepts a list of hotspot cameras only, which the publisher builds', () => {
		const result = cameraSettingsSchema.safeParse({
			cameras: [{ ...scene, kind: 'hotspot' }]
		})
		expect(result.success).toBe(true)
	})

	it('reads a camera without a kind as a scene camera', () => {
		expect(cameraSettingsSchema.safeParse({ cameras: [scene] }).success).toBe(
			true
		)
	})

	it.each([
		['an fov outside (0, 180)', { fov: 180 }, ['cameras', 0, 'fov']],
		['an unknown kind', { kind: 'drone' }, ['cameras', 0, 'kind']],
		[
			'a vector of the wrong length',
			{ target: [0, 1] },
			['cameras', 0, 'target']
		],
		[
			'a framing aspect of zero',
			{ framingAspect: 0 },
			['cameras', 0, 'framingAspect']
		]
	])('refuses %s, naming where', (_, field, path) => {
		const result = cameraSettingsSchema.safeParse({
			cameras: [{ ...scene, ...field }]
		})
		expect(result.error?.issues[0]?.path).toEqual(path)
	})

	it.each([
		[{ fov: 0 }, 'must be a number of degrees between 0 and 180'],
		[{ fov: '60' }, 'must be a number of degrees between 0 and 180'],
		[{ kind: 'drone' }, "must be 'scene' or 'hotspot'"],
		[{ position: [1, 2] }, 'must be [x, y, z] or {x, y, z} of finite numbers']
	])('says what %o must be, in the words a refusal shows', (field, message) => {
		const result = cameraSettingsSchema.safeParse({
			cameras: [{ ...scene, ...field }]
		})
		expect(result.error?.issues[0]?.message).toBe(message)
	})

	it('refuses an empty list, a malformed transition and a non-boolean switcher', () => {
		expect(cameraSettingsSchema.safeParse({ cameras: [] }).success).toBe(false)
		expect(
			cameraSettingsSchema.safeParse({
				cameras: [scene],
				sceneTransition: { type: 'teleport' }
			}).success
		).toBe(false)
		expect(
			cameraSettingsSchema.safeParse({ cameras: [scene], showControls: 'no' })
				.success
		).toBe(false)
	})
})

describe('repairCameraEntry', () => {
	it('drops each field that fails its rule and names it', () => {
		const { entry, repairs } = repairCameraEntry(
			{ ...scene, fov: -1, kind: 'scene', position: [0, 0, 5] },
			2
		)
		expect(entry).toEqual({ ...scene, kind: 'scene', position: [0, 0, 5] })
		expect(repairs).toEqual([{ cameraIndex: 2, field: 'fov' }])
	})

	it('returns the entry itself when nothing needs repair', () => {
		const stored = { ...scene, fov: 50, position: { x: 0, y: 0, z: 5 } }
		expect(repairCameraEntry(stored, 0).entry).toBe(stored)
	})
})

describe('cameraConstraintsSchema and isCameraConstraints', () => {
	it.each([
		{},
		{ zoom: { enabled: false } },
		{ zoom: { closer: 1, farther: 2.5 } },
		{ pan: false },
		{ tilt: { lowest: -90, highest: 90 } },
		{ tilt: { lowest: 10, highest: 10 } },
		{ orbit: { left: 0, right: 180 } },
		{
			zoom: { enabled: true, closer: 2, farther: 2 },
			pan: true,
			tilt: { lowest: 0, highest: 85 },
			orbit: { left: 45, right: 45 }
		}
	])('both accept %j', (constraints) => {
		expect(cameraConstraintsSchema.safeParse(constraints).success).toBe(true)
		expect(isCameraConstraints(constraints)).toBe(true)
	})

	it.each([
		null,
		[],
		{ zoom: { closer: 0.5 } },
		{ zoom: { farther: Infinity } },
		{ zoom: { enabled: 'yes' } },
		{ pan: 1 },
		{ tilt: { lowest: -91 } },
		{ tilt: { highest: 90.5 } },
		{ tilt: { lowest: 40, highest: 10 } },
		{ orbit: { left: 30 } },
		{ orbit: { left: -1, right: 10 } },
		{ orbit: { left: 10, right: 181 } },
		{ dolly: true },
		{ zoom: { near: 0.5 } },
		{ tilt: { lowest: 0, up: 5 } },
		{ orbit: { left: 10, right: 10, up: 5 } }
	])('both refuse %j', (constraints) => {
		expect(cameraConstraintsSchema.safeParse(constraints).success).toBe(false)
		expect(isCameraConstraints(constraints)).toBe(false)
	})

	it('refuses an unknown field on a write, naming it', () => {
		const result = cameraSettingsSchema.safeParse({
			cameras: [{ ...scene, constraints: { zoom: { near: 0.5 } } }]
		})
		expect(result.error?.issues[0]?.path).toEqual([
			'cameras',
			0,
			'constraints',
			'zoom'
		])
	})

	it('drops stored limits the viewer cannot apply, so the camera falls back', () => {
		const { entry, repairs } = repairCameraEntry(
			{ ...scene, constraints: { tilt: { lowest: 40, highest: 10 } } },
			2
		)
		expect(entry).not.toHaveProperty('constraints')
		expect(repairs).toEqual([{ cameraIndex: 2, field: 'constraints' }])
	})
})

describe("a camera's own motion", () => {
	it.each(['autoRotate', 'focusOnDoubleClick'])(
		'writes %s as a boolean only',
		(field) => {
			const write = (value: unknown) =>
				cameraSettingsSchema.safeParse({
					cameras: [{ ...scene, [field]: value }]
				})
			expect(write(true).success).toBe(true)
			expect(write(false).success).toBe(true)
			expect(write('yes').error?.issues[0]?.path).toEqual(['cameras', 0, field])
		}
	)

	it.each(['autoRotate', 'focusOnDoubleClick'])(
		'drops a stored %s that is not a boolean, so the scene-wide one applies',
		(field) => {
			const { entry, repairs } = repairCameraEntry({ ...scene, [field]: 1 }, 0)
			expect(entry).not.toHaveProperty(field)
			expect(repairs).toEqual([{ cameraIndex: 0, field }])
			expect(
				repairCameraEntry({ ...scene, [field]: false }, 0).repairs
			).toEqual([])
		}
	)
})

describe("a camera's narrowScreens", () => {
	it('writes one of move-back, widen or keep only', () => {
		const write = (value: unknown) =>
			cameraSettingsSchema.safeParse({
				cameras: [{ ...scene, narrowScreens: value }]
			})
		for (const value of ['move-back', 'widen', 'keep']) {
			expect(write(value).success).toBe(true)
		}
		expect(write('stretch').error?.issues[0]?.path).toEqual([
			'cameras',
			0,
			'narrowScreens'
		])
	})

	it('drops a stored choice it does not know, so the camera is automatic', () => {
		const { entry, repairs } = repairCameraEntry(
			{ ...scene, narrowScreens: 'stretch' },
			0
		)
		expect(entry).not.toHaveProperty('narrowScreens')
		expect(repairs).toEqual([{ cameraIndex: 0, field: 'narrowScreens' }])
		expect(
			repairCameraEntry({ ...scene, narrowScreens: 'keep' }, 0).repairs
		).toEqual([])
	})
})

describe("a camera's keepOutside", () => {
	it('writes a boolean only', () => {
		const write = (value: unknown) =>
			cameraSettingsSchema.safeParse({
				cameras: [{ ...scene, keepOutside: value }]
			})
		expect(write(true).success).toBe(true)
		expect(write(false).success).toBe(true)
		expect(write('yes').error?.issues[0]?.path).toEqual([
			'cameras',
			0,
			'keepOutside'
		])
	})

	it('drops anything else, so the camera is automatic', () => {
		const { entry, repairs } = repairCameraEntry(
			{ ...scene, keepOutside: 'yes' },
			0
		)
		expect(entry).not.toHaveProperty('keepOutside')
		expect(repairs).toEqual([{ cameraIndex: 0, field: 'keepOutside' }])
	})
})

describe('cameraTransitionSchema', () => {
	it('reads avoidance settings only for the type that uses them', () => {
		const malformed = { samples: 1 }
		expect(
			cameraTransitionSchema.safeParse({
				type: 'linear',
				objectAvoidance: malformed
			}).success
		).toBe(true)
		expect(
			cameraTransitionSchema.safeParse({
				type: 'object_avoidance',
				objectAvoidance: malformed
			}).error?.issues[0]
		).toMatchObject({
			path: ['objectAvoidance', 'samples'],
			message: 'must be a number >= 2'
		})
	})
})

describe('isCameraTransition, the read form of cameraTransitionSchema', () => {
	it.each([
		{ type: 'none' },
		{ type: 'linear', duration: 0, easing: 'ease_in_out' },
		{ type: 'object_avoidance', objectAvoidance: { samples: 2, tension: 0.5 } },
		{ type: 'linear', objectAvoidance: 'carried as stored' },
		{ type: 'linear', extra: true },
		{ type: 'smooth' },
		{ type: 'linear', duration: -1 },
		{ type: 'linear', duration: Infinity },
		{ type: 'linear', easing: 'bounce' },
		{ type: 'object_avoidance', objectAvoidance: { samples: 1 } },
		{ type: 'object_avoidance', objectAvoidance: { clearance: '1' } },
		{ type: 'object_avoidance', objectAvoidance: [] },
		{},
		null,
		'linear'
	])("gives the write schema's answer for %o", (transition) => {
		expect(isCameraTransition(transition)).toBe(
			cameraTransitionSchema.safeParse(transition).success
		)
	})
})

describe('a read repair and the write schema', () => {
	it('leaves what it returns valid against the write schema', () => {
		const normalized = normalizeCameraSettings(
			{
				cameras: [
					{
						cameraId: 'pin',
						name: 'Pin',
						kind: 'hotspot',
						fov: 400,
						framingAspect: null,
						transition: { type: 'smooth' }
					}
				],
				sceneTransition: null
			} as never,
			{ onRepair: () => {} }
		)
		expect(cameraSettingsSchema.safeParse(normalized).success).toBe(true)
	})
})
