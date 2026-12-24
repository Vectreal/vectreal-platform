import { Button } from '@shared/components/ui/button'
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { cn, formatFileSize } from '@shared/utils'
import { CloudOff } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'

import { formatShortDate } from '../../../constants/limit-format'
import {
	NO_DOWNLOAD_EXTRAS,
	sceneDownloadBytes,
	type DownloadExtras
} from '../../../lib/domain/scene/scene-environment-bytes'
import { SCENE_STATUS_DOT } from '../../dashboard/scene-status'
import { useShownPublishState } from '../use-shown-publish-state'
import { useUnpublish, type Unpublish } from '../use-unpublish'

import type { ScenePublishStateResponse } from '../../../types/api'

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

function UnpublishIconButton({ unpublish }: { unpublish: Unpublish }) {
	// The tip opens on focus, so focus handed back to the button when the
	// dialog closes would open it unasked.
	const [isTipOpen, setIsTipOpen] = useState(false)
	return (
		<Tooltip
			open={isTipOpen}
			onOpenChange={(open) => {
				if (open && unpublish.isReturningFocus()) return
				setIsTipOpen(open)
			}}
		>
			<TooltipTrigger asChild>
				<Button
					type="button"
					variant="outline"
					size="icon"
					aria-label="Unpublish"
					disabled={unpublish.isDisabled}
					onClick={unpublish.ask}
				>
					<CloudOff />
				</Button>
			</TooltipTrigger>
			<TooltipContent>Unpublish</TooltipContent>
		</Tooltip>
	)
}

interface PublishingSectionProps extends PublishStatusLineProps {
	/** The scene in the Publisher, which has the model a publish needs. */
	publisherPath: string
}

/**
 * A scene's publication on scene detail: its status, the way to publish it,
 * and Unpublish beside that. No model is loaded here, so publishing sends the
 * author to the Publisher, whose own panel is `PublishStatus`.
 */
export function PublishingSection({
	publishState,
	downloadExtras,
	publisherPath,
	className
}: PublishingSectionProps) {
	const [shownState, setShownState] = useShownPublishState(publishState)
	const isPublished = shownState.status === 'published'
	const linkRef = useRef<HTMLAnchorElement>(null)
	const unpublish = useUnpublish({
		sceneId: shownState.sceneId,
		onUnpublished: setShownState,
		nextFocus: () => linkRef.current
	})

	return (
		<div className={cn('space-y-3', className)}>
			<PublishStatusLine
				publishState={shownState}
				downloadExtras={downloadExtras}
			/>
			<div className="flex items-center gap-2">
				<Button asChild className="flex-1">
					<Link viewTransition to={publisherPath} ref={linkRef}>
						{isPublished
							? 'Open in Publisher to publish changes'
							: 'Open in Publisher to publish'}
					</Link>
				</Button>
				{isPublished && <UnpublishIconButton unpublish={unpublish} />}
			</div>
			{unpublish.dialog}
		</div>
	)
}
