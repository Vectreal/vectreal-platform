import { Button } from '@shared/components/ui/button'
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { SearchX } from 'lucide-react'
import { useMemo } from 'react'

import { useCollectionView } from '../../hooks/use-collection-view'
import { EmptyState } from '../layout-components'
import { CollectionPlaceholder, CollectionToolbar } from './collection-toolbar'
import { DataTable } from './data-table'
import { ProjectCard } from './project-card'
import { type SceneStatusCounts } from './status-breakdown'
import { createProjectColumns, type ProjectRow } from './table-columns'

import type { useDashboardTableState } from '../../hooks/use-dashboard-table-state'

/** Everything both layouts need for one project, derived once by the route. */
export interface ProjectBrowseItem {
	id: string
	name: string
	organizationId: string
	organizationName: string
	canDelete: boolean
	canUpdate: boolean
	canChoosePeople: boolean
	isPrivate: boolean
	sceneCount: number
	counts: SceneStatusCounts
	/** Borrowed from the project's most recently updated scene that has one. */
	thumbnailUrl: null | string
	thumbnailPlaceholder: null | string
	/** Null when the project has no scenes. Never a fabricated "today". */
	updatedAt: Date | null
}

/** Which scene state a project must contain to pass the filter. */
type StatusFilter = 'all' | keyof SceneStatusCounts

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
	{ value: 'all', label: 'Any scenes' },
	{ value: 'published', label: 'Has published' },
	{ value: 'draft', label: 'Has drafts' },
	{ value: 'archived', label: 'Has archived' }
]

/** One shape for both layouts, so a grid delete and a table delete agree. */
function toProjectRow(item: ProjectBrowseItem): ProjectRow {
	return {
		id: item.id,
		name: item.name,
		organizationName: item.organizationName,
		canDelete: item.canDelete,
		canUpdate: item.canUpdate,
		canChoosePeople: item.canChoosePeople,
		isPrivate: item.isPrivate,
		sceneCount: item.sceneCount,
		counts: item.counts,
		updatedAt: item.updatedAt
	}
}

interface ProjectsBrowserProps {
	items: ProjectBrowseItem[]
	organizations: Array<{ id: string; name: string }>
	tableState: ReturnType<typeof useDashboardTableState>
	organizationFilter: string
	onOrganizationFilterChange: (value: string) => void
	statusFilter: StatusFilter
	onStatusFilterChange: (value: StatusFilter) => void
	isUpdating?: boolean
	onDelete: (rows: ProjectRow[]) => void
	onRename: (row: ProjectRow) => void
}

export function ProjectsBrowser({
	items,
	organizations,
	tableState,
	organizationFilter,
	onOrganizationFilterChange,
	statusFilter,
	onStatusFilterChange,
	isUpdating,
	onDelete,
	onRename
}: ProjectsBrowserProps) {
	const [view, setView] = useCollectionView('projects')
	const query = tableState.searchValue.trim().toLowerCase()

	const filtered = useMemo(
		() =>
			items.filter((item) => {
				if (
					organizationFilter !== 'all' &&
					item.organizationId !== organizationFilter
				) {
					return false
				}

				if (statusFilter !== 'all' && item.counts[statusFilter] === 0) {
					return false
				}

				if (!query) {
					return true
				}

				return (
					item.name.toLowerCase().includes(query) ||
					item.organizationName.toLowerCase().includes(query)
				)
			}),
		[items, organizationFilter, query, statusFilter]
	)

	const rows: ProjectRow[] = useMemo(
		() => filtered.map(toProjectRow),
		[filtered]
	)

	const columns = useMemo(
		() =>
			createProjectColumns({
				isActionsDisabled: isUpdating,
				onDeleteItem: (row) => onDelete([row])
			}),
		[isUpdating, onDelete]
	)

	const clearFilters = () => {
		tableState.setSearchValue('')
		onOrganizationFilterChange('all')
		onStatusFilterChange('all')
	}

	return (
		<div className="space-y-4">
			<CollectionToolbar
				searchPlaceholder="Search projects..."
				searchValue={tableState.searchValue}
				onSearchValueChange={tableState.setSearchValue}
				view={view}
				onViewChange={setView}
			>
				{/*
				  The organization filter earns its place only for someone in more
				  than one - below that it is a control with a single answer.
				*/}
				{organizations.length > 1 ? (
					<Select
						value={organizationFilter}
						onValueChange={onOrganizationFilterChange}
					>
						<SelectTrigger
							aria-label="Filter by organization"
							className="h-10 rounded-xl"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">All organizations</SelectItem>
							{organizations.map((organization) => (
								<SelectItem key={organization.id} value={organization.id}>
									{organization.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				) : null}

				<Select
					value={statusFilter}
					onValueChange={(value) => onStatusFilterChange(value as StatusFilter)}
				>
					<SelectTrigger
						aria-label="Filter by scene status"
						className="h-10 rounded-xl"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{STATUS_FILTERS.map((filter) => (
							<SelectItem key={filter.value} value={filter.value}>
								{filter.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</CollectionToolbar>

			{/*
			  The caller only renders this when there is at least one project, so
			  an empty result here always means the filters excluded everything -
			  which is why clearing them is offered unconditionally.
			*/}
			{filtered.length === 0 ? (
				<EmptyState
					icon={SearchX}
					title="No projects match these filters"
					description="Try a different search term, or clear the filters."
					action={
						<Button variant="secondary" onClick={clearFilters}>
							Clear filters
						</Button>
					}
				/>
			) : view === null ? (
				<CollectionPlaceholder />
			) : view === 'grid' ? (
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
					{filtered.map((item) => (
						<ProjectCard
							key={item.id}
							project={{
								id: item.id,
								name: item.name,
								organizationName: item.organizationName,
								isPrivate: item.isPrivate,
								counts: item.counts,
								thumbnailUrl: item.thumbnailUrl,
								thumbnailPlaceholder: item.thumbnailPlaceholder,
								updatedAt: item.updatedAt
							}}
							canDelete={item.canDelete}
							canUpdate={item.canUpdate}
							canChoosePeople={item.canChoosePeople}
							// The grid gets the same delete path as the table, which is
							// what it was missing: deletion used to require switching to
							// table view and multi-selecting.
							onDelete={() => onDelete([toProjectRow(item)])}
						/>
					))}
				</div>
			) : (
				<DataTable
					columns={columns}
					data={rows}
					isUpdating={isUpdating}
					disableSelectionActions={isUpdating}
					searchValue={tableState.searchValue}
					onSearchValueChange={tableState.setSearchValue}
					sorting={tableState.sorting}
					onSortingChange={tableState.onSortingChange}
					pagination={tableState.pagination}
					onPaginationChange={tableState.onPaginationChange}
					rowSelection={tableState.rowSelection}
					onRowSelectionChange={tableState.onRowSelectionChange}
					getRowCanSelect={(row) => row.canDelete}
					onRename={onRename}
					onDelete={onDelete}
				/>
			)}
		</div>
	)
}

export type { StatusFilter }
