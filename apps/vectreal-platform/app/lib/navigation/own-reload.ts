/**
 * Tells a reload the page asked for from the ones every tab return causes, for
 * a route whose `shouldRevalidate` skips those. Both look the same to it:
 * nothing submitted, and the same address.
 *
 * One per route module, in the browser. The request is spent on the first
 * answer, so a later reload is not taken for it.
 */
export function createOwnReload() {
	let isRequested = false
	return {
		request(revalidate: () => Promise<void>) {
			isRequested = true
			return revalidate()
		},
		take(): boolean {
			const wasRequested = isRequested
			isRequested = false
			return wasRequested
		}
	}
}
