import { Toggle } from '@shared/components/ui/toggle'
import { useId } from 'react'

import { InfoTooltip } from '../info-tooltip'

interface LoadingThumbnailToggleProps {
	checked: boolean
	onCheckedChange: (checked: boolean) => void
	/**
	 * Why the switch cannot be changed here, shown after what it does.
	 * Present means disabled: a disabled switch with no reason tells nobody
	 * anything.
	 */
	unavailableReason?: string
}

/** What the switch does, in its tooltip. */
export const THUMBNAIL_INFO =
	'The saved thumbnail shows behind the loader until the scene is ready.'

/**
 * Why the switch is fixed on a scene that loads on click: the thumbnail is
 * that scene's poster, so it is served whatever the switch says.
 */
export const TAP_THUMBNAIL_REASON =
	'A scene that loads on click always shows it, as its poster.'

/**
 * The author's choice of `presentation.showLoadingThumbnail`, in the
 * Publisher's Viewer section, whose caption says when it applies.
 */
export function LoadingThumbnailToggle({
	checked,
	onCheckedChange,
	unavailableReason
}: LoadingThumbnailToggleProps) {
	// The reason a dimmed switch is fixed goes on the switch itself: the
	// tooltip names it only while open, and a screen reader landing on the
	// switch would hear "dimmed" and nothing else. `hidden`, so it is read as
	// the switch's description and not again as loose text after it.
	const reasonId = useId()
	return (
		<>
			<Toggle
				checked={checked}
				onCheckedChange={onCheckedChange}
				disabled={Boolean(unavailableReason)}
				aria-describedby={unavailableReason ? reasonId : undefined}
				label="Show thumbnail while loading"
				info={
					<InfoTooltip
						label="About Show thumbnail while loading"
						content={[THUMBNAIL_INFO, unavailableReason]
							.filter(Boolean)
							.join(' ')}
						className="size-3.5"
					/>
				}
			/>
			{unavailableReason && (
				<span id={reasonId} hidden>
					{unavailableReason}
				</span>
			)}
		</>
	)
}
