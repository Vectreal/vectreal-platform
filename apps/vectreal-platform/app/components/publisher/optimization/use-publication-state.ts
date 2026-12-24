import { useAtomValue } from 'jotai/react'
import { useMemo } from 'react'

import {
	describeUnpublishedChanges,
	type SceneChange
} from '../../../lib/domain/scene/unpublished-changes'
import {
	currentSceneIdAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
	sceneMetaAtom
} from '../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { sceneViewerSettingsAtom } from '../../../lib/stores/scene-settings-store'
import {
	usePublishedFileState,
	type PublishedFileState
} from './use-publish-size-projection'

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
 * What the live scene is to the one on screen: `usePublishedFileState`, and
 * `changed` as well while settings wait for a publish.
 */
export function usePublicationState(): PublishedFileState {
	const file = usePublishedFileState()
	const settings = useUnpublishedSettings()
	return settings.length > 0 ? 'changed' : file
}
