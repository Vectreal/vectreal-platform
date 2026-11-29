import { Toggle } from '@shared/components/ui/toggle'

interface LoadingThumbnailToggleProps {
	checked: boolean
	onCheckedChange: (checked: boolean) => void
	/**
	 * When the change reaches visitors: with the next save, or at once. Left
	 * out where the surrounding section already says it.
	 */
	appliesOn?: 'save' | 'change'
	/**
	 * Why the switch cannot be changed here, shown in place of when it applies.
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

const APPLIES = {
	save: 'Applies as soon as you save.',
	change: 'Applies right away.'
} as const

/**
 * The author's choice of `presentation.showLoadingThumbnail`, the same control
 * in the publisher and on the dashboard.
 */
export function LoadingThumbnailToggle({
	checked,
	onCheckedChange,
	appliesOn,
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
				unavailableReason ?? (appliesOn && APPLIES[appliesOn])
			]
				.filter(Boolean)
				.join(' ')}
		/>
	)
}
