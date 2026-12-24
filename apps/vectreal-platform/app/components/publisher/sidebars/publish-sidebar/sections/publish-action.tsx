import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback, type FC, type ReactNode } from 'react'

import { hasUnsavedChangesAtom } from '../../../../../lib/stores/publisher-config-store'
import { runningOperationAtom } from '../../../../../lib/stores/save-progress-store'
import {
	isModelUpdatingAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import { PublishingSection } from '../../../../publishing/scene-publish-sections/publishing-section'
import {
	usePublicationState,
	useSavesArePrivate,
	useUnpublishedSettings
} from '../../../optimization/use-publication-state'
import { useDownloadExtras } from '../../../optimization/use-publish-size-projection'

import type { ScenePublishStateResponse } from '../../../../../types/api'
import type { PublishSceneController } from './use-publish-scene'

/** The footer's line while publishing would change nothing. */
export const UP_TO_DATE_NOTE =
	'Up to date. Setting changes go live when you save.'
export const UP_TO_DATE_PRIVATE_NOTE =
	'Up to date. Changes go live when you publish.'

/** Under the disabled Publish button while a publish runs. */
export const PUBLISHING_REASON =
	'Publishing. You can keep editing; publish again or revoke once it finishes.'

interface PublishActionProps {
	publishState: ScenePublishStateResponse
	/** The publisher's one publish run; see `usePublishScene`. */
	publish: PublishSceneController
	/** Passed to the status line's row: the island's way into the Publish view. */
	statusAction?: ReactNode
	/** The save or publish run, in the note's place while it shows. */
	progress?: ReactNode
}

/**
 * The shared Publishing section for the scene on screen: what pressing
 * Publish does, and why it cannot while it cannot. The publish itself runs
 * in `usePublishScene`, and its progress shows in the save panel.
 *
 * Out of the Publish view so the sidebar can pin it in its footer, in view
 * on every one of its views: the Publish button had sat at the bottom of a
 * column that every new setting pushed further down.
 */
export const PublishAction: FC<PublishActionProps> = ({
	publishState,
	publish,
	statusAction,
	progress
}) => {
	const { optimizer } = useModelContext(true)
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	const setOptimizationRuntime = useSetAtom(optimizationRuntimeAtom)
	// What visitors of the live scene download, not what is being edited.
	const downloadExtras = useDownloadExtras('live')
	const canPublish = Boolean(optimizer?.isReady)
	// A save already running finishes before a publish starts.
	const isSaveRunning = useAtomValue(runningOperationAtom) === 'save'
	const isModelUpdating = useAtomValue(isModelUpdatingAtom)
	const { isPublishing, error: publishError } = publish

	/*
	  Nothing publishing would change: visitors have what the saved scene, and
	  anything unsaved here, would give them. A publish from before the file
	  was fingerprinted reads unknown, never current.

	  Republish stays on regardless. The fingerprint records what a publish
	  asked for, not what it shipped, so a bake that failed or textures left
	  uncompressed still read current, and only republishing retries them.
	*/
	const publicationState = usePublicationState()
	const savesArePrivate = useSavesArePrivate()
	const unpublishedSettings = useUnpublishedSettings()
	const isPublished = publishState.status === 'published'
	const isUpToDate = isPublished && publicationState === 'current'

	// One line under the button: why the last try failed, that it would ship
	// the same file, or what pressing it does first. While a publish runs,
	// the reason it is off says so instead, and the progress panel shows it.
	const note = publishError
		? publishError
		: isUpToDate
			? savesArePrivate
				? UP_TO_DATE_PRIVATE_NOTE
				: UP_TO_DATE_NOTE
			: hasUnsavedChanges
				? 'Saves your latest changes first.'
				: isPublished && unpublishedSettings.length > 0
					? `Not live yet: ${unpublishedSettings.join(', ')}.`
					: undefined

	// Revoking deletes the published GLB, so the size it gave the scene goes
	// with it, here as on the server, and so does what visitors saw; what the scene stores describes it again.
	const handlePublishStateChange = useCallback(
		(next: ScenePublishStateResponse) => {
			if (next.status !== 'draft') return
			setOptimizationRuntime((prev) => ({
				...prev,
				latestSceneStats: prev.latestSceneStats
					? {
							...prev.latestSceneStats,
							currentSceneBytes: null,
							publishedIsCurrent: null,
							live: null
						}
					: null,
				...(prev.publishedEncoding
					? { optimizedSceneBytes: null, publishedEncoding: null }
					: {})
			}))
		},
		[setOptimizationRuntime]
	)

	return (
		<PublishingSection
			publishState={publishState}
			downloadExtras={downloadExtras}
			action={{
				kind: 'publish',
				onPublish: publish.publish,
				isPending: isPublishing,
				disabledReason: isPublishing
					? PUBLISHING_REASON
					: !canPublish
						? 'Model is not ready yet. Load and optimize your scene first.'
						: isSaveRunning
							? 'Saving. Publish once the save finishes.'
							: isModelUpdating
								? 'The model is updating. Publish once it is done.'
								: undefined,
				note,
				progress
			}}
			onStateChange={handlePublishStateChange}
			statusAction={statusAction}
		/>
	)
}
