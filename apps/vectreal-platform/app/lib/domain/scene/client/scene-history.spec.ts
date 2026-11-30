/**
 * What one undo step is. The author thinks in actions - a click, a drag, a
 * name typed - and the settings change many times inside one, so the rules
 * that join changes are what make undo take back what the author did.
 */
import { describe, expect, it } from 'vitest'

import {
	MAX_SCENE_HISTORY_STEPS,
	SCENE_HISTORY_JOIN_MS,
	amendSceneHistory,
	changedSettingsPaths,
	describeSceneStep,
	emptySceneHistory,
	recordSceneChange,
	redoSceneStep,
	undoSceneStep
} from './scene-history'

import type {
	SceneEditContext,
	SceneEditSettings,
	SceneHistory,
	SceneSnapshot
} from './scene-history'

const base = {
	bounds: {},
	camera: { cameras: [{ cameraId: 'front', name: 'Front' }] },
	controls: {},
	environment: {},
	lighting: { lights: [{ role: 'key', intensity: 1 }] },
	shadows: {},
	normalization: { enabled: true },
	presentation: {},
	hotspots: []
} as unknown as SceneEditSettings

const snapshot = (
	settings: SceneEditSettings,
	thumbnailUrl = ''
): SceneSnapshot => ({
	settings,
	thumbnail: { url: thumbnailUrl, frame: null }
})

const withIntensity = (settings: SceneEditSettings, intensity: number) =>
	({
		...settings,
		lighting: { ...settings.lighting, lights: [{ role: 'key', intensity }] }
	}) as SceneEditSettings

const context = (
	overrides: Partial<SceneEditContext> = {}
): SceneEditContext => ({
	gesture: 1,
	isPointerDown: false,
	releasedAt: null,
	field: null,
	now: 0,
	...overrides
})

const start = (settings = base): SceneHistory =>
	recordSceneChange(emptySceneHistory, snapshot(settings), context())

describe('changedSettingsPaths', () => {
	it('names the leaves an edit replaced, and nothing it kept', () => {
		expect(changedSettingsPaths(base, withIntensity(base, 2))).toEqual([
			'lighting.lights.0.intensity'
		])
		expect(changedSettingsPaths(base, { ...base })).toEqual([])
	})
})

