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
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { cn, formatFileSize } from '@shared/utils'
import { CloudOff, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useFetcher } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'

import { formatShortDate } from '../../../constants/limit-format'
import { useOncePerFetcherResponse } from '../../../hooks/use-once-per-fetcher-response'
import { sceneActionForm } from '../../../lib/domain/scene/client/scene-action-form'
import {
	NO_DOWNLOAD_EXTRAS,
	sceneDownloadBytes,
	type DownloadExtras
} from '../../../lib/domain/scene/scene-environment-bytes'
import { SCENE_STATUS_DOT } from '../../dashboard/scene-status'

import type { ScenePublishStateResponse } from '../../../types/api'

/**
 * A scene's publication, and what can be done about it, for both surfaces
 * that show it: the Publisher's Publish sidebar and scene detail's
 * Publish & Embed drawer.
 *
 * Each surface had its own status: scene detail a dot with Live or Not live,
 * the shared control a Published or Draft badge, a "published at" line and a
 * separate download size, so scene detail showed both, one above the other.
 * One line now says it the way `SCENE_STATUS_DOT` does everywhere else.
 *
 * The one real difference between the surfaces is the action, so the host
 * passes it. The Publisher publishes the model it has loaded; scene detail has
 * none loaded and can only send the author there.
 */

type MutationEnvelope = {
	success?: boolean
	error?: string
	data?: {
		sceneId?: string
		status?: 'draft' | 'published'
		revoked?: boolean
	}
}

interface PublishStatusLineProps {
	publishState: ScenePublishStateResponse
	/** What a visitor downloads besides the model: environment map, side files. */
	downloadExtras?: DownloadExtras
	className?: string
}

/** Live or Not live, then when it went out and what a visitor downloads. */
export function PublishStatusLine({
	publishState,
	downloadExtras = NO_DOWNLOAD_EXTRAS,
	className
}: PublishStatusLineProps) {
	const isPublished = publishState.status === 'published'
	const publishedAt = publishState.publishedAt
		? new Date(publishState.publishedAt)
		: null
	const publishedOn =
		isPublished && publishedAt && !Number.isNaN(publishedAt.getTime())
			? publishedAt
			: null
	const downloadBytes = isPublished
		? sceneDownloadBytes(publishState.publishedAssetSizeBytes, downloadExtras)
		: null

	return (
		<p className={cn('flex min-w-0 items-center gap-2 text-sm', className)}>
			<span
				aria-hidden
				className={cn(
					'size-2 shrink-0 rounded-full',
					SCENE_STATUS_DOT[isPublished ? 'published' : 'draft']
				)}
			/>
			<span className="text-foreground shrink-0">
				{isPublished ? 'Live' : 'Not live'}
			</span>
			{(publishedOn || downloadBytes !== null) && (
				<span className="text-muted-foreground truncate">
					{publishedOn && (
						<>
							{'· '}
							{/*
							  The server renders the date in its own time zone, the
							  browser in the visitor's, so the two may differ by a day
							  near midnight.
							*/}
							<time
								dateTime={publishedOn.toISOString()}
								suppressHydrationWarning
							>
								{formatShortDate(publishedOn)}
							</time>
						</>
					)}
					{downloadBytes !== null &&
						`${publishedOn ? ' ' : ''}· ${formatFileSize(downloadBytes)}`}
				</span>
			)}
		</p>
	)
}

/** The Publisher's button before a first publish: what publishing leads to. */
export const FIRST_PUBLISH_LABEL = 'Publish and get embed code'

/**
 * What the first publish's confirmation says. Only what holds for every
 * project: nothing lists a published scene, whatever its domain rule.
 */
export const FIRST_PUBLISH_DESCRIPTION =
	"Next you get its embed code. Vectreal doesn't list it anywhere."

