import type { CapturedThumbnailFrame } from '../../../../types/publisher-config'
import type { SceneSettings } from '@vctrl/core'

/**
 * The saved settings as the Publisher's atoms hold them: every field the atoms
 * always carry is present, and only animation and interactions may be absent.
 */
export type SceneEditSettings = Omit<
	Required<SceneSettings>,
	'animation' | 'interactions'
> &
	Pick<SceneSettings, 'animation' | 'interactions'>

/**
 * The scene as one undo step leaves it: the saved settings exactly as the
 * Publisher's atoms hold them, plus the opening view's thumbnail, which
 * setting the opening view writes together with that camera's pose.
 *
 * Atom values are replaced, never changed in place, so a snapshot holds
 * references and costs only what an edit replaced.
 */
export interface SceneSnapshot {
	settings: SceneEditSettings
	thumbnail: {
		url: string
		frame: CapturedThumbnailFrame | null
	}
}

export interface SceneHistoryStep {
	before: SceneSnapshot
	after: SceneSnapshot
	/** What the step changed, as settings paths, for joining the next change. */
	paths: string
	/** The pointer press the step started in; see {@link SceneEditContext}. */
	gesture: number
	/** The field that had focus when the step started, if any. */
	field: unknown
	lastChangeAt: number
}

export interface SceneHistory {
	past: SceneHistoryStep[]
	future: SceneHistoryStep[]
	/** The scene as the history last saw it. Null until a scene is open. */
	present: SceneSnapshot | null
}

/** What was going on when a change arrived, for deciding what one step is. */
export interface SceneEditContext {
	/** Counts pointer presses; a new press starts a new step. */
	gesture: number
	isPointerDown: boolean
	/** When this press let go, or null while it is held or was no press. */
	releasedAt: null | number
	/** The editable element with focus, or null. */
	field: unknown
	now: number
}

export const MAX_SCENE_HISTORY_STEPS = 100

/**
 * A later change joins the step before it within this long of that step's
 * last change, or of the press that made it letting go, when nothing else
 * separates them. Arrow-key nudges land here, and so does the lighting
 * panel's commit 250 ms after a drag's last move, which would otherwise be a
 * second step for one drag: the drag may have gone on long past its previous
 * commit.
 */
export const SCENE_HISTORY_JOIN_MS = 1000

