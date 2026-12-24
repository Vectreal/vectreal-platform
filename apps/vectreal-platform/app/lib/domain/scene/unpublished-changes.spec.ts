/**
 * The list a publisher reads before publishing: every change a visitor would
 * see has a name, and nothing the app writes by itself does.
 */
import { DEFAULT_SCENE_TRANSITION, resolveLighting } from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import {
	balancedPreset,
	originalPreset
} from '../../../constants/optimizations'
import {
	defaultLighting,
	newSceneCameraOptions,
	withSceneSettingsDefaults
} from '../../../constants/viewer-defaults'
import { columnBackedSceneSettings } from './scene-settings-comparison'
import { parseSettingsData } from './server/scene-settings-payload.parser.server'
import { describeUnpublishedChanges } from './unpublished-changes'

import type { PublishSourcePart } from './publish-source'
import type { SceneVersion } from './unpublished-changes'
import type {
	AnimationSettings,
	HotspotDefinition,
	SceneSettings
} from '@vctrl/core'

const SCENE_ID = '22222222-2222-4222-8222-222222222222'
const artwork = (assetId: string) => `/api/scenes/${SCENE_ID}/assets/${assetId}`

const marker: HotspotDefinition = {
	id: '44444444-4444-4444-8444-444444444444',
	name: 'Zipper',
	worldPosition: [0.1, 0.2, 0.3],
	linkedCameraId: 'close-up',
	visible: true,
	internalOnly: false,
	stylePreset: 'image',
	payloadUrl: artwork('11111111-1111-4111-8111-111111111111')
}
const closeUp = {
	cameraId: 'close-up',
	name: 'Zipper',
	kind: 'hotspot' as const,
	position: [1, 1, 1] as [number, number, number]
}
const animation: AnimationSettings = {
	enabled: true,
	mode: 'simultaneous',
	autoplay: true,
	loopSequence: false,
	showControls: true,
	clips: []
}
const settings: SceneSettings = {
	lighting: defaultLighting,
	camera: {
		...newSceneCameraOptions,
		cameras: [...(newSceneCameraOptions.cameras ?? []), closeUp]
	},
	hotspots: [marker],
	presentation: { showInfoPopover: true }
}
const scene: SceneVersion = {
	name: 'Chair',
	description: 'Oak',
	settings,
	optimizationSettings: balancedPreset
}

const changesTo = (
	next: Partial<SceneSettings>,
	parts: PublishSourcePart[] = []
) =>
	describeUnpublishedChanges(
		scene,
		{ ...scene, settings: { ...settings, ...next } },
		parts
	)

/** What opening a scene in the Publisher and saving it stores. */
const openedAndSaved = (stored: SceneSettings): SceneSettings => {
	const opened = {
		...withSceneSettingsDefaults(stored),
		lighting: stored.lighting ?? resolveLighting(stored),
		hotspots: stored.hotspots ?? []
	}
	const saved = parseSettingsData({ settings: JSON.stringify(opened) })
	if (saved instanceof Response) throw new Error('The save was refused')
	// A section the save left out keeps what the row held.
	return {
		...stored,
		...columnBackedSceneSettings(saved),
		hotspots: saved.hotspots
	}
}

