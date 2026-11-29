import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { cn } from '@shared/utils'
import { ChevronDownIcon } from 'lucide-react'
import * as React from 'react'

/**
 * Sections that open and close in place, on Radix Accordion: arrow keys move
 * between the headers, and each trigger says whether its section is open.
 *
 * No surface of its own. An item draws no box, so it sits on whatever panel
 * holds it; `DetailPanelSection`'s `collapsible` mode is how a titled section
 * becomes an item.
 */
function Accordion({
	...props
}: React.ComponentProps<typeof AccordionPrimitive.Root>) {
	return <AccordionPrimitive.Root data-slot="accordion" {...props} />
}

function AccordionItem({
	className,
	...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
	return (
		<AccordionPrimitive.Item
			data-slot="accordion-item"
			className={className}
			{...props}
		/>
	)
}

interface AccordionTriggerProps extends React.ComponentProps<
	typeof AccordionPrimitive.Trigger
> {
	/** The heading element around the trigger, for the document outline. */
	heading?: 'h2' | 'h3' | 'h4'
}

function AccordionTrigger({
	className,
	children,
	heading: Heading = 'h3',
	...props
}: AccordionTriggerProps) {
	return (
		<AccordionPrimitive.Header asChild>
			<Heading className="flex min-w-0">
				<AccordionPrimitive.Trigger
					data-slot="accordion-trigger"
					className={cn(
						'group/accordion-trigger shell-focus flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-md text-left disabled:pointer-events-none disabled:opacity-50',
						className
					)}
					{...props}
				>
					{children}
					<ChevronDownIcon
						aria-hidden
						className="text-muted-foreground size-4 shrink-0 transition-transform duration-(--duration-base) ease-(--ease-out) group-data-[state=open]/accordion-trigger:rotate-180 motion-reduce:transition-none"
					/>
				</AccordionPrimitive.Trigger>
			</Heading>
		</AccordionPrimitive.Header>
	)
}

function AccordionContent({
	className,
	children,
	...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
	return (
		<AccordionPrimitive.Content
			data-slot="accordion-content"
			className="data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down -mx-1 overflow-hidden duration-(--duration-base) ease-(--ease-out) motion-reduce:animate-none"
			{...props}
		>
			{/*
			  The clip box above runs 4px past the item on each side so a focus
			  ring at the content's edge shows; `px-1` puts the content back in
			  line with the title, inside that room.
			*/}
			<div className={cn('px-1', className)}>{children}</div>
		</AccordionPrimitive.Content>
	)
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
