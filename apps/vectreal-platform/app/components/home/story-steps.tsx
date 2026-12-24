import { cn } from '@shared/utils'
import { ArrowDown } from 'lucide-react'
import { useState } from 'react'

/** Both a step and the arrow: a full touch target around small type. */
const TARGET =
	'inline-flex h-11 min-w-11 items-center justify-center px-2.5 transition-colors duration-(--duration-fast)'

/**
 * A scroll story's steps by name, under the caption being read: which one is
 * on show, a press to go to any of them, and an arrow to the next one that
 * leads on down the page after the last. It says the page goes on, and lets a
 * reader go on without scrolling.
 *
 * It moves the page's scroll and holds no step of its own, so it always names
 * the step on show, however the reader got there.
 */
export function StorySteps({
	names,
	station,
	onGoTo
}: {
	/** One name per step, in order. */
	names: readonly string[]
	/** The step on show. */
	station: number
	/** Goes to a step; the one after the last is the page below the story. */
	onGoTo: (station: number) => void
}) {
	const [pressed, setPressed] = useState(false)
	const goTo = (next: number) => {
		setPressed(true)
		onGoTo(next)
	}
	const next = names[station + 1]

	return (
		// Out by a target's own padding, so the first name starts where the caption does.
		<div className="text-body-sm -ml-2.5 flex items-center">
			{names.map((name, index) => {
				const current = index === station
				return (
					<button
						key={name}
						type="button"
						aria-current={current ? 'step' : undefined}
						onClick={() => goTo(index)}
						className={cn(
							TARGET,
							// Ink rather than the muted gray, which falls short of AA on a studio backdrop.
							current
								? 'text-foreground'
								: 'text-foreground/70 hover:text-foreground'
						)}
					>
						<span
							className={cn(
								'border-b-2 py-1 transition-colors duration-(--duration-base)',
								current ? 'border-current' : 'border-transparent'
							)}
						>
							{name}
						</span>
					</button>
				)
			})}
			<button
				type="button"
				aria-label={next ? `Next: ${next}` : 'Continue down the page'}
				onClick={() => goTo(station + 1)}
				className={cn(TARGET, 'text-foreground')}
			>
				<ArrowDown className="size-4" aria-hidden="true" />
			</button>
			{/* Only after a press: a reader who scrolls hears the captions themselves. */}
			<span className="sr-only" aria-live="polite">
				{pressed && `Step ${station + 1} of ${names.length}: ${names[station]}`}
			</span>
		</div>
	)
}