describe('recordSceneChange', () => {
	it('starts from the first scene it sees without making a step', () => {
		const history = start()
		expect(history.past).toHaveLength(0)
		expect(history.present?.settings).toBe(base)
	})

	it('makes one step of a drag, however many times the value moves', () => {
		let history = start()
		for (const [i, intensity] of [1.2, 1.5, 1.9].entries()) {
			history = recordSceneChange(
				history,
				snapshot(withIntensity(base, intensity)),
				// Pauses longer than the join window while the pointer stays down.
				context({ isPointerDown: true, now: i * 5000 })
			)
		}
		expect(history.past).toHaveLength(1)
		expect(history.past[0].before.settings).toBe(base)
	})

	it("joins the lighting panel's commit that lands just after the drag lets go", () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 1.5)),
			context({ isPointerDown: true, now: 100 })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 1.8)),
			context({ now: 100 + 250 })
		)
		expect(history.past).toHaveLength(1)
	})

	it('joins that commit when the drag went on long after its previous one', () => {
		// A commit mid-drag, then more moving, then the commit after letting go.
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 1.5)),
			context({ isPointerDown: true, now: 100 })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 1.8)),
			context({ releasedAt: 3000, now: 3000 + 250 })
		)
		expect(history.past).toHaveLength(1)
	})

	it('keeps two clicks apart, even on the same control in quick succession', () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context({ gesture: 1, now: 0 })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 3)),
			context({ gesture: 2, now: 50 })
		)
		expect(history.past).toHaveLength(2)
	})

	it('joins a drag whose first tick created the setting it moves', () => {
		const withTransition = (duration?: number) =>
			({
				...base,
				camera: {
					...base.camera,
					...(duration === undefined
						? {}
						: { sceneTransition: { type: 'smooth', duration } })
				}
			}) as unknown as SceneEditSettings
		let history = recordSceneChange(
			start(withTransition()),
			snapshot(withTransition(0.5)),
			context({ isPointerDown: true })
		)
		history = recordSceneChange(
			history,
			snapshot(withTransition(0.8)),
			context({ isPointerDown: true })
		)
		expect(history.past).toHaveLength(1)
		// Not a parent's sibling: a field elsewhere stays its own step.
		history = recordSceneChange(
			history,
			snapshot({
				...withTransition(0.8),
				normalization: { enabled: false }
			} as SceneEditSettings),
			context({ isPointerDown: true })
		)
		expect(history.past).toHaveLength(2)
	})

	it('tells a field from another whose name starts the same', () => {
		const withControls = (speed: number, speedLimit: number) =>
			({
				...base,
				controls: { speed, speedLimit }
			}) as unknown as SceneEditSettings
		let history = recordSceneChange(
			start(withControls(1, 1)),
			snapshot(withControls(2, 1)),
			context({ isPointerDown: true })
		)
		history = recordSceneChange(
			history,
			snapshot(withControls(2, 2)),
			context({ isPointerDown: true })
		)
		expect(history.past).toHaveLength(2)
	})

	it('keeps changes to different settings apart', () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context({ now: 0 })
		)
		history = recordSceneChange(
			history,
			snapshot({
				...withIntensity(base, 2),
				normalization: { enabled: false }
			} as SceneEditSettings),
			context({ now: 10 })
		)
		expect(history.past).toHaveLength(2)
	})

	it('makes one step of a field visit, however slowly it is typed', () => {
		const field = {}
		const rename = (name: string) =>
			snapshot({
				...base,
				camera: { cameras: [{ cameraId: 'front', name }] }
			} as SceneEditSettings)
		let history = start()
		for (const [i, name] of ['F', 'Fr', 'Fro'].entries()) {
			history = recordSceneChange(
				history,
				rename(name),
				context({ field, now: i * 5000 })
			)
		}
		expect(history.past).toHaveLength(1)
	})

	it('separates a nudge that comes after the join window', () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context({ now: 0 })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 3)),
			context({ now: SCENE_HISTORY_JOIN_MS + 1 })
		)
		expect(history.past).toHaveLength(2)
	})

	it('drops a step that ends where it began', () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context({ isPointerDown: true })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 1)),
			context({ isPointerDown: true })
		)
		expect(history.past).toHaveLength(0)
	})

	it('gives every step holding a thumbnail the address a save stored it at', () => {
		const captured = 'data:image/webp;base64,AAAA'
		const stored = 'https://stored/thumbnail.webp'
		// The opening view set (with its capture), then a lighting edit.
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2), captured),
			context({ gesture: 1 })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 3), captured),
			context({ gesture: 2 })
		)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 3), stored),
			context({ gesture: 2 })
		)

		expect(history.past).toHaveLength(2)
		const undone = undoSceneStep(history)!
		expect(undone.step.before.thumbnail.url).toBe(stored)
		// Before the capture, the scene had no thumbnail, and still had none.
		expect(undoSceneStep(undone.history)!.step.before.thumbnail.url).toBe('')
	})

	it('moves the present, without a step, when only the thumbnail changes', () => {
		const history = recordSceneChange(
			start(),
			snapshot(base, 'https://stored/thumbnail.webp'),
			context()
		)
		expect(history.past).toHaveLength(0)
		expect(history.present?.thumbnail.url).toBe('https://stored/thumbnail.webp')
	})

	it('drops the oldest steps past the limit', () => {
		let history = start()
		for (let i = 0; i < MAX_SCENE_HISTORY_STEPS + 5; i++) {
			history = recordSceneChange(
				history,
				snapshot(withIntensity(base, i + 2)),
				context({ gesture: i })
			)
		}
		expect(history.past).toHaveLength(MAX_SCENE_HISTORY_STEPS)
	})

	it('clears what could be redone once a new edit is made', () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context()
		)
		history = undoSceneStep(history)!.history
		expect(history.future).toHaveLength(1)
		history = recordSceneChange(
			history,
			snapshot(withIntensity(base, 3)),
			context({ gesture: 2 })
		)
		expect(history.future).toHaveLength(0)
	})
})

describe('undo and redo', () => {
	it('walks back to where a step began and forward to where it ended', () => {
		const edited = withIntensity(base, 2)
		const history = recordSceneChange(start(), snapshot(edited), context())

		const undone = undoSceneStep(history)!
		expect(undone.step.before.settings).toBe(base)
		expect(undone.history.present?.settings).toBe(base)

		const redone = redoSceneStep(undone.history)!
		expect(redone.history.present?.settings).toBe(edited)
		expect(redoSceneStep(redone.history)).toBeNull()
		expect(undoSceneStep(start())).toBeNull()
	})
})

describe('amendSceneHistory', () => {
	it('applies a write that is not an edit to every step, so undo keeps it', () => {
		let history = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context()
		)
		history = amendSceneHistory(history, (settings) => ({
			...settings,
			normalization: { enabled: false }
		}))
		expect(history.past).toHaveLength(1)
		const undone = undoSceneStep(history)!
		expect(undone.step.before.settings.normalization).toEqual({
			enabled: false
		})
		expect(undone.step.after.settings.normalization).toEqual({ enabled: false })
		expect(history.present?.settings.normalization).toEqual({ enabled: false })
	})
})

describe('describeSceneStep', () => {
	it('names the section an edit belongs to, preferring what caused the rest', () => {
		const history = recordSceneChange(
			start(),
			snapshot({
				...base,
				normalization: { enabled: false },
				hotspots: [{ id: 'a' }]
			} as unknown as SceneEditSettings),
			context()
		)
		expect(describeSceneStep(history.past[0])).toBe('Model size change')
		const lighting = recordSceneChange(
			start(),
			snapshot(withIntensity(base, 2)),
			context()
		)
		expect(describeSceneStep(lighting.past[0])).toBe('Lighting change')
	})
})
