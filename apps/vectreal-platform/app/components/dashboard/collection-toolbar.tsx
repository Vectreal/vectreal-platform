import { Input } from '@shared/components/ui/input'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { LayoutGrid, Rows3, Search } from 'lucide-react'

import type { CollectionView } from '../../hooks/use-collection-view'
import type { ReactNode } from 'react'

interface CollectionToolbarProps {
	searchPlaceholder: string
	searchValue: string
	onSearchValueChange: (value: string) => void
	/** Null while the browser's own choice is not known yet. */
	view: CollectionView | null
	onViewChange: (view: CollectionView) => void
	/** Filters, between the search and the switch. */
	children?: ReactNode
}

/**
 * The controls above a collection: search, filters, cards or list.
 *
 * It sits above both layouts and feeds them the same filtered entries, so a
 * search holds when switching. `DataTable` is given no `searchKey` under it for
 * that reason: its own search filters the table only.
 */
export function CollectionToolbar({
	searchPlaceholder,
	searchValue,
	onSearchValueChange,
	view,
	onViewChange,
	children
}: CollectionToolbarProps) {
	return (
		<div className="flex flex-wrap items-center gap-2">
			<div className="relative min-w-48 flex-1">
				<Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
				<Input
					aria-label={searchPlaceholder}
					placeholder={searchPlaceholder}
					value={searchValue}
					onChange={(event) => onSearchValueChange(event.target.value)}
					className="h-10 rounded-xl pl-9 focus-visible:ring-2"
				/>
			</div>

			{children ? (
				// Under the search on a phone, where the switch stays beside it.
				<div className="flex flex-wrap items-center gap-2 max-sm:order-last max-sm:w-full">
					{children}
				</div>
			) : null}

			<ToggleGroup
				type="single"
				value={view ?? ''}
				onValueChange={(value) => {
					// Radix clears the value when the active item is pressed again.
					// There is no "no layout" state, so an empty value is ignored.
					if (value) {
						onViewChange(value as CollectionView)
					}
				}}
				className="h-10 w-fit pointer-coarse:gap-3"
			>
				<ToggleGroupItem
					value="grid"
					aria-label="Grid view"
					className="tap-target size-8 flex-none px-0"
				>
					<LayoutGrid className="size-4" />
				</ToggleGroupItem>
				<ToggleGroupItem
					value="table"
					aria-label="Table view"
					className="tap-target size-8 flex-none px-0"
				>
					<Rows3 className="size-4" />
				</ToggleGroupItem>
			</ToggleGroup>
		</div>
	)
}

/** Holds the place of a collection whose layout is not known yet. */
export function CollectionPlaceholder() {
	return <div aria-busy className="min-h-96" />
}
