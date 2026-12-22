import PauseIcon from './assets/pause-icon'
import PlayIcon from './assets/play-icon'
import RestartIcon from './assets/restart-icon'
import { CHROME_BUTTON } from './chrome-classes'
import { cn, withHostClasses } from './class-names'
import { useViewerMessages } from './viewer-messages'

export interface AnimationControlsProps {
	playing: boolean
	/** True once the program has run to its end without looping. */
	complete: boolean
	onToggle: () => void
	onRestart: () => void
	className?: string
}

const controlClasses = {
	// Enters a step after the variant picker (`.vctrl-viewer-enter` in styles.css).
	root: 'vctrl-viewer-animation-controls vctrl-viewer-enter vv:[--vctrl-enter-delay:240ms] shell-panel vv:flex vv:items-center vv:gap-0.5 vv:p-1',
	button: cn(
		CHROME_BUTTON,
		'vv:flex vv:h-7 vv:w-7 vv:items-center vv:justify-center vv:rounded-full vv:p-0 vv:leading-none'
	),
	icon: 'vv:h-3.5 vv:w-3.5'
} as const

/**
 * Playback controls for the end viewer.
 *
 * Rendered only when the scene author opts in, and deliberately limited to two
 * actions. There is no scrubber: with several clips of differing duration and
 * rate, and a sequence whose total length depends on repeat counts, a single
 * global position has no well-defined mapping onto clip times. The authoring
 * panel gets a scrubber instead, where exactly one clip is in scope at a time.
 *
 * Restart is always present because in simultaneous mode there is no other way
 * back to the beginning once a program has run out.
 *
 * The bar alone, placed by whoever draws it: the viewer puts it bottom-right,
 * clear of its info popover, and the Publisher at the foot of its stage.
 */
const AnimationControls = ({
	playing,
	complete,
	onToggle,
	onRestart,
	className
}: AnimationControlsProps) => {
	const messages = useViewerMessages()
	return (
		<div
			className={withHostClasses(controlClasses.root, className)}
			role="group"
			aria-label={messages.animationPlayback}
		>
			<button
				type="button"
				className={controlClasses.button}
				onClick={onToggle}
				aria-label={playing ? messages.pauseAnimation : messages.playAnimation}
			>
				{playing ? (
					<PauseIcon className={controlClasses.icon} />
				) : (
					<PlayIcon className={controlClasses.icon} />
				)}
			</button>
			<button
				type="button"
				className={controlClasses.button}
				onClick={onRestart}
				aria-label={messages.restartAnimation}
				data-complete={complete || undefined}
			>
				<RestartIcon className={controlClasses.icon} />
			</button>
		</div>
	)
}

export default AnimationControls