describe('describeUnpublishedChanges', () => {
	it('names nothing for the same scene', () => {
		expect(describeUnpublishedChanges(scene, structuredClone(scene))).toEqual(
			[]
		)
	})

	it.each<[string, Partial<SceneSettings>]>([
		[
			'Lighting',
			{
				lighting: {
					...defaultLighting,
					environment: { ...defaultLighting.environment, intensity: 3 }
				}
			}
		],
		[
			'Lighting',
			{ lighting: { ...defaultLighting, occlusion: { mode: 'baked' } } }
		],
		[
			'Background',
			{
				lighting: {
					...defaultLighting,
					background: { type: 'color', color: '#123456' }
				} as SceneSettings['lighting']
			}
		],
		[
			'Materials',
			{ materials: [{ name: 'Oak', index: 0, fingerprint: 'f', metallic: 1 }] }
		],
		['Materials', { presentation: { materialVariant: 'Walnut' } }],
		['Materials', { presentation: { showMaterialVariantPicker: true } }],
		['Camera', { camera: { ...settings.camera, showControls: false } }],
		[
			'Camera',
			{ camera: { ...settings.camera, sceneTransition: { type: 'none' } } }
		],
		[
			'Camera',
			{
				controls: { ...withSceneSettingsDefaults({}).controls, rotateSpeed: 1 }
			}
		],
		['Hotspots', { hotspots: [{ ...marker, name: 'Button' }] }],
		[
			'Hotspots',
			{
				hotspots: [
					{
						...marker,
						payloadUrl: artwork('33333333-3333-4333-8333-333333333333')
					}
				]
			}
		],
		[
			'Hotspots',
			{
				camera: {
					...settings.camera,
					cameras: [
						...(newSceneCameraOptions.cameras ?? []),
						{ ...closeUp, position: [2, 1, 1] }
					]
				}
			}
		],
		['Hotspots', { presentation: { showSceneViewReturn: false } }],
		['Animation', { animation }],
		['Publish settings', { presentation: { showInfoPopover: false } }],
		['Publish settings', { presentation: { altText: 'A chair' } }],
		['Publish settings', { presentation: { interactionStart: 'tap' } }],
		['Model', { normalization: { enabled: true, minSize: 1, maxSize: 2 } }]
	])('names %s alone for its change', (name, next) => {
		expect(changesTo(next)).toEqual([name])
	})

	it('compares a program and rules no save accepts any more as they are', () => {
		const stored = (mode: string): SceneVersion => ({
			settings: {
				animation: { ...animation, mode } as never,
				interactions: [{ id: 'broken', actions: [] }] as never
			}
		})
		expect(describeUnpublishedChanges(stored('old'), stored('old'))).toEqual([])
		expect(describeUnpublishedChanges(stored('old'), stored('older'))).toEqual([
			'Animation'
		])
	})

	it('reads a program with clips no viewer can play', () => {
		for (const clips of [[null], {}]) {
			const stored = {
				settings: { animation: { ...animation, clips } as never }
			}
			expect(describeUnpublishedChanges(stored, stored)).toEqual([])
		}
	})

	// Together or one after the other, clips start by it, and those that move the
	// same part blend by it.
	it.each(['simultaneous', 'sequence'])(
		'names another order of clips, %s',
		(mode) => {
			const ordered = (...ids: string[]): SceneVersion => ({
				settings: {
					animation: {
						...animation,
						mode,
						clips: ['a', 'b'].map((clipId) => ({
							clipId,
							enabled: true,
							order: ids.indexOf(clipId)
						}))
					} as never
				}
			})
			expect(
				describeUnpublishedChanges(ordered('a', 'b'), ordered('b', 'a'))
			).toEqual(['Animation'])
		}
	)

	// A marker's clip takes its speed from the program, on or off.
	it('names another speed for the clip a marker starts', () => {
		const at = (timeScale: number): SceneVersion => ({
			settings: {
				hotspots: [{ ...marker, linkedAnimationClipId: 'open' }],
				animation: {
					...animation,
					enabled: false,
					clips: [{ clipId: 'open', timeScale } as never]
				}
			}
		})
		expect(describeUnpublishedChanges(at(1), at(3))).toEqual(['Animation'])
		// The viewer plays a speed of 0 at 1.
		expect(describeUnpublishedChanges(at(0), at(1))).toEqual([])
		expect(
			describeUnpublishedChanges(
				{ settings: { ...at(1).settings, animation: undefined } },
				at(1)
			)
		).toEqual([])
	})

	it('names only the marker when it starts another clip, or in another order', () => {
		const starting = (...clipIds: string[]): SceneVersion => ({
			settings: {
				hotspots: clipIds.map((linkedAnimationClipId, index) => ({
					...marker,
					id: `marker-${index}`,
					linkedAnimationClipId
				}))
			}
		})
		expect(
			describeUnpublishedChanges(starting('open'), starting('close'))
		).toEqual(['Hotspots'])
		expect(
			describeUnpublishedChanges(
				starting('open', 'close'),
				starting('close', 'open')
			)
		).toEqual(['Hotspots'])
	})

	it('names the scene name and description', () => {
		expect(
			describeUnpublishedChanges(scene, { ...scene, name: 'Stool' })
		).toEqual(['Name'])
		expect(
			describeUnpublishedChanges(scene, { ...scene, description: null })
		).toEqual(['Description'])
	})

	it('lists several changes in the order of the tools', () => {
		expect(
			changesTo({
				hotspots: [],
				camera: { ...newSceneCameraOptions, showControls: false },
				lighting: { ...defaultLighting, localLights: [], lights: [] }
			})
		).toEqual(['Lighting', 'Camera', 'Hotspots'])
	})

	describe('while the model file differs', () => {
		const parts: PublishSourcePart[] = [
			'model',
			'draco',
			'gpuTextures',
			'bakes'
		]

		// Without a name the scene would read as live with nothing to publish.
		it.each(parts)('names something for %s alone', (part) => {
			expect(changesTo({}, [part])).toHaveLength(1)
		})

		it('names a new model', () => {
			expect(changesTo({}, ['model'])).toEqual(['Model'])
		})

		it('names the material edit rather than the model it was written into', () => {
			expect(
				changesTo(
					{ materials: [{ name: 'Oak', index: 0, fingerprint: 'f' }] },
					['model']
				)
			).toEqual(['Materials'])
		})

		// The opening variant is a setting; it explains no new file.
		it('names a new model beside another opening variant', () => {
			expect(
				changesTo({ presentation: { materialVariant: 'Walnut' } }, ['model'])
			).toEqual(['Materials', 'Model'])
		})

		it('names the optimization that rebuilt it', () => {
			expect(
				describeUnpublishedChanges(
					scene,
					{ ...scene, optimizationSettings: null },
					['model', 'draco', 'gpuTextures']
				)
			).toEqual(['Optimization'])
		})

		it('names a new model beside a Draco change, which cannot explain it', () => {
			expect(
				describeUnpublishedChanges(
					scene,
					{
						...scene,
						optimizationSettings: {
							...balancedPreset,
							draco: { ...balancedPreset.draco, enabled: false }
						}
					},
					['model', 'draco']
				)
			).toEqual(['Optimization', 'Model'])
		})

		it('names Draco alone, which leaves the stored model as it was', () => {
			const draco = { ...balancedPreset.draco, enabled: false }
			expect(
				describeUnpublishedChanges(
					scene,
					{
						...scene,
						optimizationSettings: { ...balancedPreset, draco }
					},
					['draco']
				)
			).toEqual(['Optimization'])
		})

		it('names the texture switch by the place that sets it', () => {
			expect(
				changesTo({ presentation: { compressTexturesForGpu: false } }, [
					'gpuTextures'
				])
			).toEqual(['Publish settings'])
		})

		it('names that place beside an optimization changed with it', () => {
			expect(
				describeUnpublishedChanges(
					scene,
					{
						...scene,
						optimizationSettings: null,
						settings: {
							...settings,
							presentation: { compressTexturesForGpu: true }
						}
					},
					['model', 'gpuTextures']
				)
			).toEqual(['Publish settings', 'Optimization'])
		})

		it('names a studio finish not drawn yet, with the same settings on both sides', () => {
			expect(changesTo({}, ['bakes'])).toEqual(['Lighting'])
		})
	})

	describe('raises no alarm for', () => {
		it.each<[string, SceneSettings]>([
			['a new scene', settings],
			['a scene with nothing stored', {}],
			[
				'a scene saved before lighting',
				{
					environment: { preset: 'studio-key', background: true },
					shadows: { enabled: true, ao: true }
				}
			],
			[
				'a scene with untagged cameras',
				{
					camera: {
						activeCameraId: 'b',
						cameras: [
							{ cameraId: 'a', name: 'Front' },
							{ cameraId: 'b', name: 'Back', initial: true },
							closeUp
						]
					},
					hotspots: [marker]
				}
			],
			[
				'a scene whose only cameras belong to markers',
				{ camera: { cameras: [closeUp] }, hotspots: [marker] }
			],
			[
				'a scene with animation, interactions, material edits and lights',
				{
					animation: { ...animation, clips: [{ clipId: 'open' }] } as never,
					interactions: [
						{
							id: 'start',
							trigger: { source: 'viewer', type: 'viewer_ready' },
							actions: [{ type: 'activate_camera', cameraId: 'default' }]
						}
					],
					camera: newSceneCameraOptions,
					materials: [{ name: 'Oak', index: 0, fingerprint: 'f', metallic: 1 }],
					lighting: {
						...defaultLighting,
						localLights: [{ id: 'l', type: 'glow', position: [0, 1, 0] }]
					}
				}
			],
			[
				'a scene with partial controls and presentation',
				{ controls: { enableZoom: false }, presentation: {} }
			]
		])('opening and saving %s', (_, stored) => {
			expect(
				describeUnpublishedChanges(
					{ settings: stored },
					{ settings: openedAndSaved(stored) }
				)
			).toEqual([])
		})

		it('a marker only the editor shows, and the camera it brings', () => {
			expect(
				changesTo({
					hotspots: [
						marker,
						{
							...marker,
							id: 'note',
							internalOnly: true,
							linkedCameraId: 'note-camera'
						}
					],
					camera: {
						...settings.camera,
						cameras: [
							...(settings.camera?.cameras ?? []),
							{ ...closeUp, cameraId: 'note-camera' }
						]
					}
				})
			).toEqual([])
		})

		it('an edit to a marker visitors never see', () => {
			const hidden = { ...marker, visible: false }
			expect(
				describeUnpublishedChanges(
					{ settings: { hotspots: [hidden] } },
					{
						settings: {
							hotspots: [{ ...hidden, name: 'Seam', worldPosition: [9, 9, 9] }]
						}
					}
				)
			).toEqual([])
		})

		it('the loop of a sequence, while clips play together', () => {
			const playing = (
				mode: string,
				loopSequence: boolean,
				first: string
			): SceneVersion => ({
				settings: {
					animation: {
						...animation,
						mode,
						loopSequence,
						clips: ['a', 'b'].map((clipId) => ({
							clipId,
							enabled: true,
							order: clipId === first ? 0 : 1
						}))
					} as never
				}
			})
			const changes = (mode: string, loop: boolean, first: string) =>
				describeUnpublishedChanges(
					playing(mode, false, 'a'),
					playing(mode, loop, first)
				)
			expect(changes('simultaneous', true, 'a')).toEqual([])
			expect(changes('sequence', true, 'a')).toEqual(['Animation'])
			expect(changes('sequence', false, 'b')).toEqual(['Animation'])
		})

		it('a program switched on with nothing to play or control', () => {
			const program = (enabled: boolean): SceneVersion => ({
				settings: {
					animation: {
						...animation,
						enabled,
						showControls: false,
						clips: [{ clipId: 'a', enabled: false, order: 0 }] as never
					}
				}
			})
			expect(describeUnpublishedChanges(program(false), program(true))).toEqual(
				[]
			)
		})

		it('how a clip the program leaves out would play', () => {
			const withClip = (loop: string, order: number): SceneVersion => ({
				settings: {
					animation: {
						...animation,
						clips: [
							{ clipId: 'a', enabled: true, order: 1 },
							{ clipId: 'b', enabled: false, order, loop }
						] as never
					}
				}
			})
			expect(
				describeUnpublishedChanges(withClip('repeat', 0), withClip('once', 2))
			).toEqual([])
		})

		it('the haze of a beam not shown', () => {
			const [light] = defaultLighting.lights ?? []
			const hazy = (haze: number, beamVisible: boolean): SceneVersion => ({
				settings: {
					lighting: {
						...defaultLighting,
						lights: light ? [light] : [],
						localLights: [
							{
								id: 'l',
								type: 'spot',
								enabled: true,
								position: [0, 1, 0],
								beamVisible,
								haze
							}
						]
					}
				}
			})
			expect(
				describeUnpublishedChanges(hazy(0.4, false), hazy(0.9, false))
			).toEqual([])
			expect(
				describeUnpublishedChanges(hazy(0.4, true), hazy(0.9, true))
			).toEqual(['Lighting'])
		})

		it('clips stored in another place with the same order', () => {
			const inPlaces = (ids: string[]): SceneVersion => ({
				settings: {
					animation: {
						...animation,
						clips: ids.map(
							(clipId) => ({ clipId, order: clipId === 'a' ? 1 : 0 }) as never
						)
					}
				}
			})
			expect(
				describeUnpublishedChanges(inPlaces(['a', 'b']), inPlaces(['b', 'a']))
			).toEqual([])
		})

		it('occlusion and lights set up but left off', () => {
			const [light] = defaultLighting.lights ?? []
			const off = (intensity: number): SceneVersion => ({
				settings: {
					lighting: {
						...defaultLighting,
						occlusion: { mode: 'off', live: { intensity } },
						lights: [{ ...light, enabled: false, intensity }],
						localLights: [
							{
								id: 'l',
								type: 'glow',
								enabled: false,
								position: [0, intensity, 0]
							}
						]
					}
				}
			})
			expect(describeUnpublishedChanges(off(1), off(3))).toEqual([])
		})

		it('a rule switched off', () => {
			expect(
				changesTo({
					interactions: [
						{
							id: 'start',
							enabled: false,
							trigger: { source: 'viewer', type: 'viewer_ready' },
							actions: [{ type: 'activate_camera', cameraId: 'default' }]
						}
					]
				})
			).toEqual([])
		})

		it('an animation set up but left off', () => {
			expect(
				changesTo({
					animation: { ...animation, enabled: false, mode: 'sequence' }
				})
			).toEqual([])
		})

		it('a clip found at another place in the model', () => {
			const at = (sourceIndex: number): SceneVersion => ({
				settings: {
					animation: {
						...animation,
						clips: [{ clipId: 'open', sourceIndex, order: 0 } as never]
					}
				}
			})
			expect(describeUnpublishedChanges(at(0), at(3))).toEqual([])
		})

		it('spaces around the alt text', () => {
			const alt = (altText: string): SceneVersion => ({
				settings: { presentation: { altText } }
			})
			expect(describeUnpublishedChanges(alt('Chair'), alt('Chair '))).toEqual(
				[]
			)
		})

		it('a redrawn shadow', () => {
			expect(
				changesTo({
					shadows: { baked: { assetId: 'new' } } as SceneSettings['shadows']
				})
			).toEqual([])
		})

		it('a marker position the database rounded', () => {
			expect(
				changesTo({
					hotspots: [
						{
							...marker,
							worldPosition: marker.worldPosition.map(Math.fround) as [
								number,
								number,
								number
							]
						}
					]
				})
			).toEqual([])
		})

		it('key order, and null where a field was absent', () => {
			const controls = { enableZoom: false, rotateSpeed: 1 }
			expect(
				describeUnpublishedChanges(
					{ settings: { controls } },
					{
						settings: {
							controls: { rotateSpeed: 1, enableZoom: false },
							animation: null as never
						}
					}
				)
			).toEqual([])
		})

		it('a camera default written out', () => {
			expect(
				changesTo({
					camera: {
						...settings.camera,
						sceneTransition: DEFAULT_SCENE_TRANSITION,
						showControls: true
					}
				})
			).toEqual([])
			const { sceneTransition: _default, ...camera } = settings.camera ?? {}
			expect(changesTo({ camera })).toEqual([])
		})

		it("a light's name in the Lighting tool", () => {
			const light = {
				id: 'l',
				type: 'glow' as const,
				position: [0, 1, 0] as [number, number, number]
			}
			const lit = (name: string): SceneVersion => ({
				settings: {
					lighting: { ...defaultLighting, localLights: [{ ...light, name }] }
				}
			})
			expect(describeUnpublishedChanges(lit('Lamp'), lit('Bulb'))).toEqual([])
		})

		it('an optimization setting that builds the same file', () => {
			expect(
				describeUnpublishedChanges(scene, {
					...scene,
					optimizationSettings: originalPreset
				})
			).toEqual([])
		})
	})
})
