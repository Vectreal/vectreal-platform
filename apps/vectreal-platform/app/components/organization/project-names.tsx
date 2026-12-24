import { nameProjects } from '../../lib/domain/invitation/invitation-copy'

import type { NamedProject } from '../../lib/domain/organization/organization-projects.server'

/** On a phone under the name, otherwise at the end of the row. */
export function ProjectNames({
	projects = []
}: {
	projects?: readonly NamedProject[]
}) {
	if (projects.length === 0) return null
	return (
		<span className="block wrap-anywhere sm:max-w-56 sm:text-right">
			{nameProjects(projects.map(({ name }) => name))}
		</span>
	)
}
