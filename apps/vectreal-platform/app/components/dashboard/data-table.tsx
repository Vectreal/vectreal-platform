/**
 * Data Table Component with TanStack Table
 * Used for displaying projects and scenes with filtering, sorting, and batch operations
 */

import { Button } from '@shared/components/ui/button'
import { Checkbox } from '@shared/components/ui/checkbox'
import { Input } from '@shared/components/ui/input'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow
} from '@shared/components/ui/table'
import { cn } from '@shared/utils'
import {
	flexRender,
	type PaginationState,
	type RowSelectionState,
	type SortingState,
	type RowData,
	type Updater
} from '@tanstack/react-table'
// TanStack Table v9 replaced `useReactTable` and the `get*RowModel` factories
// with an explicit, tree-shakeable feature registry. `/legacy` is the upstream
// compatibility layer that keeps the v8 option shape; moving to the native
// `useTable` API is a separate piece of work.
import {
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	type LegacyColumnDef as ColumnDef,
	useLegacyTable
} from '@tanstack/react-table/legacy'
import {
	ArrowUpDown,
	ChevronLeft,
	ChevronRight,
	FolderInput,
	Search,
	SearchX,
	TextCursor,
	Trash2
} from 'lucide-react'
import { useEffect, useMemo, type ReactNode } from 'react'

import { EmptyState } from '../layout-components'

declare module '@tanstack/react-table' {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars -- must match the declaration it extends
	interface ColumnMeta<in out TFeatures, in out TData, TValue> {
		/** Added to the column's header and cells. */
		className?: string
	}
}

/** A column a phone has no room for: the name and the state stay. */
export const HIDDEN_ON_PHONES = { className: 'max-md:hidden' }

/** The name, cut short on a phone so the state beside it stays in view. */
export const NAME_COLUMN = { className: 'max-md:[&>a]:max-w-36!' }

interface DataTableProps<TData extends RowData> {
	columns: ColumnDef<TData>[]
	data: TData[]
	searchKey?: string
	searchPlaceholder?: string
	searchValue: string
	onSearchValueChange: (value: string) => void
	sorting: SortingState
	onSortingChange: (updater: Updater<SortingState>) => void
	pagination: PaginationState
	onPaginationChange: (updater: Updater<PaginationState>) => void
	/*
	  Optional, and their absence is the answer to "does this table have
	  selection". `/dashboard/api-keys` was required to pass them while wiring no
	  bulk handler, so it drew a checkbox per row and a "0 of 12 row(s) selected"
	  counter for a selection nothing could ever act on.
	*/
	rowSelection?: RowSelectionState
	onRowSelectionChange?: (updater: Updater<RowSelectionState>) => void
	onDelete?: (selectedRows: TData[]) => void
	onRename?: (row: TData) => void
	onMove?: (selectedRows: TData[]) => void
	onSelectionChange?: (selectedRows: TData[]) => void
	getRowCanSelect?: (row: TData) => boolean
	isUpdating?: boolean
	updatingLabel?: string
	disableSelectionActions?: boolean
}

