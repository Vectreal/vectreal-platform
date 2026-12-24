import type {
	DashboardConfirmationPlan,
	DashboardConsequence
} from '../dashboard/dashboard-confirmation'

interface NamedOrganization {
	id: string
	name: string
}

/** What deleting an account does to each organization the person belongs to. */
export interface AccountDeletionPlan {
	/** Nobody else belongs to these, so they go. */
	ends: NamedOrganization[]
	/** Others belong to these, so they stay with everything in them. */
	stays: NamedOrganization[]
	/** Others belong to these and only this person owns them, so it is refused. */
	needsOwner: NamedOrganization[]
	/** Whether one of those that go has a paid subscription. */
	cancelsSubscription: boolean
}

/**
 * Account deletion keeps its own, longer token rather than the dashboard-wide
 * `DELETE`. It is heavier than any entity delete - it cancels billing and
 * removes the user - and the extra typing is the point. The server checks this
 * exact string.
 */
export const ACCOUNT_DELETION_TOKEN = 'DELETE MY ACCOUNT'

/** More names than this make a list of their own, or end in "and 12 more". */
const NAMES_IN_A_SENTENCE = 3

/** "Acme", "Acme and Studio", "Acme, Studio, Lamps and 12 more". */
function listNames(organizations: NamedOrganization[]): string {
	const names = organizations.map(({ name }) => `"${name}"`)
	const parts = names.slice(0, NAMES_IN_A_SENTENCE)
	if (names.length > parts.length) {
		parts.push(`${names.length - parts.length} more`)
	}
	const last = parts.pop()
	return parts.length > 0 ? `${parts.join(', ')} and ${last}` : `${last}`
}

/** Why the account cannot go yet, for the dialog and for the server's refusal. */
export function describeOrganizationsWithoutOwner(
	needsOwner: NamedOrganization[]
): string {
	return `You are the only owner of ${listNames(needsOwner)}. Make someone else the owner or remove the other members, then delete your account.`
}

/**
 * Every organization that goes, or that needs an owner first, is named however
 * many there are: the person confirms the loss of the first and has to act on
 * the second. The ones that stay ask nothing of them, so those are cut short.
 */
export function planAccountDeletionConfirmation({
	ends,
	stays,
	needsOwner,
	cancelsSubscription
}: AccountDeletionPlan): DashboardConfirmationPlan {
	const consequences: DashboardConsequence[] = []
	if (needsOwner.length > NAMES_IN_A_SENTENCE) {
		consequences.push({
			text: `${needsOwner.length} organizations need another owner first`,
			names: needsOwner.map(({ name }) => name)
		})
	}
	if (ends.length > NAMES_IN_A_SENTENCE) {
		consequences.push({
			text: `${ends.length} organizations are deleted, with every project and scene inside, and their embeds stop loading`,
			names: ends.map(({ name }) => name)
		})
	} else if (ends.length > 0) {
		consequences.push(
			`${listNames(ends)} ${ends.length === 1 ? 'is' : 'are'} deleted, with every project and scene inside, and ${ends.length === 1 ? 'its' : 'their'} embeds stop loading`
		)
	}
	if (cancelsSubscription) {
		consequences.push(
			ends.length === 1
				? 'Its paid subscription is canceled immediately'
				: 'Any paid subscription they have is canceled immediately'
		)
	}
	if (stays.length > 0) {
		consequences.push(
			`${listNames(stays)} ${stays.length === 1 ? 'stays' : 'stay'}, with everything you made there, and you lose access`
		)
	}
	consequences.push('This cannot be undone')

	return {
		tier: 'typed',
		title: 'Delete account',
		description: 'This permanently deletes your account.',
		consequences,
		confirmLabel: 'Delete account',
		token: ACCOUNT_DELETION_TOKEN
	}
}
