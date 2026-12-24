const LONGEST_NAME = 60

/**
 * A name somebody typed, for an email that goes to a stranger.
 *
 * React keeps markup out of a name, but a mail program makes its own link of
 * a bare "example.com" and its own call button of a phone number, which turns
 * an organization's name into an advertisement we deliver. So whatever a
 * program would link is taken apart: "example.com" becomes "example com".
 * Invisible characters would keep the spelling, but not every program respects
 * them, and spam filters know the trick from phishing.
 */
export function safeName(name: string, otherwise: string): string {
	const unlinked = name
		.normalize('NFKC')
		.replace(/[\p{Z}\s]+/gu, ' ')
		.replace(/\p{C}+/gu, '')
		.replace(/\+?\p{Nd}(?:[\s()./\p{Pd}\u2212]*\p{Nd}){6,}/gu, ' ')
		.replace(/:\/*(?=\S)|@/g, ' ')
		.replace(/[.\u3002](?=\p{L}[\p{L}\p{Nd}-])/gu, ' ')
		.replace(/ +/g, ' ')
		.trim()

	const letters = [...unlinked]
	if (letters.length > LONGEST_NAME) {
		return `${letters
			.slice(0, LONGEST_NAME - 1)
			.join('')
			.trimEnd()}…`
	}
	return unlinked || otherwise
}
