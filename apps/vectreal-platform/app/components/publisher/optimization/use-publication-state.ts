import { useAtomValue } from 'jotai/react'
import { useMemo } from 'react'

import { originalPreset } from '../../../constants/optimizations'
import { optimizationsMatch } from '../../../lib/domain/scene/client/optimization-inference'
import {
	describeUnpublishedChanges,
	type SceneChange
} from '../../../lib/domain/scene/unpublished-changes'
import {
	currentSceneIdAtom,
	lastSavedAtAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
	sceneMetaAtom
} from '../../../lib/stores/publisher-config-store'
import {
	documentOptimizationsAtom,
	optimizationRuntimeAtom
} from '../../../lib/stores/scene-optimization-store'
import { sceneViewerSettingsAtom } from '../../../lib/stores/scene-settings-store'
import {
	usePublishedFileState,
	type PublishedFileState
} from './use-publish-size-projection'

import type { ScenePublishStateResponse } from '../../../types/api'

/**
 * Whether visitors see a save of the open scene only once it is published, as
 * the server last answered. Its stats describe one scene, so while another
 * opens this reads false, which promises nothing.
 */
export function useSavesArePrivate(): boolean {
	const sceneId = useAtomValue(currentSceneIdAtom)
	const { latestSceneStats } = useAtomValue(optimizationRuntimeAtom)
	return (
		latestSceneStats?.sceneId === sceneId &&
		latestSceneStats?.savesArePrivate === true
	)
}

/** When a setting reaches embeds and preview links, to end a sentence with. */
export function useGoesLive(): string {
	return useSavesArePrivate() ? 'once you publish' : 'as soon as you save'
}

/**
 * What the settings, name and description on screen would change for visitors
 * if they were published now. The model file is not among them
 * (`usePublishedFileState`). Always empty while a save goes live by itself:
 * none of it waits for a publish then.
 */
export function useUnpublishedSettings(): SceneChange[] {
	const savesArePrivate = useSavesArePrivate()
	const { latestSceneStats } = useAtomValue(optimizationRuntimeAtom)
	const settings = useAtomValue(sceneViewerSettingsAtom)
	const meta = useAtomValue(sceneMetaAtom)
	const savedSettings = useAtomValue(lastSavedSettingsAtom)
	const savedMeta = useAtomValue(lastSavedSceneMetaAtom)

	return useMemo(() => {
		if (!savesArePrivate) return []
		// Without a version of their own, visitors get the saved scene.
		const live =
			latestSceneStats?.live ??
			(savedSettings && {
				name: savedMeta?.name,
				description: savedMeta?.description,
				settings: savedSettings
			})
		if (!live) return []
		return describeUnpublishedChanges(live, { ...meta, settings })
	}, [
		savesArePrivate,
		latestSceneStats,
		settings,
		meta,
		savedSettings,
		savedMeta
	])
}

/**
 * What publishing now would change for visitors, by name: the settings that
 * wait, and what the model file differs in. Never empty while
 * `usePublicationState` reads `changed`.
 */
export function useUnpublishedChanges(): SceneChange[] {
	const settings = useUnpublishedSettings()
	const file = usePublishedFileState()
	const savesArePrivate = useSavesArePrivate()
	const { latestSceneStats } = useAtomValue(optimizationRuntimeAtom)
	const optimizations = useAtomValue(documentOptimizationsAtom)

	return useMemo(() => {
		if (file !== 'changed') return settings
		// A live copy says so itself when it is the original upload.
		const before =
			(latestSceneStats?.live ?? latestSceneStats)?.optimizationSettings ??
			originalPreset
		// Lighting and Publish settings can be what the file differs in, baked
		// or encoded into it, and are named already.
		const isExplained = settings.some((change) =>
			['Materials', 'Lighting', 'Publish settings'].includes(change)
		)
		const fileChange: SceneChange[] =
			savesArePrivate && !optimizationsMatch(before, optimizations)
				? ['Optimization']
				: isExplained
					? []
					: ['Model']
		return [...settings, ...fileChange]
	}, [file, settings, savesArePrivate, latestSceneStats, optimizations])
}

/**
 * What the live scene is to the one on screen: `usePublishedFileState`, and
 * `changed` as well while settings wait for a publish.
 */
export function usePublicationState(): PublishedFileState {
	const file = usePublishedFileState()
	const settings = useUnpublishedSettings()
	return settings.length > 0 ? 'changed' : file
}

/**
 * Which of the publish panel's states the scene is in. `unsure` is a live
 * scene published before what its file was made from was recorded, and saved
 * since: its model may have changed, and nothing can tell.
 */
export type PublishPanelState = 'draft' | 'live' | 'changed' | 'unsure'

export function usePublishPanelState({
	status,
	publishedAt
}: Pick<
	ScenePublishStateResponse,
	'status' | 'publishedAt'
>): PublishPanelState {
	const publication = usePublicationState()
	const lastSavedAt = useAtomValue(lastSavedAtAtom)
	if (status !== 'published') return 'draft'
	if (publication !== 'unknown') {
		return publication === 'changed' ? 'changed' : 'live'
	}
	const savedSince =
		!lastSavedAt ||
		!publishedAt ||
		new Date(lastSavedAt) > new Date(publishedAt)
	return savedSince ? 'unsure' : 'live'
}

/**
 * When the version visitors see was last changed. That is the publish, or a
 * later save that went live by itself while saves were not private.
 */
export function useVisitorsVersionDate(
	publishedAt: string | null
): string | null {
	const savesArePrivate = useSavesArePrivate()
	const live = useAtomValue(optimizationRuntimeAtom).latestSceneStats?.live
	const lastSavedAt = useAtomValue(lastSavedAtAtom)
	const savedAt = live ? live.savedAt : lastSavedAt
	// While saves go live, only the model waits, and only a publish moves it.
	if (!savesArePrivate || !savedAt || !publishedAt) return publishedAt
	return new Date(savedAt) > new Date(publishedAt)
		? new Date(savedAt).toISOString()
		: publishedAt
}
