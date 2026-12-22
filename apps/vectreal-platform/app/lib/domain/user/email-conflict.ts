/**
 * The email of a sign-in is on another person's profile. A new sign-in gets no
 * profile then, and a known one keeps the email it had.
 *
 * Its message goes to error tracking: ids only, never the address.
 */
export class EmailConflictError extends Error {
	constructor(userId: string, profileId: string | undefined) {
		super(
			`The email of sign-in ${userId} belongs to profile ${profileId ?? 'unknown'}`
		)
		this.name = 'EmailConflictError'
	}
}
