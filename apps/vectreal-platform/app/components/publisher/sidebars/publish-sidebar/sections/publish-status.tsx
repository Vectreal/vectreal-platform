import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle
} from '@shared/components/ui/alert-dialog'
import { Button } from '@shared/components/ui/button'
import { cn } from '@shared/utils'
import { useAtomValue } from 'jotai/react'
import { RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { formatShortDateTime } from '../../../../../constants/limit-format'
import { hasUnsavedChangesAtom } from '../../../../../lib/stores/publisher-config-store'
import { SCENE_STATUS_DOT } from '../../../../dashboard/scene-status'
import { LiveEmbedSection } from '../../../../embed/live-embed-section'
import { InlineNotice } from '../../../../layout-components'
import {
	usePublishPanelState,
	useSavesArePrivate,
	useUnpublishedChanges,
	type PublishPanelState
} from '../../../optimization/use-publication-state'

import type { ScenePublishStateResponse } from '../../../../../types/api'
import type { EmbedApiKeysApi } from '../../../../embed/use-embed-api-keys'
import type { PublishSceneController } from './use-publish-scene'
import type { FC, ReactNode } from 'react'

const STATE_LABELS: Record<PublishPanelState, string> = {
	draft: 'Draft',
	live: 'Live',
	changed: 'Unpublished changes',
	unsure: 'Live'
}

/**
 * What the first publish's confirmation says. Only what holds for every
 * project: nothing lists a published scene, whatever its domain rule.
 */
export const FIRST_PUBLISH_DESCRIPTION =
	"Next you get its embed code. Vectreal doesn't list it anywhere."

interface PublishStatusProps {
	publishState: ScenePublishStateResponse
	/** The publisher's one publish run; see `usePublishScene`. */
	publish: PublishSceneController
	/** The reader's role allows it; the server decides again on each publish. */
	canPublish: boolean
	/** Why publishing cannot start right now, under the button. */
	disabledReason?: string
	/** The save or publish run while it shows, under the button. */
	progress?: ReactNode
	/** What the live scene's embed code needs; none before it is live. */
	embed: { sceneId: string; projectId: string; keysApi: EmbedApiKeysApi } | null
	/** One of the panel's settings is open: only what publishing needs stays. */
	isCompact: boolean
	onPublished: (state: ScenePublishStateResponse) => void
}

/** What visitors get, in one line under the state. */
function useVisitorLine(
	state: PublishPanelState,
	publishedAt: string | null
): ReactNode {
	const savesArePrivate = useSavesArePrivate()
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	switch (state) {
		case 'draft':
			return 'Not on the web yet.'
		case 'live':
			return !savesArePrivate && hasUnsavedChanges
				? 'Your changes go live when you save.'
				: 'Visitors see this version.'
		case 'unsure':
			return "Saved again since. We can't tell if the model changed."
		case 'changed':
			return (
				<>
					{/* While saves go live, only the model waits for a publish. */}
					Visitors still see the {savesArePrivate
						? 'version'
						: 'model'} from <PublishedAt value={publishedAt} />.
				</>
			)
	}
}

const PublishedAt: FC<{ value: string | null }> = ({ value }) =>
	value ? (
		<time dateTime={value}>{formatShortDateTime(value)}</time>
	) : (
		'the last publish'
	)

/**
 * The top of the publish panel: one status, what it means for visitors, and
 * one main action. A live scene's action is taking its embed code away; while
 * something waits, publishing leads and the code steps back.
 */
export const PublishStatus: FC<PublishStatusProps> = ({
	publishState,
	publish,
	canPublish,
	disabledReason,
	progress,
	embed,
	isCompact,
	onPublished
}) => {
	const state = usePublishPanelState(publishState)
	const changes = useUnpublishedChanges()
	const visitorLine = useVisitorLine(state, publishState.publishedAt)
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	const [isAsking, setIsAsking] = useState(false)
	const { isPublishing } = publish
	const error = isPublishing ? null : publish.error
	const rootRef = useRef<HTMLDivElement>(null)

	// The scene shown now, for a publish that answers after another opened.
	const sceneIdRef = useRef(publishState.sceneId)
	useEffect(() => {
		sceneIdRef.current = publishState.sceneId
	}, [publishState.sceneId])

	// The button that published was off meanwhile, and is gone once the scene
	// is live, so focus goes on to the action that took its place.
	const [endedRuns, setEndedRuns] = useState(0)
	useEffect(() => {
		const active = document.activeElement
		if (endedRuns === 0 || (active && active !== document.body)) return
		const root = rootRef.current
		;(
			root?.querySelector<HTMLElement>('button:not([disabled])') ?? root
		)?.focus()
	}, [endedRuns])

	const run = async () => {
		const result = await publish.publish()
		if (result && result.sceneId === sceneIdRef.current) onPublished(result)
		setEndedRuns((count) => count + 1)
	}

	const isLive = state !== 'draft'
	// Trying again is the way out of a failure even when nothing waits, as
	// after a publish that was only meant to build the file again.
	const offersPublish = state !== 'live' || Boolean(error)
	const isOff = isPublishing || Boolean(disabledReason)
	const note =
		disabledReason ??
		(hasUnsavedChanges ? 'Saves your latest changes first.' : undefined)

	return (
		<div ref={rootRef} tabIndex={-1} className="space-y-3 outline-none">
			<div className="space-y-1">
				<div className="flex min-w-0 items-center justify-between gap-2">
					<p
						role="status"
						className="flex min-w-0 items-center gap-2 text-base font-medium"
					>
						<span
							aria-hidden
							className={cn(
								'size-2 shrink-0 rounded-full',
								SCENE_STATUS_DOT[isLive ? 'published' : 'draft']
							)}
						/>
						<span className="truncate">{STATE_LABELS[state]}</span>
					</p>
					{(state === 'live' || state === 'unsure') &&
						publishState.publishedAt && (
							<span className="text-muted-foreground shrink-0 text-xs">
								<PublishedAt value={publishState.publishedAt} />
							</span>
						)}
				</div>
				{state === 'changed' && <p className="text-sm">{changes.join(', ')}</p>}
				<p className="text-muted-foreground text-xs">{visitorLine}</p>
			</div>

			{!canPublish && offersPublish && (
				<InlineNotice tone="neutral">
					Your role can't publish this scene. Ask an owner or admin.
				</InlineNotice>
			)}
			{error && (
				<InlineNotice tone="error" role="alert">
					{error}
				</InlineNotice>
			)}

			{canPublish && offersPublish && (
				<div className="space-y-2">
					<Button
						type="button"
						className="w-full"
						disabled={isOff}
						onClick={() => (isLive ? void run() : setIsAsking(true))}
					>
						{error ? (
							<>
								<RotateCw />
								Try again
							</>
						) : isLive ? (
							'Publish changes'
						) : (
							'Publish'
						)}
					</Button>
					{progress
						? note && <p className="sr-only">{note}</p>
						: note && <p className="text-muted-foreground text-xs">{note}</p>}
				</div>
			)}
			{progress}

			{embed && isLive && !isCompact && (
				<LiveEmbedSection
					{...embed}
					variant={canPublish && offersPublish ? 'outline' : 'default'}
				/>
			)}

			<AlertDialog open={isAsking} onOpenChange={setIsAsking}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Publish this scene?</AlertDialogTitle>
						<AlertDialogDescription>
							{FIRST_PUBLISH_DESCRIPTION}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							// Closes as the publish starts; the editor stays usable.
							onClick={() => void run()}
							disabled={isOff}
						>
							Publish
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	)
}
