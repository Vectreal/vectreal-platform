import { ChevronRight } from 'lucide-react'
import { Link, type LinkProps } from 'react-router'

import type { ReactNode } from 'react'

/**
 * A short list of things, one per row, on a raised card.
 *
 * For a handful of entries that are read one by one rather than compared down
 * columns, which is what `DataTable` is for. It draws no box: the card around
 * it is the surface, and hairlines part the rows.
 */
export function RowList({ children }: { children: ReactNode }) {
	return <ul className="divide-border divide-y">{children}</ul>
}

interface RowListItemProps {
	title: ReactNode
	/** One quiet line under the title. */
	detail?: ReactNode
	/** What the row is, at its end: a role, a state. Under the rest on a phone. */
	aside?: ReactNode
	/** Where the row leads. All of it is the link, marked by an arrow. */
	to?: LinkProps['to']
	/** What can be done to it, for a row that leads nowhere. */
	menu?: ReactNode
}

export function RowListItem({
	title,
	detail,
	aside,
	to,
	menu
}: RowListItemProps) {
	const content = (
		<div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-4">
			<div className="min-w-0 flex-1">
				{/* The color is set because `section p` in globals.css mutes it. */}
				<p className="text-foreground font-medium wrap-anywhere">{title}</p>
				{detail ? (
					<p className="text-muted-foreground text-xs wrap-anywhere">
						{detail}
					</p>
				) : null}
			</div>
			{aside ? (
				<div className="text-muted-foreground text-xs sm:shrink-0 sm:text-sm">
					{aside}
				</div>
			) : null}
		</div>
	)

	if (to === undefined) {
		return (
			<li className="flex min-h-15 items-center gap-2 py-3">
				{content}
				{menu}
			</li>
		)
	}

	return (
		<li className="py-1">
			{/* Out by its own padding, so the text keeps the line of the card. */}
			<Link
				to={to}
				viewTransition
				className="ds-ghost-interactive group/row focus-visible:outline-ring -mx-3 flex items-center gap-4 rounded-xl px-3 py-2 focus-visible:outline-2"
			>
				{content}
				<ChevronRight
					aria-hidden
					className="text-muted-foreground size-4 shrink-0 transition-transform group-hover/row:translate-x-0.5 motion-reduce:transition-none"
				/>
			</Link>
		</li>
	)
}
