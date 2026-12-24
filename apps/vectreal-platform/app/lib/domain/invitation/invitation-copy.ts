import { pluralize } from '@shared/utils'

/** What somebody is invited to, in the words the page and the email share. */
export type InvitationOffer = {
	/** Their name, or their address when they never gave one. */
	inviter: string
	organization: string
} & (
	| { role: 'member' | 'admin' }
	/** Somebody from outside, who gets these projects and nothing else. */
	| { role: 'external'; projects: string[] }
)

/** What the invitation page can say, decided by who opens it. */
export type InvitationView =
	/** The same for every link, so it tells nobody whether one exists. */
	| { kind: 'signed-out' }
	| {
			kind: 'offer'
			offer: InvitationOffer
			email: string
			/** False while the organization can't add anybody; it stays open. */
			canJoin: boolean
	  }
	/** Never names the invited address: the link may have been forwarded. */
	| { kind: 'other-address'; email: string }
	| { kind: 'not-valid' }

// UTC, like the deadline itself: every server and browser names the same day.
const day = (month: 'long' | 'short') =>
	new Intl.DateTimeFormat('en-US', { month, day: 'numeric', timeZone: 'UTC' })
const longDay = day('long')
const shortDay = day('short')

/** "December 29", for a sentence. */
export const invitationDeadline = (date: Date) => longDay.format(date)

/** "Dec 29", for a row. */
export const shortInvitationDeadline = (date: Date) => shortDay.format(date)

const PROJECTS_NAMED = 3

const list = new Intl.ListFormat('en-US', { type: 'conjunction' })

/** "Lounge chairs, Spring catalog, and 4 more", so an email stays short. */
export function nameProjects(projects: string[]): string {
	if (projects.length <= PROJECTS_NAMED) return list.format(projects)

	const named = projects.slice(0, PROJECTS_NAMED - 1)
	return list.format([...named, `${projects.length - named.length} more`])
}

/** "Lena Hoff invited you to Nordform", for the email and for outsiders. */
export function invitationHeading(offer: InvitationOffer): string {
	if (offer.role !== 'external') {
		return `${offer.inviter} invited you to ${offer.organization}`
	}

	const { projects } = offer
	return projects.length === 1
		? `${offer.inviter} invited you to ${projects[0]}`
		: `${offer.inviter} invited you to ${pluralize(projects.length, 'project')}`
}

/** What a member or an admin will be able to do. */
export function describeMembership({
	role,
	organization
}: {
	role: 'member' | 'admin'
	organization: string
}): string {
	return role === 'admin'
		? `You can work in every project of ${organization}, and manage its people, API keys and billing.`
		: `You can work in every project that's open to everyone at ${organization}, and create your own.`
}
