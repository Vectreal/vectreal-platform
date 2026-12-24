import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerHeader,
	DrawerTitle
} from '@shared/components/ui/drawer'
import { OVERLAY_CLOSE_APPEARANCE } from '@shared/components/ui/overlay-close'
import { cn } from '@shared/utils'
import {
	AnimatePresence,
	LayoutGroup,
	motion,
	useReducedMotion,
	type Variants
} from 'framer-motion'
import { X } from 'lucide-react'
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
	type RefObject
} from 'react'

import { duration, ease } from '../../../lib/motion/motion-tokens'
import { InfoTooltip } from '../../info-tooltip'
import { DRILL_DOWN_HEADER_CLASS } from './drill-down'

// ---------------------------------------------------------------------------
// Animation variants
// ---------------------------------------------------------------------------

const leftVariants: Variants = {
	hidden: { opacity: 0, x: '-100%' },
	visible: { opacity: 1, x: 0 },
	exit: { opacity: 0, x: '-100%' }
}

const rightVariants: Variants = {
	hidden: { opacity: 0, x: '100%' },
	visible: { opacity: 1, x: 0 },
	exit: { opacity: 0, x: '100%' }
}

// ---------------------------------------------------------------------------
// Canvas reach
// ---------------------------------------------------------------------------

/*
  Whether the panel is the mobile bottom sheet. The sheet is modal and covers
  the stage, so while it is open nothing on the 3D canvas can be touched, and a
  panel must not offer or describe an action that happens there (placing a
  marker, dragging it). Decided here because this is where the sheet is
  chosen; a panel measuring the window itself could disagree with it.
*/
const CoversCanvasContext = createContext(false)

/** True inside the mobile sheet, where the canvas cannot be reached. */
export const useSidebarCoversCanvas = () => useContext(CoversCanvasContext)

// ---------------------------------------------------------------------------
// Desktop panel
// ---------------------------------------------------------------------------

/** The stage-inset column the desktop panel stands in. */
const PANEL_CONTAINER_CLASS = 'pointer-events-none absolute inset-y-0 p-4'

/** The desktop panel: its width, surface, radius and scroll clipping. */
const PANEL_CLASS =
	'shell-panel w-detail-panel group/sidebar pointer-events-auto relative z-20 flex h-full flex-col overflow-hidden'

/*
  One close button whichever header the panel has. It used to exist only
  inside `showDesktopHeader`, and the optimization panel draws its own header,
  so once its hand-rolled button was removed for doubling the mobile drawer's
  built-in one, the desktop panel had no way out at all. Without the built-in
  header it takes the corner the drawer's own close takes.
*/
const CloseButton = ({
	onClose,
	inHeader
}: {
	onClose: () => void
	inHeader: boolean
}) => (
	<button
		type="button"
		aria-label="Close"
		className={cn(
			OVERLAY_CLOSE_APPEARANCE,
			'shell-focus',
			!inHeader && 'absolute top-4 right-4'
		)}
		onClick={onClose}
	>
		<X className="size-4" />
	</button>
)

/*
  The mobile drawer header, rebuilt for the desktop panel - so it is held to
  the same tokens. It used to hand-roll all three parts: a
  `<p className="text-lg font-medium">` for the title, a `text-xs`
  description where the drawer uses `text-sm`, and a ghost icon button that
  was a fourth close treatment.
*/
/**
 * The most a panel's description may hold: two lines of the 21rem tool panel.
 * Measured in the browser on the tools' own copy, a third line starts between
 * 76 and 82 characters. What does not fit goes in the header's `tooltip`, or
 * in a caption beside the control it explains, never in the description.
 */
export const PANEL_DESCRIPTION_MAX_LENGTH = 72

