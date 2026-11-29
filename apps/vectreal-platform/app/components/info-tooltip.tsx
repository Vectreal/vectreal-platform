import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { cn } from '@shared/utils'
import { Info } from 'lucide-react'
import { useRef, useState } from 'react'

import type { PointerEvent, ReactNode } from 'react'

/**
 * Props for InfoTooltip component
 */
interface InfoTooltipProps {
	content: string | ReactNode
	/** Icon classes. Sized down when the trigger sits beside small label type. */
	className?: string
	/**
	 * The trigger's name, where several sit in one list and "More information"
	 * six times over would not say which is which.
	 */
	label?: string
}

/**
 * InfoTooltip component for displaying help information
 *
 * The trigger is a real button rather than the icon itself. Radix's
 * TooltipTrigger is a `Primitive.button` that adds no tabIndex of its own, so
 * under `asChild` it merges onto whatever it is given: an `<svg>` has no
 * default tab stop, and the tooltip could not be opened by keyboard at all.
 *
 * A tap toggles it. Radix opens a tooltip on hover and keyboard focus only:
 * it ignores touch moves, and its trigger closes the tip on pointer down and
 * on click, so on a phone the explanation could not be reached at all. A
 * touch press here skips those handlers (and the focus a tap may bring) and
 * toggles instead, and a tap anywhere else closes it through Radix's own
 * outside dismissal. Mouse, pen, hover, focus and keyboard behave as before:
 * a pen that hovers opens the tip the way a mouse does, and a pen that cannot
 * hover still cannot open it, as a mouse cannot by clicking.
 */
/** How long a touch press may still own the focus and click that follow it. */
const TOUCH_PRESS_MS = 1000

export const InfoTooltip = ({
	content,
	className,
	label = 'More information'
}: InfoTooltipProps) => {
	const [open, setOpen] = useState(false)
	const triggerRef = useRef<HTMLButtonElement>(null)
	/*
	  When the current touch press began, or 0. A tap's focus and click follow
	  its press within moments; a press that ends neither way (a long press, a
	  drag off the icon) must not decide how a later Tab or Enter behaves, so
	  it counts for one second only.
	*/
	const touchPressedAtRef = useRef(0)
	const isTouchPress = () =>
		Date.now() - touchPressedAtRef.current < TOUCH_PRESS_MS

	const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
		touchPressedAtRef.current = event.pointerType === 'touch' ? Date.now() : 0
		// Radix closes an open tip on any press; a tap is the toggle's to decide.
		if (touchPressedAtRef.current) event.preventDefault()
	}

	return (
		<TooltipProvider>
			<Tooltip open={open} onOpenChange={setOpen}>
				<TooltipTrigger asChild>
					<button
						ref={triggerRef}
						type="button"
						aria-label={label}
						onPointerDown={handlePointerDown}
						// A scroll that starts on the icon is not a tap.
						onPointerCancel={() => {
							touchPressedAtRef.current = 0
						}}
						// Radix opens on focus; a tap's focus would open it before the
						// toggle, which would then close it again.
						onFocus={(event) => {
							if (isTouchPress()) event.preventDefault()
						}}
						onClick={(event) => {
							// Enter and Space click with no press (`detail` 0): Radix's.
							if (!isTouchPress() || event.detail === 0) return
							touchPressedAtRef.current = 0
							event.preventDefault()
							setOpen((wasOpen) => !wasOpen)
						}}
						className={cn(
							'focus-visible:ring-ring focus-visible:ring-offset-background relative inline-flex shrink-0 cursor-help items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
							/*
							  A 24px target around an icon of 14 or 16px, without moving
							  anything beside it: the box a finger hits, centered on the icon.
							*/
							'after:absolute after:top-1/2 after:left-1/2 after:size-6 after:-translate-x-1/2 after:-translate-y-1/2'
						)}
					>
						<Info
							aria-hidden
							className={cn('text-muted-foreground size-4', className)}
						/>
					</button>
				</TooltipTrigger>
				<TooltipContent
					className="max-w-80"
					// A press on the trigger is the toggle's, not an outside tap.
					onPointerDownOutside={(event) => {
						if (triggerRef.current?.contains(event.target as Node)) {
							event.preventDefault()
						}
					}}
				>
					{content}
				</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	)
}