export function DataTable<TData extends RowData>({
	columns,
	data,
	searchKey,
	searchPlaceholder = 'Search...',
	searchValue,
	onSearchValueChange,
	sorting,
	onSortingChange,
	pagination,
	onPaginationChange,
	rowSelection,
	onRowSelectionChange,
	onDelete,
	onRename,
	onMove,
	onSelectionChange,
	getRowCanSelect,
	isUpdating = false,
	updatingLabel = 'Updating content...',
	disableSelectionActions = false
}: DataTableProps<TData>) {
	const columnFilters = useMemo(
		() => (searchKey ? [{ id: searchKey, value: searchValue }] : []),
		[searchKey, searchValue]
	)

	const table = useLegacyTable({
		data,
		columns,
		getRowId: (row, index) => {
			const candidate = (row as { id?: unknown }).id
			return typeof candidate === 'string' ? candidate : String(index)
		},
		enableRowSelection: getRowCanSelect
			? (tableRow) => getRowCanSelect(tableRow.original)
			: true,
		getCoreRowModel: getCoreRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		onSortingChange: onSortingChange,
		onPaginationChange: onPaginationChange,
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		onRowSelectionChange: onRowSelectionChange,
		state: {
			sorting,
			columnFilters,
			rowSelection: rowSelection ?? {},
			pagination
		}
	})

	const selectedRows = table
		.getFilteredSelectedRowModel()
		.rows.map((row) => row.original)
	const hasSelection = selectedRows.length > 0

	const getCellTitle = (value: unknown): string | undefined => {
		if (
			typeof value === 'string' ||
			typeof value === 'number' ||
			typeof value === 'boolean'
		) {
			return String(value)
		}

		return undefined
	}

	useEffect(() => {
		if (!onSelectionChange) {
			return
		}

		onSelectionChange(
			table.getFilteredSelectedRowModel().rows.map((row) => row.original)
		)
	}, [onSelectionChange, rowSelection, table])

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between gap-4 empty:hidden">
				{searchKey && (
					<div className="relative max-w-sm flex-1">
						<Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
						<Input
							placeholder={searchPlaceholder}
							value={searchValue}
							onChange={(event) => onSearchValueChange(event.target.value)}
							className="h-10 rounded-xl pl-9 focus-visible:ring-2"
						/>
					</div>
				)}

				{isUpdating && (
					<div className="text-muted-foreground flex items-center gap-2 text-sm">
						<LoadingSpinner className="size-4" />
						<span>{updatingLabel}</span>
					</div>
				)}

				{hasSelection && (onDelete || onRename || onMove) && (
					<div className="ml-auto flex items-center gap-2">
						<span className="text-muted-foreground text-sm">
							{selectedRows.length} selected
						</span>
						{/*
						  Rename appears only when a caller handles it. It used to render
						  whenever `onDelete` was passed, so the projects page - which
						  passes only `onDelete` - offered a Rename button that did
						  nothing at all when clicked.
						*/}
						{/*
						  None of these clear the selection on click. They used to, before
						  the dialog they open had been answered - so cancelling a bulk
						  delete lost everything you had picked. The routes clear it when
						  the mutation actually succeeds.
						*/}
						{onRename ? (
							<Button
								disabled={disableSelectionActions || selectedRows.length !== 1}
								variant="outline"
								size="sm"
								onClick={() => onRename(selectedRows.at(0)!)}
							>
								<TextCursor className="mr-2 h-4 w-4" />
								Rename
							</Button>
						) : null}
						{onMove ? (
							<Button
								disabled={disableSelectionActions}
								variant="outline"
								size="sm"
								onClick={() => onMove(selectedRows)}
							>
								<FolderInput className="mr-2 h-4 w-4" />
								Move
							</Button>
						) : null}
						{onDelete ? (
							<Button
								variant="destructive"
								size="sm"
								disabled={disableSelectionActions}
								onClick={() => onDelete(selectedRows)}
							>
								<Trash2 className="mr-2 h-4 w-4" />
								Delete
							</Button>
						) : null}
					</div>
				)}
			</div>

			{/*
			  One table treatment everywhere. The container is a raised surface
			  rather than a bordered box, and rows separate from it by value on
			  hover, so nothing here draws an outline.
			*/}
			<div className="ds-raised rounded-2xl p-2">
				<Table className="border-separate border-spacing-0">
					<TableHeader className="[&_tr]:border-0">
						{table.getHeaderGroups().map((headerGroup) => (
							<TableRow
								key={headerGroup.id}
								className="border-0 hover:bg-transparent"
							>
								{headerGroup.headers.map((header) => (
									<TableHead
										key={header.id}
										className={cn(
											'text-muted-foreground h-11 px-3 text-xs font-medium tracking-wide',
											header.column.columnDef.meta?.className
										)}
									>
										{header.isPlaceholder
											? null
											: flexRender(
													header.column.columnDef.header,
													header.getContext()
												)}
									</TableHead>
								))}
							</TableRow>
						))}
					</TableHeader>
					<TableBody>
						{table.getRowModel().rows?.length ? (
							table.getRowModel().rows.map((row) => (
								<TableRow
									key={row.id}
									data-state={row.getIsSelected() && 'selected'}
									className="group border-0"
								>
									{row.getVisibleCells().map((cell) => (
										<TableCell
											key={cell.id}
											title={getCellTitle(cell.getValue())}
											className={cn(
												'group-hover:bg-foreground/6 group-data-[state=selected]:bg-foreground/8 border-0 px-3 py-3 transition-colors duration-150 first:rounded-l-xl last:rounded-r-xl [&>a,&>span]:max-w-sm [&>a,&>span]:truncate!',
												cell.column.columnDef.meta?.className
											)}
										>
											{flexRender(
												cell.column.columnDef.cell,
												cell.getContext()
											)}
										</TableCell>
									))}
								</TableRow>
							))
						) : (
							<TableRow className="border-0 hover:bg-transparent">
								<TableCell colSpan={columns.length} className="p-3">
									<EmptyState
										size="inline"
										icon={SearchX}
										title="Nothing matches"
										description="Try a different search term or filter."
									/>
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</div>

			<div className="flex flex-col-reverse items-center justify-between gap-4 md:flex-row">
				{/*
				  Only where a selection can lead somewhere. The same predicate gates
				  the action bar above, so a table either offers selection and says
				  what is selected, or does neither.
				*/}
				{onRowSelectionChange ? (
					<div className="text-muted-foreground text-sm">
						{table.getFilteredSelectedRowModel().rows.length} of{' '}
						{table.getFilteredRowModel().rows.length} row(s) selected
					</div>
				) : (
					<span />
				)}
				<div className="flex items-center gap-2 max-md:w-full max-md:justify-between">
					<Button
						variant="outline"
						size="sm"
						onClick={() => table.previousPage()}
						disabled={!table.getCanPreviousPage()}
					>
						<ChevronLeft className="h-4 w-4" />
						Previous
					</Button>
					<div className="text-muted-foreground text-sm">
						Page {table.getState().pagination.pageIndex + 1} of{' '}
						{table.getPageCount()}
					</div>
					<Button
						variant="outline"
						size="sm"
						onClick={() => table.nextPage()}
						disabled={!table.getCanNextPage()}
					>
						Next
						<ChevronRight className="h-4 w-4" />
					</Button>
				</div>
			</div>
		</div>
	)
}

/**
 * Helper function to create a sortable header
 */
export function SortableHeader({
	column,
	children
}: {
	column: {
		toggleSorting: (descending?: boolean) => void
		getIsSorted: () => false | 'asc' | 'desc'
	}
	children: ReactNode
}) {
	return (
		<Button
			variant="ghost"
			size="sm"
			onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
			className="-ml-3"
		>
			{children}
			<ArrowUpDown className="ml-2 h-4 w-4" />
		</Button>
	)
}

/**
 * Helper function to create a checkbox column
 */
export function createCheckboxColumn<
	TData extends RowData
>(): ColumnDef<TData> {
	return {
		id: 'select',
		header: ({ table }) => (
			<Checkbox
				checked={
					table.getIsAllPageRowsSelected() ||
					(table.getIsSomePageRowsSelected() && 'indeterminate')
				}
				onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
				aria-label="Select all"
			/>
		),
		cell: ({ row }) => (
			<Checkbox
				checked={row.getIsSelected()}
				onCheckedChange={(value) => row.toggleSelected(!!value)}
				disabled={!row.getCanSelect()}
				aria-label="Select row"
			/>
		),
		enableSorting: false,
		enableHiding: false
	}
}
