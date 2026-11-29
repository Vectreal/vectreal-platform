import { Toggle } from '@shared/components/ui/toggle'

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
	return (
		<Toggle
			checked={checked}
			onCheckedChange={onCheckedChange}
			disabled={Boolean(unavailableReason)}
			label="Show thumbnail while loading"
			description={[
				"Embeds show this scene's saved thumbnail behind the loader until the 3D scene is ready.",
				unavailableReason
			]
				.filter(Boolean)
				.join(' ')}
		/>
	)
}
