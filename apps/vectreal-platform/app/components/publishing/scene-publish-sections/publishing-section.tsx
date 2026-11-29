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
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { cn, formatFileSize } from '@shared/utils'
import { Loader2, MoreHorizontal } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useFetcher } from 'react-router'
import { toast } from 'sonner'

import { formatShortDate } from '../../../constants/limit-format'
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

export type PublishingAction =
	| {
			/** The Publisher: publishes the model it has loaded. */
			kind: 'publish'
			onPublish: () =>
				| Promise<ScenePublishStateResponse | void>
				| ScenePublishStateResponse
				| void
			isPending?: boolean
			/** Set while publishing cannot start; says why, under the button. */
			disabledReason?: string
			/** Under the button while it can run: what it does first, or why it failed. */
			note?: string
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
 * The status line, the primary action, and Revoke behind a "..." menu.
 *
 * Only a first publish asks for confirmation. Republish replaces a file the
 * author already chose to publish, and is the action taken most often here;
 * Revoke, which takes the scene off every page it is on, still asks.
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
	const [isRunningPublishAction, setIsRunningPublishAction] = useState(false)
	const handledRevokeResponseRef = useRef<string | null>(null)
	const moreActionsRef = useRef<HTMLButtonElement>(null)
	const actionRowRef = useRef<HTMLDivElement>(null)
	const {
		submit: submitRevoke,
		state: revokeFetcherState,
		data: revokeFetcherData
	} = revokeFetcher

	useEffect(() => {
		setOptimisticState(null)
	}, [
		publishState.sceneId,
		publishState.status,
		publishState.publishedAt,
		publishState.publishedAssetId,
		publishState.publishedAssetSizeBytes
	])

	useEffect(() => {
		if (revokeFetcherState !== 'idle' || !revokeFetcherData) {
			return
		}

		const signature = JSON.stringify(revokeFetcherData)
		if (handledRevokeResponseRef.current === signature) {
			return
		}
		handledRevokeResponseRef.current = signature

		if (revokeFetcherData.success === false) {
			toast.error(revokeFetcherData.error || 'Failed to revoke publication')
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
	}, [revokeFetcherState, revokeFetcherData, sceneId, onStateChange])

	const effectivePublishState = optimisticState ?? publishState
	const isPublished = effectivePublishState.status === 'published'
	const isPublishBusy =
		isRunningPublishAction || (action.kind === 'publish' && action.isPending)
	const isRevoking = revokeFetcherState !== 'idle'
	const isMutationBusy = isRevoking || isPublishBusy
	const disabledReason =
		action.kind === 'publish' ? action.disabledReason : undefined
	const note =
		disabledReason ?? (action.kind === 'publish' ? action.note : undefined)
	const canPublish = !disabledReason && !isMutationBusy
	const onPublish = action.kind === 'publish' ? action.onPublish : undefined

	const runPublish = useCallback(async () => {
		if (!canPublish || !onPublish) {
			return
		}

		setIsRunningPublishAction(true)
		try {
			const result = await onPublish()
			if (result) {
				setOptimisticState(result)
				onStateChange?.(result)
			}
			setPublishDialogOpen(false)
		} finally {
			setIsRunningPublishAction(false)
		}
	}, [canPublish, onPublish, onStateChange])

	const handleConfirmRevoke = useCallback(() => {
		if (isMutationBusy || !sceneId) {
			return
		}

		const formData = new FormData()
		formData.append('action', 'revoke-scene-publish')
		formData.append('sceneId', sceneId)
		submitRevoke(formData, {
			method: 'post',
			action: `/api/scenes/${sceneId}`
		})
	}, [isMutationBusy, sceneId, submitRevoke])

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
							{isPublishBusy && <Loader2 className="animate-spin" />}
							{isPublished ? 'Republish' : 'Publish'}
						</Button>
					)}

					{isPublished && (
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									type="button"
									variant="outline"
									size="icon"
									ref={moreActionsRef}
									aria-label="More publishing actions"
									disabled={isMutationBusy}
								>
									<MoreHorizontal />
								</Button>
							</DropdownMenuTrigger>
							{/*
							  The dialog opens from the menu, whose item unmounts as it
							  closes, so focus would fall to the page. It goes back to
							  the "..." button instead, once the dialog closes.
							*/}
							<DropdownMenuContent
								align="end"
								onCloseAutoFocus={(event) => event.preventDefault()}
							>
								<DropdownMenuItem
									variant="destructive"
									onSelect={() => setRevokeDialogOpen(true)}
								>
									Revoke publication
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					)}
				</div>

				{note && <p className="text-muted-foreground text-xs">{note}</p>}
			</div>

			{action.kind === 'publish' && (
				<AlertDialog
					open={publishDialogOpen}
					onOpenChange={setPublishDialogOpen}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Publish scene?</AlertDialogTitle>
							<AlertDialogDescription>
								This creates the published GLB for this scene, the file its
								embeds and preview links load.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>Cancel</AlertDialogCancel>
							<AlertDialogAction
								onClick={(event) => {
									// Open until the publish finishes, so it shows the work.
									event.preventDefault()
									void runPublish()
								}}
								disabled={!canPublish}
							>
								{isPublishBusy ? (
									<>
										<Loader2 className="animate-spin" />
										Publishing...
									</>
								) : (
									'Confirm publish'
								)}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}

			<AlertDialog open={revokeDialogOpen} onOpenChange={setRevokeDialogOpen}>
				<AlertDialogContent
					onCloseAutoFocus={(event) => {
						/*
						  Back to the "..." button it was opened from. Once revoked,
						  that button is gone with the publication, so the action
						  beside it takes focus instead.
						*/
						const more = moreActionsRef.current
						const target =
							more && !more.disabled
								? more
								: actionRowRef.current?.querySelector<HTMLElement>(
										'a, button:not([disabled])'
									)
						if (!target) return
						event.preventDefault()
						target.focus()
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
