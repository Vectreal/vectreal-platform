/**
 * The names an account gets before anybody has typed one: its organization and
 * its first project are named after the person.
 *
 * One name for everybody. "My Organization" for its owner and something else
 * for the people invited would be two names for one thing.
 */

/**
 * What a person is called, or null when only their address is known.
 * `users.name` holds the address then, because the column cannot be empty,
 * and an address is never made into a name.
 */
export function personalName(name: string | null | undefined): string | null {
	const trimmed = name?.trim()
	return trimmed && !trimmed.includes('@') && trimmed !== NO_NAME
		? trimmed
		: null
}

/** Stored for an account that has neither a name nor an address. */
export const NO_NAME = 'User'

const firstName = (name: string | null) => personalName(name)?.split(/\s+/)[0]

export function givenOrganizationName(name: string | null): string {
	const first = firstName(name)
	return first ? `${first}'s organization` : 'My Organization'
}

/** Whether we gave this name: the general one, or the one after the person. */
export const isGivenOrganizationName = (value: string, name: string | null) =>
	value === givenOrganizationName(null) || value === givenOrganizationName(name)

/** The general name, which tells an invited person nothing. */
export const isUnnamedOrganization = (value: string) =>
	['', givenOrganizationName(null).toLowerCase()].includes(
		value.trim().toLowerCase()
	)

export function givenProjectName(name: string | null): string {
	const first = firstName(name)
	return first ? `${first}'s project` : 'My Project'
}