export const emptySceneHistory: SceneHistory = {
	past: [],
	future: [],
	present: null
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	value !== null &&
	typeof value === 'object' &&
	Object.getPrototypeOf(value) === Object.prototype

/**
 * The paths that differ between two settings objects, compared by reference
 * first, so the walk only descends into what an edit replaced.
 */
export function changedSettingsPaths(
	before: unknown,
	after: unknown,
	path = ''
): string[] {
	if (Object.is(before, after)) return []
	const bothArrays = Array.isArray(before) && Array.isArray(after)
	if (!bothArrays && !(isPlainObject(before) && isPlainObject(after))) {
		return [path]
	}
	const a = before as Record<string, unknown>
	const b = after as Record<string, unknown>
	const keys = new Set([...Object.keys(a), ...Object.keys(b)])
	const paths: string[] = []
	for (const key of keys) {
		paths.push(
			...changedSettingsPaths(a[key], b[key], path ? `${path}.${key}` : key)
		)
	}
	return paths
}

/** Whether one path is the other or lies inside it. */
const isRelatedPath = (a: string, b: string) =>
	a === b || b.startsWith(`${a}.`) || a.startsWith(`${b}.`)

/**
 * Whether a change touches only what a step already changed. Related, not
 * equal: the first edit to a setting the scene did not have yet replaces its
 * whole object (`camera.sceneTransition`), and the drag that follows changes a
 * field inside it (`camera.sceneTransition.duration`).
 */
const continuesPaths = (open: readonly string[], changed: readonly string[]) =>
	changed.every((path) => open.some((step) => isRelatedPath(step, path)))

const isSameThumbnail = (a: SceneSnapshot, b: SceneSnapshot) =>
	a.thumbnail.url === b.thumbnail.url && a.thumbnail.frame === b.thumbnail.frame

/**
 * Takes in the scene as it is now. A change to the settings becomes a step, or
 * joins the last one when it continues the same edit: the same settings
 * changing, in the same pointer press, while the pointer is still down, focus
 * is still in the field it started in, or within {@link SCENE_HISTORY_JOIN_MS}
 * of the step's last change or of the press letting go.
 *
 * A thumbnail that changes alone is not an edit: a save storing the captured
 * image at its address, or an upload's own opening view. Every snapshot that
 * held the thumbnail it replaced takes the new one, so undo cannot put back an
 * image the scene has already stored, and an upload's first image is where
 * every step starts.
 */
export function recordSceneChange(
	history: SceneHistory,
	next: SceneSnapshot,
	context: SceneEditContext
): SceneHistory {
	const { present } = history
	if (!present) return { ...history, present: next }

	const changed = changedSettingsPaths(present.settings, next.settings)
	if (changed.length === 0) {
		if (isSameThumbnail(present, next)) return history
		const retitle = (snapshot: SceneSnapshot): SceneSnapshot =>
			isSameThumbnail(snapshot, present)
				? { ...snapshot, thumbnail: next.thumbnail }
				: snapshot
		const retitleStep = (step: SceneHistoryStep): SceneHistoryStep => ({
			...step,
			before: retitle(step.before),
			after: retitle(step.after)
		})
		return {
			past: history.past.map(retitleStep),
			future: history.future.map(retitleStep),
			present: next
		}
	}

	const paths = changed.join('\n')
	const open = history.past.at(-1)
	const joins =
		open !== undefined &&
		history.future.length === 0 &&
		continuesPaths(open.paths.split('\n'), changed) &&
		open.gesture === context.gesture &&
		(context.isPointerDown ||
			(context.field !== null && open.field === context.field) ||
			context.now -
				Math.max(open.lastChangeAt, context.releasedAt ?? -Infinity) <=
				SCENE_HISTORY_JOIN_MS)

	if (joins) {
		const merged = {
			...open,
			after: next,
			paths: [...new Set([...open.paths.split('\n'), ...changed])].join('\n'),
			lastChangeAt: context.now
		}
		// A step that ends where it began (a toggle and back) is no step.
		const past =
			changedSettingsPaths(merged.before.settings, next.settings).length === 0
				? history.past.slice(0, -1)
				: [...history.past.slice(0, -1), merged]
		return { ...history, past, present: next }
	}

	const step: SceneHistoryStep = {
		before: present,
		after: next,
		paths,
		gesture: context.gesture,
		field: context.field,
		lastChangeAt: context.now
	}
	return {
		past: [...history.past, step].slice(-MAX_SCENE_HISTORY_STEPS),
		future: [],
		present: next
	}
}

/** Steps back, returning the snapshot to put on screen, or null at the start. */
export function undoSceneStep(
	history: SceneHistory
): { history: SceneHistory; step: SceneHistoryStep } | null {
	const step = history.past.at(-1)
	if (!step) return null
	return {
		step,
		history: {
			past: history.past.slice(0, -1),
			future: [step, ...history.future],
			present: step.before
		}
	}
}

/** Steps forward again, returning the snapshot to put on screen, or null. */
export function redoSceneStep(
	history: SceneHistory
): { history: SceneHistory; step: SceneHistoryStep } | null {
	const [step, ...future] = history.future
	if (!step) return null
	return {
		step,
		history: {
			past: [...history.past, step],
			future,
			present: step.after
		}
	}
}

/**
 * Applies a write that is not the author's edit to every snapshot the history
 * holds, so it is neither a step nor taken back by one: the save's hotspot
 * artwork addresses, an upload's own opening view, clips re-pointed to the
 * loaded model.
 */
export function amendSceneHistory(
	history: SceneHistory,
	transform: (settings: SceneEditSettings) => SceneEditSettings
): SceneHistory {
	const amend = (snapshot: SceneSnapshot): SceneSnapshot => {
		const settings = transform(snapshot.settings)
		return settings === snapshot.settings ? snapshot : { ...snapshot, settings }
	}
	const amendStep = (step: SceneHistoryStep): SceneHistoryStep => ({
		...step,
		before: amend(step.before),
		after: amend(step.after)
	})
	return {
		past: history.past.map(amendStep),
		future: history.future.map(amendStep),
		present: history.present && amend(history.present)
	}
}

const SECTION_LABELS: ReadonlyArray<[keyof SceneEditSettings, string]> = [
	// First match wins: a step that rescales the model also moves hotspots and
	// cameras, and a hotspot edit also writes its camera and interactions.
	['normalization', 'Model size change'],
	['hotspots', 'Hotspot change'],
	['interactions', 'Hotspot change'],
	['animation', 'Animation change'],
	['lighting', 'Lighting change'],
	['camera', 'Camera change'],
	['controls', 'Controls change'],
	['presentation', 'Viewer options change'],
	['environment', 'Environment change'],
	['shadows', 'Shadow change'],
	['bounds', 'Model bounds change']
]

/** What a step changed, in the words the undo and redo controls use. */
export function describeSceneStep(step: SceneHistoryStep): string {
	const sections = new Set(
		step.paths.split('\n').map((path) => path.split('.')[0])
	)
	return (
		SECTION_LABELS.find(([key]) => sections.has(key))?.[1] ?? 'Scene change'
	)
}
