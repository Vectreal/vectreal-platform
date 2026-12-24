import { Badge } from '@shared/components/ui/badge'
import { Button } from '@shared/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'
import { Box, Ellipsis, FolderOpen } from 'lucide-react'
import { memo } from 'react'
import { Link } from 'react-router'

import { formatShortDate } from '../../../constants/limit-format'
import { useIsClientMounted } from '../../../hooks/use-is-client-mounted'
import { ContentMenuItems } from '../content-menu-items'
import {
	createCheckboxColumn,
	HIDDEN_ON_PHONES,
	NAME_COLUMN,
	SortableHeader
} from '../data-table'
import { SceneStatusTag } from '../scene-status'

import type { SceneStatus } from '../../../lib/domain/dashboard/dashboard-confirmation'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

export interface ContentRow {
	id: string
	type: 'scene' | 'folder'
	name: string
	description?: string
	projectId: string
	projectName: string
	folderId?: string | null
	/** Scenes only. `scenes.status` is an enum column, so this is its union. */
	status?: SceneStatus
	/** Folders only: contained scenes plus subfolders. Drives the delete tier. */
	childCount?: number
	updatedAt: Date
}

/** Where a folder or a scene opens, and what the header shows until it has. */
export function contentLink(row: ContentRow) {
	const segment = row.type === 'folder' ? `folder/${row.id}` : row.id
	return {
		to: `/dashboard/projects/${row.projectId}/${segment}`,
		state: {
			name: row.name,
			description: row.description || undefined,
			projectName: row.projectName,
			type: row.type
		}
	}
}

interface ContentColumnsOptions {
	onRenameItem?: (row: ContentRow) => void
	onMoveItem?: (row: ContentRow) => void
	onDeleteItem?: (row: ContentRow) => void
	pendingItemIds?: ReadonlySet<string>
	isActionsDisabled?: boolean
}

interface ContentActionsCellProps {
	row: ContentRow
	onRenameItem?: (row: ContentRow) => void
	onMoveItem?: (row: ContentRow) => void
	onDeleteItem?: (row: ContentRow) => void
	isActionsDisabled?: boolean
}

const ContentActionsCell = memo(function ContentActionsCell({
	row,
	onRenameItem,
	onMoveItem,
	onDeleteItem,
	isActionsDisabled
}: ContentActionsCellProps) {
	const isClientMounted = useIsClientMounted()
	const trigger = (
		<Button
			variant="ghost"
			size="sm"
			aria-label="Item actions"
			disabled={!isClientMounted || isActionsDisabled}
		>
			<Ellipsis className="h-4 w-4" />
		</Button>
	)
	return (
		<div className="flex items-center justify-end gap-1">
			{isClientMounted ? (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<ContentMenuItems
							onRename={() => onRenameItem?.(row)}
							onMove={onMoveItem ? () => onMoveItem(row) : undefined}
							onDelete={() => onDeleteItem?.(row)}
							isDisabled={isActionsDisabled}
						/>
					</DropdownMenuContent>
				</DropdownMenu>
			) : (
				trigger
			)}
		</div>
	)
})

export function createContentColumns(
	options: ContentColumnsOptions = {}
): ColumnDef<ContentRow>[] {
	return [
		createCheckboxColumn<ContentRow>(),
		{
			accessorKey: 'name',
			meta: NAME_COLUMN,
			header: ({ column }) => (
				<SortableHeader column={column}>Name</SortableHeader>
			),
			cell: ({ row }) => {
				const isFolder = row.original.type === 'folder'
				const isUpdating = options.pendingItemIds?.has(row.original.id) ?? false
				return (
					<Link
						{...contentLink(row.original)}
						viewTransition
						className="group flex items-center gap-2 font-medium hover:underline"
					>
						{isFolder ? (
							<FolderOpen className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors" />
						) : (
							<Box className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors" />
						)}
						<span className="truncate">{row.getValue('name')}</span>
						{isUpdating && (
							<span className="text-muted-foreground ml-2 inline-flex items-center gap-1 text-xs">
								<LoadingSpinner className="size-3" />
								Updating
							</span>
						)}
					</Link>
				)
			}
		},
		{
			accessorKey: 'description',
			header: 'Description',
			meta: HIDDEN_ON_PHONES,
			cell: ({ row }) => (
				<span className="text-muted-foreground line-clamp-1 text-sm">
					{row.getValue('description') || 'No description'}
				</span>
			)
		},
		{
			accessorKey: 'type',
			header: ({ column }) => (
				<SortableHeader column={column}>Type</SortableHeader>
			),
			/*
			  A folder is a kind of thing; a scene's status is a state of one. One
			  grey pill said those were the same sort of fact and left every scene
			  status looking alike, archived included. The scene half speaks the
			  vocabulary `SceneStatusTag` owns.
			*/
			cell: ({ row }) =>
				row.original.type === 'folder' ? (
					<Badge variant="secondary">Folder</Badge>
				) : (
					<SceneStatusTag status={row.original.status ?? 'draft'} />
				)
		},
		{
			accessorKey: 'updatedAt',
			meta: HIDDEN_ON_PHONES,
			header: ({ column }) => (
				<SortableHeader column={column}>Last Updated</SortableHeader>
			),
			cell: ({ row }) => {
				const date = row.getValue('updatedAt') as Date
				return (
					<span className="text-muted-foreground text-sm">
						{formatShortDate(date)}
					</span>
				)
			}
		},
		{
			id: 'actions',
			cell: ({ row }) => (
				<ContentActionsCell
					row={row.original}
					onRenameItem={options.onRenameItem}
					onMoveItem={options.onMoveItem}
					onDeleteItem={options.onDeleteItem}
					isActionsDisabled={options.isActionsDisabled}
				/>
			)
		}
	]
}