export type PublishingAction =
	| {
			/** The Publisher: publishes the model it has loaded. */
			kind: 'publish'
			onPublish: () =>
				| Promise<ScenePublishStateResponse | void>
				| ScenePublishStateResponse
				| void
			/** A publish is running; progress shows elsewhere, not here. */
			isPending?: boolean
			/** Set while publishing cannot start; says why, under the button. */
			disabledReason?: string
			/** Under the button while it can run: what it does first, or why it failed. */
			note?: string
			/**
			 * The host's save or publish run, shown in the note's place while it
			 * is on screen. The note stays for screen readers.
			 */
			progress?: ReactNode
	  }
	| {
			/** Scene detail: no model loaded, so it sends the author to the Publisher. */
			kind: 'open-publisher'
			to: string
	  }

interface PublishingSectionProps extends PublishStatusLineProps {
	action: PublishingAction
	onStateChange?: (nextState: ScenePublishStateResponse) => void
	/** A host's link on the status line's row, such as one to its settings. */
	statusAction?: ReactNode
}

/**
 * The status line, the primary action, and Revoke as an icon button beside it.
 *
 * Only a first publish asks for confirmation. Republish replaces a file the
 * author already chose to publish, and is the action taken most often here;
 * Revoke, which takes the scene off every page it is on, still asks.
 *
 * A publish holds nothing open: the dialog closes as it starts, and the host
 * shows its progress. While it runs the host passes `isPending`, which turns
 * off Publish and Revoke here, and says why in `disabledReason`.
 */
