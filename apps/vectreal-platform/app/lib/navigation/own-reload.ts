/**
 * Tells a reload the page asked for from the ones every tab return causes, for
 * a route whose `shouldRevalidate` skips those. Both look the same to it:
 * nothing submitted, and the same address.
 *
 * One per route module, in the browser. React Router asks `shouldRevalidate`
 * several times per reload and goes by the last answer, so the answer holds
 * until the reload has ended.
 */
export function createOwnReload() {
	let running = 0
	return {
		async run(revalidate: () => Promise<void>) {
			running += 1
			try {
				await revalidate()
			} finally {
				running -= 1
			}
		},
		isRunning: () => running > 0
	}
}
