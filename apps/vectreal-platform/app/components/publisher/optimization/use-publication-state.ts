import { useAtomValue } from 'jotai/react'
import { useMemo } from 'react'

import { originalPreset } from '../../../constants/optimizations'
import { optimizationsMatch } from '../../../lib/domain/scene/client/optimization-inference'
import {
	publicationState,
	visitorsVersionDate,
	type PublicationState
} from '../../../lib/domain/scene/publication-status'
import { shouldCompressTexturesForGpu } from '../../../lib/domain/scene/scene-presentation'
import {
	describeUnpublishedChanges,
	SCENE_CHANGES,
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
import {
	presentationAtom,
	sceneViewerSettingsAtom
} from '../../../lib/stores/scene-settings-store'
import {
	usePublishedFileState,
	type PublishedFileState
} from './use-publish-size-projection'

import type { ScenePublishStateResponse } from '../../../types/api'
import type { ScenePresentationSettings } from '@vctrl/core'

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

/** When a setting reaches embeds, to end a sentence with. */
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
	const savedSettings = useAtomValue(lastSavedSettingsAtom)
	const presentation = useAtomValue(presentationAtom)

	return useMemo(() => {
		if (file !== 'changed') return settings
		const changes = new Set<SceneChange>(settings)
		if (savesArePrivate) {
			// A live copy says so itself when it is the original upload.
			const before =
				(latestSceneStats?.live ?? latestSceneStats)?.optimizationSettings ??
				originalPreset
			const live = (latestSceneStats?.live?.settings ?? savedSettings)
				?.presentation
			const isEncoded = (
				of: ScenePresentationSettings | undefined,
				optimization: typeof before
			) =>
				shouldCompressTexturesForGpu(of, {
					isOriginalPreset: optimizationsMatch(optimization, originalPreset)
				})
			// Of the settings, only this one changes the file and nothing else, so
			// the comparison of settings does not name it. Unset, it follows the
			// preset, which names a change of both.
			if (
				live?.compressTexturesForGpu !== presentation?.compressTexturesForGpu &&
				isEncoded(live, before) !== isEncoded(presentation, optimizations)
			) {
				changes.add('Publish settings')
			}
			if (!optimizationsMatch(before, optimizations)) {
				changes.add('Optimization')
			}
		}
		// These can be what the file differs in, baked or encoded into it.
		const isExplained = (
			['Materials', 'Lighting', 'Publish settings', 'Optimization'] as const
		).some((change) => changes.has(change))
		if (!isExplained) changes.add('Model')
		return SCENE_CHANGES.filter((change) => changes.has(change))
	}, [
		file,
		settings,
		savesArePrivate,
		latestSceneStats,
		optimizations,
		savedSettings,
		presentation
	])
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

/** `publicationState` for the scene on screen. */
export function usePublishPanelState({
	status,
	publishedAt
}: Pick<
	ScenePublishStateResponse,
	'status' | 'publishedAt'
>): PublicationState {
	const publication = usePublicationState()
	return publicationState({
		isPublished: status === 'published',
		hasChanges: publication === 'changed',
		isModelKnown: publication !== 'unknown',
		publishedAt,
		lastSavedAt: useAtomValue(lastSavedAtAtom)
	})
}

/** `visitorsVersionDate` for the open scene. */
export function useVisitorsVersionDate(
	publishedAt: string | null
): string | null {
	const live = useAtomValue(optimizationRuntimeAtom).latestSceneStats?.live
	const lastSavedAt = useAtomValue(lastSavedAtAtom)
	return visitorsVersionDate({
		publishedAt,
		liveSavedAt: live ? live.savedAt : lastSavedAt,
		savesArePrivate: useSavesArePrivate()
	})
}
