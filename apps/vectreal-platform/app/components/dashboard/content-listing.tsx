import { Button } from '@shared/components/ui/button'
import { useSetAtom } from 'jotai/react'
import { FolderOpen, SearchX } from 'lucide-react'
import { useMemo } from 'react'

import { useCollectionView } from '../../hooks/use-collection-view'
import { useDashboardMutationStatus } from '../../hooks/use-dashboard-mutations'
import { useDashboardTableState } from '../../hooks/use-dashboard-table-state'
import { toContentRef } from '../../lib/domain/dashboard/dashboard-confirmation'
import {
	deleteDialogAtom,
	moveDialogAtom,
	renameDialogAtom
} from '../../lib/stores/dashboard-management-store'
import { EmptyState } from '../layout-components'
import { CollectionPlaceholder, CollectionToolbar } from './collection-toolbar'
import { ContentMenuItems } from './content-menu-items'
import { DataTable } from './data-table'
import { FolderTile } from './folder-tile'
import { SceneCard } from './scene-card'
import {
	contentPath,
	createContentColumns,
	type ContentRow
} from './table-columns'

import type { SceneStatus } from '../../lib/domain/dashboard/dashboard-confirmation'
import type { ReactNode } from 'react'

/**
 * What a container holds: its folders and its scenes, as cards or as a table.
 *
 * A project and a folder are the same page. Both list folders and scenes from
 * the same two tables, through the same columns, into the same table shell,
 * with the same three dialogs behind the same three row actions - and until
 * this component existed, both wrote all of it out. The two route files were
 * identical from the row mapping to the closing tag of `DataTable`, differing
 * only in whether the folders were called `folders` or `subfolders`.
 *
 * They had already drifted where the copies were free to. The empty state was
 * the visible half: one page put its heading straight into `EmptyHeader`, so it
 * rendered at body size while the other's `EmptyTitle` rendered at the h3 rung,
 * and the folder's carried an `EmptyContent` element with nothing in it. The
 * skeletons were the other half - two components, byte-identical apart from
 * drawing six placeholder rows against five.
 *
 * The empty state is `EmptyState`, the one shape every empty region uses.
 * `FolderSearch` was the wrong icon on both copies: nothing has been searched.
 * A search that matches nothing says so itself; this one is for a container
 * that is genuinely empty.
 */

/** The folder fields a row or tile needs. Loaders may hold more. */
export interface ContentListingFolder {
	id: string
	name: string
	description: string | null
	childCount: number
	updatedAt: Date
}

/** The scene fields a row or card needs. */
export interface ContentListingScene {
	id: string
	name: string
	description: string | null
	projectId: string
	folderId: string | null
	status: SceneStatus
	thumbnailUrl: string | null
	thumbnailPlaceholder: string | null
	updatedAt: Date
}

interface ContentListingProps {
	folders: readonly ContentListingFolder[]
	scenes: readonly ContentListingScene[]
	/** The project the container belongs to; a folder's rows carry it too. */
	projectId: string
	projectName: string
	/**
	 * Prefix for the search, sort and pagination keys this listing writes to the
	 * URL. Distinct per container so a filtered project does not hand its query
	 * string to a folder.
	 */
	namespace: string
	/** The container's own id: each one remembers its layout. */
	place: string
}

/** Folders and scenes each get one, so a tile never stretches beside a card. */
function CardGrid({ children }: { children: ReactNode }) {
	return (
		<div className="grid grid-cols-1 gap-4 empty:hidden sm:grid-cols-2 xl:grid-cols-3">
			{children}
		</div>
	)
}

