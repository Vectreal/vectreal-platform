import { pluralize } from '@shared/utils'

import { PLAN_DISPLAY_NAMES } from '../../../constants/product-copy'

import type { Plan } from '../../../constants/plan-config'

export interface OrganizationSize {
	/** Null, like the plan, for somebody who may not read them. */
	members: number | null
	projects: number
	plan: Plan | null
}

/**
 * An organization in one line, for its own header and for its row in the list.
 * A count of zero is left out: the page says so itself where it matters.
 */
export function describeOrganizationSize({
	members,
	projects,
	plan
}: OrganizationSize): string {
	return [
		members !== null &&
			members > 0 &&
			(members === 1 ? '1 person' : `${members} people`),
		projects > 0 && pluralize(projects, 'project'),
		plan && `${PLAN_DISPLAY_NAMES[plan]} plan`
	]
		.filter(Boolean)
		.join(' • ')
}