const PanelHeader = ({
	title,
	description,
	tooltip,
	closeButton,
	titleRef
}: {
	title: string
	description?: string
	tooltip?: string
	closeButton: ReactNode
	/** Set by a panel that moves focus to its title as it opens. */
	titleRef?: RefObject<HTMLHeadingElement | null>
}) => (
	<div
		className={cn(
			'border-shell-border-soft flex shrink-0 items-start justify-between gap-2 border-b p-4',
			DRILL_DOWN_HEADER_CLASS
		)}
	>
		<div className="min-w-0">
			<div className="flex items-center gap-2">
				<h2
					ref={titleRef}
					tabIndex={titleRef ? -1 : undefined}
					className={cn('text-foreground text-h3', titleRef && 'outline-none')}
				>
					{title}
				</h2>
				{tooltip && <InfoTooltip content={tooltip} label={`About ${title}`} />}
			</div>
			{description && (
				// Held to two lines even when copy outgrows the limit above.
				<p className="text-muted-foreground line-clamp-2 text-sm">
					{description}
				</p>
			)}
		</div>
		{closeButton}
	</div>
)

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A panel that grows out of an element on the stage instead of sliding in.
 * The sidebar draws that element itself, as the panel's collapsed state, in
 * the same box the panel opens in: opening animates that one box from the
 * element's place to the panel's, and closing shrinks it back.
 */
export interface SidebarMorph {
	/** The collapsed state's contents. */
	collapsed: ReactNode
	/**
	 * Where the collapsed box sits on the stage: the column it stands in, its
	 * width and inset. The box itself carries the panel surface.
	 */
	collapsedClassName: string
	/** Classes for the collapsed box itself: its padding, a disabled look. */
	collapsedBoxClassName?: string
	/** The z-index class while collapsed; the open panel takes `zIndexClassName`. */
	collapsedLayer: string
	/**
	 * Steps the collapsed element aside: it fades out and takes no pointer,
	 * staying mounted. Ignored while open.
	 */
	hidden?: boolean
	/** Floats over the collapsed box in its column, such as a progress panel. */
	above?: ReactNode
	/**
	 * Drawn in the open panel directly under its header, above the body: what
	 * travels in from the collapsed state, matched by a framer `layoutId`. The
	 * header stays first, as in every other panel.
	 */
	media?: ReactNode
}

/**
 * The phone sheet's two resting heights, by what the sheet is for.
 *
 * - `compose`: a tool whose effect you watch on the model while you change
 *   it (Lighting, Camera and the rest), so the model stays in view above.
 * - `task`: work on the scene rather than a live adjustment (Publish,
 *   Optimize), whose controls need the room more than the model does. It
 *   still leaves the model peeking above.
 *
 * Each is a fixed height rather than the content's. Drill-down views differ a
 * lot in length, and a sheet sized to each one moved its top edge on every
 * step, uncovering and covering the model. Platform sheets do the same: they
 * rest at set heights and scroll what does not fit, which every publisher
 * sheet already does inside its body.
 *
 * The shared drawer caps a bottom sheet at 80vh, under the task height, so the
 * task height lifts that cap with the same variant, which \`cn\` merges over
 * the shared one, instead of being quietly cut to 80vh.
 */
const MOBILE_SHEET_HEIGHT = {
	compose: 'h-[60svh]',
	task: 'h-[85svh] data-[vaul-drawer-direction=bottom]:max-h-[85svh]'
} as const

type MobileSheet = keyof typeof MOBILE_SHEET_HEIGHT

