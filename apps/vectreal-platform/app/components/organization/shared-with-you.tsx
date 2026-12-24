import { Button } from '@shared/components/ui/button'
import { FolderOpen } from 'lucide-react'

import { describeOwner } from '../../lib/domain/organization/organization-summary'
import {
	DestructiveAction,
	DetailPanelSection,
	EmptyState,
	RowList,
	RowListItem
} from '../layout-components'

import type { NamedProject } from '../../lib/domain/organization/organization-projects.server'

interface SharedWithYouProps {
	organizationName: string
	projects: readonly NamedProject[]
	/** Null for an owner who never gave a name. */
	ownerNames: ReadonlyArray<string | null>
	onLeave: () => void
}

/** The page of an organization for somebody external to it: their projects. */
export function SharedWithYou({
	organizationName,
	projects,
	ownerNames,
	onLeave
}: SharedWithYouProps) {
	const owner = describeOwner(ownerNames)
	const hasProjects = projects.length > 0
	return (
		<>
			{hasProjects ? (
				<DetailPanelSection
					surface="raised"
					headingLevel="h2"
					title="Projects shared with you"
				>
					<RowList>
						{projects.map(({ id, name }) => (
							<RowListItem
								key={id}
								title={name}
								to={`/dashboard/projects/${id}`}
							/>
						))}
					</RowList>
				</DetailPanelSection>
			) : (
				<EmptyState
					icon={FolderOpen}
					title="No projects shared with you yet"
					description={
						ownerNames.some((name) => name !== null)
							? `${owner} of ${organizationName}, can add you to one.`
							: `${ownerNames.length > 1 ? 'An' : 'The'} owner of ${organizationName} can add you to one.`
					}
				/>
			)}
			<DetailPanelSection surface="raised" headingLevel="h2">
				<DestructiveAction
					description={
						hasProjects
							? `Leaving gives up your access to these projects. Questions about access go to ${owner}.`
							: 'Leaving gives up your own access. Coming back takes a new invitation from an owner or admin.'
					}
				>
					<Button type="button" variant="outline" size="sm" onClick={onLeave}>
						Leave organization
					</Button>
				</DestructiveAction>
			</DetailPanelSection>
		</>
	)
}