export function PublishingSection({
	publishState,
	downloadExtras,
	action,
	onStateChange,
	statusAction,
	className
}: PublishingSectionProps) {
	const sceneId = publishState.sceneId
	const revokeFetcher = useFetcher<MutationEnvelope>({
		key: `scene-publish-revoke-${sceneId}`
	})
	const [optimisticState, setOptimisticState] =
		useState<ScenePublishStateResponse | null>(null)
	const [publishDialogOpen, setPublishDialogOpen] = useState(false)
	const [revokeDialogOpen, setRevokeDialogOpen] = useState(false)
	// The scene shown now, for a publish that answers after another opened.
	const sceneIdRef = useRef(sceneId)
	useEffect(() => {
		sceneIdRef.current = sceneId
	}, [sceneId])
	const revokeButtonRef = useRef<HTMLButtonElement>(null)
	/*
	  The Revoke tip opens on focus, so focus handed back to the button when
	  the dialog closes would open it unasked. Set while that hand-back runs.
	*/
	const [revokeTipOpen, setRevokeTipOpen] = useState(false)
	const isReturningFocusRef = useRef(false)
	const actionRowRef = useRef<HTMLDivElement>(null)
	const { submit: submitRevoke, state: revokeFetcherState } = revokeFetcher

	useEffect(() => {
		setOptimisticState(null)
	}, [
		publishState.sceneId,
		publishState.status,
		publishState.publishedAt,
		publishState.publishedAssetId,
		publishState.publishedAssetSizeBytes
	])

	// Once per response, by identity: a second revoke returns the same body as
	// the first, and keying on its content swallowed it.
	useOncePerFetcherResponse(revokeFetcher, (response) => {
		if (response.success === false) {
			toast.error(response.error || 'Failed to revoke publication')
			return
		}

		const nextState: ScenePublishStateResponse = {
			sceneId,
			status: 'draft',
			publishedAt: null,
			publishedAssetId: null,
			publishedAssetSizeBytes: null
		}

		setOptimisticState(nextState)
		onStateChange?.(nextState)
		setRevokeDialogOpen(false)
		toast.success('Scene publication revoked')
	})

	const effectivePublishState = optimisticState ?? publishState
	const isPublished = effectivePublishState.status === 'published'
	const isPublishBusy = action.kind === 'publish' && Boolean(action.isPending)
	const isRevoking = revokeFetcherState !== 'idle'
	const isMutationBusy = isRevoking || isPublishBusy
	const disabledReason =
		action.kind === 'publish' ? action.disabledReason : undefined
	const note =
		disabledReason ?? (action.kind === 'publish' ? action.note : undefined)
	const progress = action.kind === 'publish' ? action.progress : undefined
	const canPublish = !disabledReason && !isMutationBusy
	const onPublish = action.kind === 'publish' ? action.onPublish : undefined

	const runPublish = useCallback(async () => {
		if (!canPublish || !onPublish) {
			return
		}

		const result = await onPublish()
		if (result && result.sceneId === sceneIdRef.current) {
			setOptimisticState(result)
			onStateChange?.(result)
		}
	}, [canPublish, onPublish, onStateChange])

	const csrfToken = useAuthenticityToken()
	const handleConfirmRevoke = useCallback(() => {
		if (isMutationBusy || !sceneId) {
			return
		}

		const formData = sceneActionForm('revoke-scene-publish', csrfToken)
		formData.append('sceneId', sceneId)
		submitRevoke(formData, {
			method: 'post',
			action: `/api/scenes/${sceneId}`
		})
	}, [csrfToken, isMutationBusy, sceneId, submitRevoke])

	return (
		<div className={cn('space-y-3', className)}>
			{statusAction ? (
				<div className="flex min-w-0 items-center justify-between gap-2">
					<PublishStatusLine
						publishState={effectivePublishState}
						downloadExtras={downloadExtras}
					/>
					{statusAction}
				</div>
			) : (
				<PublishStatusLine
					publishState={effectivePublishState}
					downloadExtras={downloadExtras}
				/>
			)}

			<div className="space-y-2">
				<div ref={actionRowRef} className="flex items-center gap-2">
					{action.kind === 'open-publisher' ? (
						<Button asChild className="flex-1">
							<Link viewTransition to={action.to}>
								{isPublished
									? 'Open in Publisher to republish'
									: 'Open in Publisher to publish'}
							</Link>
						</Button>
					) : (
						<Button
							type="button"
							onClick={() =>
								isPublished ? void runPublish() : setPublishDialogOpen(true)
							}
							disabled={isMutationBusy || Boolean(disabledReason)}
							className="flex-1"
						>
							{isPublished ? 'Republish' : FIRST_PUBLISH_LABEL}
						</Button>
					)}

					{isPublished && (
						<Tooltip
							open={revokeTipOpen}
							onOpenChange={(open) => {
								if (open && isReturningFocusRef.current) return
								setRevokeTipOpen(open)
							}}
						>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="outline"
									size="icon"
									ref={revokeButtonRef}
									aria-label="Revoke publication"
									disabled={isMutationBusy}
									onClick={() => setRevokeDialogOpen(true)}
								>
									<CloudOff />
								</Button>
							</TooltipTrigger>
							<TooltipContent>Revoke publication</TooltipContent>
						</Tooltip>
					)}
				</div>

				{progress ? (
					<>
						{progress}
						{note && <p className="sr-only">{note}</p>}
					</>
				) : (
					note && <p className="text-muted-foreground text-xs">{note}</p>
				)}
			</div>

			{action.kind === 'publish' && (
				<AlertDialog
					open={publishDialogOpen}
					onOpenChange={setPublishDialogOpen}
				>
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
								onClick={() => void runPublish()}
								disabled={!canPublish}
							>
								Publish
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}

			<AlertDialog open={revokeDialogOpen} onOpenChange={setRevokeDialogOpen}>
				<AlertDialogContent
					onCloseAutoFocus={(event) => {
						/*
						  Back to the Revoke button it was opened from. Once revoked,
						  that button is gone with the publication, so the action
						  beside it takes focus instead.
						*/
						const revoke = revokeButtonRef.current
						const target =
							revoke && !revoke.disabled
								? revoke
								: actionRowRef.current?.querySelector<HTMLElement>(
										'a, button:not([disabled])'
									)
						if (!target) return
						event.preventDefault()
						isReturningFocusRef.current = true
						target.focus()
						isReturningFocusRef.current = false
					}}
				>
					<AlertDialogHeader>
						<AlertDialogTitle>Revoke publication?</AlertDialogTitle>
						<AlertDialogDescription>
							This deletes the published GLB and sets this scene back to draft.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							onClick={(event) => {
								// Open until the server answers: a failure keeps it, to retry.
								event.preventDefault()
								handleConfirmRevoke()
							}}
							disabled={isMutationBusy || !sceneId}
						>
							{isRevoking ? (
								<>
									<Loader2 className="animate-spin" />
									Revoking...
								</>
							) : (
								'Revoke publication'
							)}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	)
}