export interface DynamicSidebarProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	/** Tailwind z-index class applied to the fixed desktop container. */
	zIndexClassName?: string
	/** When true, all close affordances are hidden/disabled. */
	closeDisabled?: boolean
	/** When true, renders a vaul Drawer (bottom sheet) instead of the fixed desktop panel. */
	isMobile: boolean
	/** Which edge the panel slides from. Defaults to 'left'. */
	direction?: 'left' | 'right'
	/** Used as DrawerTitle on mobile (required for accessibility). Also shown when showDesktopHeader is true. */
	title: string
	/** At most `PANEL_DESCRIPTION_MAX_LENGTH` characters: two lines. */
	description?: string
	/** The detail the description leaves out, behind an info button by the title. */
	tooltip?: string
	/** Whether to render the built-in mobile drawer header. */
	showMobileHeader?: boolean
	/**
	 * How far the phone's sheet opens; see `MOBILE_SHEET_HEIGHT`. A compose
	 * tool by default.
	 */
	mobileSheet?: MobileSheet
	/**
	 * When true, the desktop panel renders a built-in header bar with title and
	 * description, and its close button sits in that bar. Use for sidebars that
	 * don't supply their own header inside children (e.g. PublishSidebar whose
	 * header is identical in both contexts). Without it the close button still
	 * renders, in the panel's top-right corner, as the mobile drawer's does.
	 */
	showDesktopHeader?: boolean
	children: ReactNode
	className?: string
	/**
	 * Classes for the desktop container the panel is inset within, for a panel
	 * that has to clear other stage chrome (the tool bar).
	 */
	containerClassName?: string
	/**
	 * Grow the panel out of a collapsed element instead of sliding it in; see
	 * `SidebarMorph`. Without it the panel slides, and nothing else changes.
	 */
	morph?: SidebarMorph
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const DynamicSidebar = ({
	open,
	onOpenChange,
	isMobile,
	direction = 'left',
	title,
	description,
	tooltip,
	closeDisabled = false,
	zIndexClassName = 'z-40',
	showMobileHeader = true,
	mobileSheet = 'compose',
	showDesktopHeader = false,
	children,
	className,
	containerClassName,
	morph
}: DynamicSidebarProps) => {
	const handleClose = useCallback(() => onOpenChange(false), [onOpenChange])

	// The collapsed element stays on the stage under the phone's sheet, and is
	// the panel itself on a desktop.
	const morphPanel = morph && (
		<MorphPanel
			morph={morph}
			open={open && !isMobile}
			isMobile={isMobile}
			onClose={handleClose}
			title={title}
			description={description}
			tooltip={tooltip}
			closeDisabled={closeDisabled}
			showDesktopHeader={showDesktopHeader}
			zIndexClassName={zIndexClassName}
			positionClass={direction === 'left' ? 'left-0' : 'right-0'}
			className={className}
			containerClassName={containerClassName}
		>
			{children}
		</MorphPanel>
	)

	// ---- Mobile: bottom-sheet Drawer ----------------------------------------
	if (isMobile) {
		return (
			<>
				{morphPanel}
				<Drawer
					open={open}
					dismissible={!closeDisabled}
					onOpenChange={(next) => {
						if (!next && closeDisabled) {
							return
						}
						if (next) {
							// Blur the triggering element before the drawer opens. Vaul sets
							// aria-hidden on the rest of the page synchronously; if a button
							// that triggered the open still has focus, it ends up inside an
							// aria-hidden region, which is an accessibility violation.
							;(document.activeElement as HTMLElement | null)?.blur()
						}
						onOpenChange(next)
					}}
				>
					<DrawerContent
						showCloseButton={!closeDisabled}
						// The sheet is opaque, so a drill-down's sticky back link takes
						// its surface.
						className={cn(
							'group/sidebar flex flex-col [--drill-down-surface:var(--background)]',
							MOBILE_SHEET_HEIGHT[mobileSheet]
						)}
						onOpenAutoFocus={(event) => {
							// Focus the sheet itself, which announces it by its title. The
							// first control inside can be a tooltip trigger, and a tooltip
							// opens on focus, so it showed without anyone asking for it.
							event.preventDefault()
							if (event.currentTarget instanceof HTMLElement) {
								event.currentTarget.focus()
							}
						}}
					>
						{/*
					  The header is pinned to the tighter `p-4` the shared component used
					  to default to. This is a publisher sidebar rather than a dashboard
					  drawer, and its content is not padded `p-6`.
					*/}
						{showMobileHeader && (
							<DrawerHeader
								className={cn(
									'border-shell-border-soft shrink-0 border-b p-4 pr-14 pb-3',
									DRILL_DOWN_HEADER_CLASS
								)}
							>
								<div className="flex items-center gap-2">
									<DrawerTitle>{title}</DrawerTitle>
									{tooltip && (
										<InfoTooltip content={tooltip} label={`About ${title}`} />
									)}
								</div>
								{description && (
									// One line on a phone: a long one wrapped to three and
									// took a third of the sheet from the controls.
									<DrawerDescription className="line-clamp-1">
										{description}
									</DrawerDescription>
								)}
							</DrawerHeader>
						)}

						<div className="flex min-h-0 flex-1 flex-col">
							<CoversCanvasContext.Provider value={true}>
								{children}
							</CoversCanvasContext.Provider>
						</div>
					</DrawerContent>
				</Drawer>
			</>
		)
	}

	if (morphPanel) return morphPanel

	// ---- Desktop: panel inside the canvas stage, framer-motion slide --------
	const variants = direction === 'left' ? leftVariants : rightVariants
	const positionClass = direction === 'left' ? 'left-0' : 'right-0'

	/*
	  One close button whichever header the panel has. It used to exist only
	  inside `showDesktopHeader`, and the optimization panel draws its own header,
	  so once its hand-rolled button was removed for doubling the mobile drawer's
	  built-in one, the desktop panel had no way out at all. Without the built-in
	  header it takes the corner the drawer's own close takes.
	*/
	const closeButton = !closeDisabled && (
		<CloseButton onClose={handleClose} inHeader={showDesktopHeader} />
	)

	return (
		// Absolute, not fixed: the publisher stage is the positioning ancestor, so
		// the panel is inset within the canvas and never rides over the header or
		// footer rows.
		<div
			className={cn(
				PANEL_CONTAINER_CLASS,
				zIndexClassName,
				positionClass,
				{
					'px-0': !open
				},
				containerClassName
			)}
		>
			<AnimatePresence mode="wait">
				{open && (
					<motion.div
						key="panel"
						initial="hidden"
						animate="visible"
						exit="exit"
						variants={variants}
						transition={{ type: 'tween', ease: 'easeInOut', duration: 0.3 }}
						className={cn(PANEL_CLASS, className)}
					>
						{showDesktopHeader && (
							<PanelHeader
								title={title}
								description={description}
								tooltip={tooltip}
								closeButton={closeButton}
							/>
						)}

						<div className="flex min-h-0 flex-1 flex-col">{children}</div>
						{!showDesktopHeader && closeButton}
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	)
}

// ---------------------------------------------------------------------------
// Morph: the panel grows out of its collapsed element
// ---------------------------------------------------------------------------

const MORPH_TRANSITION = { duration: duration.slow, ease: ease.inOut }
const NO_MOTION = { duration: 0 }

/*
  The box's timing, for what travels with it. Only the pieces that carry a
  matching \`layoutId\` read it; the rest of the panel keeps its own timing,
  so it moves alike in the morphing panel, a sliding one and the phone sheet.
*/
const MorphTransitionContext = createContext<
	typeof MORPH_TRANSITION | typeof NO_MOTION | undefined
>(undefined)

/**
 * The transition for an element that travels with a morphing panel's box
 * (\`SidebarMorph\`): the box's own, or none with reduced motion. Undefined
 * outside a morph, which leaves framer's default.
 */
export const useSidebarMorphTransition = () =>
	useContext(MorphTransitionContext)
/** What has nowhere to travel from fades in once the box is nearly there. */
const MORPH_FADE_IN = { duration: duration.base, delay: duration.base }

interface MorphPanelProps {
	morph: SidebarMorph
	/** Open on a desktop; on a phone the box stays collapsed under the sheet. */
	open: boolean
	isMobile: boolean
	onClose: () => void
	title: string
	description?: string
	tooltip?: string
	closeDisabled: boolean
	showDesktopHeader: boolean
	zIndexClassName: string
	positionClass: string
	className?: string
	containerClassName?: string
	children: ReactNode
}

/**
 * One box for the collapsed element and the open panel. It is never
 * remounted or faded: the layout transition animates the same element
 * between the collapsed box and the panel's, and only what is inside each
 * state fades in. Content that travels between the two (`morph.media`, or
 * anything with a matching `layoutId`) shares the box's `LayoutGroup`.
 *
 * The open panel is the sliding panel's box (`PANEL_CONTAINER_CLASS`,
 * `PANEL_CLASS`) and header, so the two cannot look different.
 */
const MorphPanel = ({
	morph,
	open,
	isMobile,
	onClose,
	title,
	description,
	tooltip,
	closeDisabled,
	showDesktopHeader,
	zIndexClassName,
	positionClass,
	className,
	containerClassName,
	children
}: MorphPanelProps) => {
	const reduceMotion = useReducedMotion()
	const transition = reduceMotion ? NO_MOTION : MORPH_TRANSITION

	// Over other stage chrome from the first frame of opening until the box is
	// collapsed again, so the growing panel never passes under it. With reduced
	// motion the box jumps, so there is no closing to wait for.
	const [isRaised, setIsRaised] = useState(open)
	if (open && !isRaised) setIsRaised(true)
	if (!open && isRaised && reduceMotion) setIsRaised(false)

	// Focus follows the box: to the panel's title as it opens, and back to the
	// collapsed element's `data-morph-return` control as it closes, unless it
	// had moved elsewhere. A control that closed the panel went with it, which
	// leaves focus on the body. Not into a collapsed element that stepped aside,
	// and not as the window narrows to the phone's sheet, which takes focus.
	const boxRef = useRef<HTMLDivElement>(null)
	const titleRef = useRef<HTMLHeadingElement>(null)
	const wasOpenRef = useRef(open)
	useEffect(() => {
		if (open === wasOpenRef.current) return
		wasOpenRef.current = open
		if (open) {
			titleRef.current?.focus({ preventScroll: true })
			return
		}
		if (isMobile || morph.hidden) return
		const focused = document.activeElement
		if (
			!focused ||
			focused === document.body ||
			boxRef.current?.contains(focused)
		) {
			boxRef.current
				?.querySelector<HTMLElement>('[data-morph-return]')
				?.focus({ preventScroll: true })
		}
	}, [open, isMobile, morph.hidden])

	// The layout transition scales the box, and only a radius set inline stays
	// round while it does. Read from the panel's own class, so it stays the
	// panels' radius.
	const [radius, setRadius] = useState<string>()
	useLayoutEffect(() => {
		if (boxRef.current) {
			setRadius(getComputedStyle(boxRef.current).borderRadius)
		}
	}, [])

	const closeButton = !closeDisabled && (
		<CloseButton onClose={onClose} inHeader={showDesktopHeader} />
	)
	const isHidden = !open && Boolean(morph.hidden)

	return (
		<MorphTransitionContext.Provider value={transition}>
			<div
				className={cn(
					'pointer-events-none absolute flex flex-col',
					open
						? cn(PANEL_CONTAINER_CLASS, positionClass, containerClassName)
						: morph.collapsedClassName,
					isRaised ? zIndexClassName : morph.collapsedLayer
				)}
			>
				{/*
				  Stays mounted, but out of the column while the panel is open, so
				  whatever it is still animating out cannot shift the box the panel
				  grows into. Not `display: none`, which would silence a live
				  region inside it.
				*/}
				<div className={open ? 'absolute opacity-0' : 'contents'}>
					{morph.above}
				</div>
				<LayoutGroup>
					<motion.div
						ref={boxRef}
						// No `layoutDependency`: what travels in it is measured on
						// every render, so the box is too, and a collapsed element that
						// changes height moves with its contents instead of snapping.
						layout
						transition={transition}
						onLayoutAnimationComplete={() => {
							if (!open) setIsRaised(false)
						}}
						initial={{ opacity: 0, y: 12 }}
						animate={isHidden ? { opacity: 0, y: 12 } : { opacity: 1, y: 0 }}
						aria-hidden={isHidden || undefined}
						style={radius ? { borderRadius: radius } : undefined}
						className={cn(
							open
								? cn(PANEL_CLASS, className)
								: cn(
										'shell-panel pointer-events-auto relative flex w-full shrink-0 flex-col overflow-hidden',
										morph.collapsedBoxClassName
									),
							isHidden && 'pointer-events-none'
						)}
					>
						{open ? (
							<>
								{showDesktopHeader && (
									// `layout` keeps what fades in from stretching with the box.
									<motion.div
										layout
										layoutDependency={open}
										initial={{ opacity: 0 }}
										animate={{ opacity: 1 }}
										transition={MORPH_FADE_IN}
									>
										<PanelHeader
											title={title}
											description={description}
											tooltip={tooltip}
											closeButton={closeButton}
											titleRef={titleRef}
										/>
									</motion.div>
								)}
								{morph.media}
								<motion.div
									layout
									layoutDependency={open}
									className="flex min-h-0 flex-1 flex-col"
								>
									{children}
								</motion.div>
								{!showDesktopHeader && closeButton}
							</>
						) : (
							morph.collapsed
						)}
					</motion.div>
				</LayoutGroup>
			</div>
		</MorphTransitionContext.Provider>
	)
}