export function ContentListing({
	folders,
	scenes,
	projectId,
	projectName,
	namespace,
	place
}: ContentListingProps) {
	const { isBusy: isTableBusy, pendingIds } = useDashboardMutationStatus()
	const setRenameDialog = useSetAtom(renameDialogAtom)
	const setDeleteDialog = useSetAtom(deleteDialogAtom)
	const setMoveDialog = useSetAtom(moveDialogAtom)
	const tableState = useDashboardTableState({ namespace })
	const [view, setView] = useCollectionView(place)
	const query = tableState.searchValue.trim().toLowerCase()

	const contentRows = useMemo<ContentRow[]>(() => {
		const folderRows: ContentRow[] = folders.map((folder) => ({
			id: folder.id,
			type: 'folder',
			name: folder.name,
			description: folder.description || undefined,
			projectId,
			projectName,
			childCount: folder.childCount,
			updatedAt: folder.updatedAt
		}))

		const sceneRows: ContentRow[] = scenes.map((scene) => ({
			id: scene.id,
			type: 'scene',
			name: scene.name,
			description: scene.description || undefined,
			projectId: scene.projectId,
			projectName,
			folderId: scene.folderId,
			status: scene.status,
			updatedAt: scene.updatedAt
		}))

		return [...folderRows, ...sceneRows]
	}, [folders, scenes, projectId, projectName])

	const shownRows = useMemo(
		() => contentRows.filter((row) => row.name.toLowerCase().includes(query)),
		[contentRows, query]
	)
	const sceneById = useMemo(
		() => new Map(scenes.map((scene) => [scene.id, scene])),
		[scenes]
	)

	const actions = useMemo(
		() => ({
			onRenameItem: (row: ContentRow) =>
				setRenameDialog({
					open: true,
					item: toContentRef(row),
					name: row.name
				}),
			onMoveItem: (row: ContentRow) =>
				setMoveDialog({
					open: true,
					items: [toContentRef(row)],
					projectId: row.projectId
				}),
			onDeleteItem: (row: ContentRow) =>
				setDeleteDialog({ open: true, items: [toContentRef(row)] })
		}),
		[setDeleteDialog, setMoveDialog, setRenameDialog]
	)

	const contentColumns = useMemo(
		() =>
			createContentColumns({
				...actions,
				pendingItemIds: pendingIds,
				isActionsDisabled: isTableBusy
			}),
		[actions, isTableBusy, pendingIds]
	)

	if (contentRows.length === 0) {
		return (
			<div className="py-6">
				<EmptyState
					icon={FolderOpen}
					title="Add your first scene"
					description="Upload a model to make a scene here, or create a folder to organize scenes."
				/>
			</div>
		)
	}

	const menuItems = (row: ContentRow) => (
		<ContentMenuItems
			onRename={() => actions.onRenameItem(row)}
			onMove={() => actions.onMoveItem(row)}
			onDelete={() => actions.onDeleteItem(row)}
			isDisabled={isTableBusy}
		/>
	)

	return (
		<div className="space-y-4 py-6">
			<CollectionToolbar
				searchPlaceholder="Search content..."
				searchValue={tableState.searchValue}
				onSearchValueChange={tableState.setSearchValue}
				view={view}
				onViewChange={setView}
			/>

			{view === null ? (
				<CollectionPlaceholder />
			) : shownRows.length === 0 ? (
				<EmptyState
					icon={SearchX}
					title="Nothing matches"
					description="Try a different search term, or clear the search."
					action={
						<Button
							variant="secondary"
							onClick={() => tableState.setSearchValue('')}
						>
							Clear search
						</Button>
					}
				/>
			) : view === 'grid' ? (
				<>
					<CardGrid>
						{shownRows.map((row) =>
							row.type === 'folder' ? (
								<FolderTile
									key={row.id}
									to={contentPath(row)}
									name={row.name}
									itemCount={row.childCount ?? 0}
									menuItems={menuItems(row)}
									isUpdating={pendingIds.has(row.id)}
								/>
							) : null
						)}
					</CardGrid>
					<CardGrid>
						{shownRows.map((row) => {
							const scene = sceneById.get(row.id)
							return scene ? (
								<SceneCard
									key={row.id}
									scene={scene}
									menuItems={menuItems(row)}
									isUpdating={pendingIds.has(row.id)}
								/>
							) : null
						})}
					</CardGrid>
				</>
			) : (
				<DataTable
					columns={contentColumns}
					data={shownRows}
					isUpdating={isTableBusy}
					disableSelectionActions={isTableBusy}
					searchValue={tableState.searchValue}
					onSearchValueChange={tableState.setSearchValue}
					sorting={tableState.sorting}
					onSortingChange={tableState.onSortingChange}
					pagination={tableState.pagination}
					onPaginationChange={tableState.onPaginationChange}
					rowSelection={tableState.rowSelection}
					onRowSelectionChange={tableState.onRowSelectionChange}
					onRename={(selectedRow) => {
						setRenameDialog({
							open: true,
							item: toContentRef(selectedRow),
							name: selectedRow.name
						})
					}}
					onMove={(selectedRows) => {
						setMoveDialog({
							open: true,
							items: (selectedRows as ContentRow[]).map(toContentRef),
							projectId
						})
					}}
					onDelete={(selectedRows) => {
						setDeleteDialog({
							open: true,
							items: (selectedRows as ContentRow[]).map(toContentRef)
						})
					}}
					getRowCanSelect={() => true}
				/>
			)}
		</div>
	)
}
