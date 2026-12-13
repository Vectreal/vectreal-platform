import {
	AccordionContent,
	AccordionItem,
	AccordionTrigger
} from '@shared/components/ui/accordion'
import { Separator } from '@shared/components/ui/separator'
import { cn } from '@shared/utils'
import { useId } from 'react'

import type { ReactNode } from 'react'

/**
 * One titled block inside a detail panel.
 *
 * Two hand-rolled halves of one idea. `scene.tsx` drew the surface itself at
 * four raised panels - `ds-raised … rounded-2xl p-5`, no two of them spelled
 * quite the same - and wrote the heading rung at the plain sections below them, as
 * `text-h4` on whichever element the author reached for: `h2` at the page
 * level, `h3` in the drawer, `h4` once inside another section. The publisher
 * had its own copy of the rung in `SidebarSection`. Nothing owned either half,
 * so nothing could correct them.
 *
 * `text-h4` is the rung a section heading sits on inside a panel. The surface's
 * own title is the level above it - `DrawerTitle` in the drawer, the header
 * `DynamicSidebar` renders for the publisher panel - which is why the default
 * here is `h3`. `headingLevel` sets the element for the two cases the default
 * gets wrong: a section nested inside another section, and a section on a page
 * that renders no title above it at all. It moves the element, never the type
 * scale.
 *
 * `surface="raised"` is for a section that has to draw its own panel, sitting
 * directly on the page. Inside a panel that is already raised, leave it plain:
 * the ladder steps up on nesting, and a raised block inside a raised drawer
 * reads as a second frame around content that needed none.
 *
 * Two things legitimately still hand-roll `ds-raised … rounded-2xl p-5`, and
 * naming them saves the next person re-deriving the difference:
 *
 * - **A container** holding several of these as plain sections, which is what
 *   `scene-facts-panel` and `scene-summary-bar` are.
 * - **A hero** that leads a page and has no section title of its own - the plan
 *   panel on billing, the verdict on the usage route. Both put a `text-h3` or a
 *   figure where a title would go, so giving them one would be saying it twice.
 *
 * Anything with a title above a block of content is this component, and the
 * usage route shipped five hand-rolled copies before someone noticed - the same
 * shape this file was extracted to end.
 */

interface DetailPanelSectionProps {
	/** Kicker above the heading, on the `text-eyebrow` rung. */
	eyebrow?: ReactNode
	title?: ReactNode
	description?: ReactNode
	/**
	 * Trailing control on the heading row: a tooltip, a small button. In a
	 * collapsible section it sits at the end of the open content instead, as a
	 * quiet link: beside the toggle's chevron it was one slip away from leaving
	 * the page.
	 */
	action?: ReactNode
	/** Only where the surrounding document outline needs a different level. */
	headingLevel?: 'h2' | 'h3' | 'h4'
	surface?: 'plain' | 'raised'
	/** Rule between the heading and the content. */
	divider?: boolean
	className?: string
	/**
	 * Spacing between the children, when the default rhythm is wrong.
	 *
	 * `className` styles the section; the children sit in a wrapper of their
	 * own, so a layout class meant for them belongs here.
	 */
	contentClassName?: string
	/**
	 * Makes the section an item of the `Accordion` around it: the title opens
	 * and closes it, and `hint` says in a few words what is inside while it
	 * is closed. Needs a `title`, which becomes the trigger.
	 */
	collapsible?: { value: string; hint?: ReactNode }
	children?: ReactNode
}

export function DetailPanelSection({
	eyebrow,
	title,
	description,
	action,
	headingLevel: Heading = 'h3',
	surface = 'plain',
	divider = false,
	className,
	contentClassName,
	collapsible,
	children
}: DetailPanelSectionProps) {
	const hintId = useId()
	const hasHeader = Boolean(eyebrow || title || description || action)
	const surfaceClassName = surface === 'raised' && 'ds-raised rounded-2xl p-5'

	if (collapsible && title) {
		// The item carries no `space-y`: a margin on the content would sit
		// outside the animated height and jump at both ends of the motion.
		return (
			<AccordionItem
				value={collapsible.value}
				className={cn(surfaceClassName, className)}
			>
				<div className="space-y-1">
					{eyebrow && (
						<p className="text-muted-foreground text-eyebrow">{eyebrow}</p>
					)}
					{/*
					  The hint describes the trigger rather than naming it, so the
					  button keeps the title as its name whether open or closed. It
					  stays the description while open too, where it is hidden: a
					  screen reader then hears the summary beside the content.
					*/}
					<AccordionTrigger
						heading={Heading}
						aria-describedby={collapsible.hint ? hintId : undefined}
					>
						<span className="flex min-w-0 flex-col gap-0.5">
							<span className="text-foreground text-h4">{title}</span>
							{collapsible.hint && (
								<span
									id={hintId}
									aria-hidden
									className="text-muted-foreground truncate text-sm group-data-[state=open]/accordion-trigger:hidden"
								>
									{collapsible.hint}
								</span>
							)}
						</span>
					</AccordionTrigger>
				</div>
				<AccordionContent className={cn('space-y-3 pt-3', contentClassName)}>
					{description && (
						<p className="text-muted-foreground text-sm">{description}</p>
					)}
					{divider && <Separator />}
					{children}
					{action && <div className="flex">{action}</div>}
				</AccordionContent>
			</AccordionItem>
		)
	}

	return (
		<section className={cn('space-y-3', surfaceClassName, className)}>
			{hasHeader && (
				<div className="space-y-1">
					{eyebrow && (
						<p className="text-muted-foreground text-eyebrow">{eyebrow}</p>
					)}
					<div className="flex items-center justify-between gap-2">
						{title && (
							<Heading className="text-foreground text-h4">{title}</Heading>
						)}
						{action}
					</div>
					{description && (
						<p className="text-muted-foreground text-sm">{description}</p>
					)}
				</div>
			)}

			{divider && <Separator />}

			{children && (
				<div className={cn('space-y-3', contentClassName)}>{children}</div>
			)}
		</section>
	)
}
