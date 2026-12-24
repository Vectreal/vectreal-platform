import { pluralize } from '@shared/utils'

import { PLAN_DISPLAY_NAMES } from '../../../constants/product-copy'

import type { Plan } from '../../../constants/plan-config'

export interface OrganizationSize {
	/** Null, like the plan, for somebody who may not read them. */
	members: number | null
	projects: number
	plan: Plan | null
}

/** Whom an external person asks: "Lena Hoff, the owner", without a name "the owner". */
export function describeOwner(
	ownerNames: ReadonlyArray<string | null>
): string {
	const title = ownerNames.length > 1 ? 'an owner' : 'the owner'
	const name = ownerNames.find((owner) => owner !== null)
	return name ? `${name}, ${title}` : title
}

/** The header line of the organization for somebody external to it. */
export function describeExternalStay(
	projects: number,
	ownerNames: ReadonlyArray<string | null>
): string {
	if (projects > 0) return `You work in ${pluralize(projects, 'project')} here`
	const name = ownerNames.find((owner) => owner !== null)
	if (!name) return ''
	return `${name} is ${ownerNames.length > 1 ? 'an' : 'the'} owner`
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
