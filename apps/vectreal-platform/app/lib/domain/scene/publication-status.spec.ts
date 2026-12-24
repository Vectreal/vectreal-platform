import { expect, it } from 'vitest'

import { publicationState, visitorsVersionDate } from './publication-status'

const PUBLISHED = '2026-12-01T09:00:00.000Z'
const EARLIER = '2026-11-20T09:00:00.000Z'
const LATER = '2026-12-10T09:00:00.000Z'

const live = {
	isPublished: true,
	hasChanges: false,
	isModelKnown: true,
	publishedAt: PUBLISHED,
	lastSavedAt: LATER
}

it.each([
	['draft', { isPublished: false, hasChanges: true }],
	['live', {}],
	['changed', { hasChanges: true }],
	// Named settings wait, whatever the file.
	['changed', { hasChanges: true, isModelKnown: false }],
	['unsure', { isModelKnown: false }],
	['live', { isModelKnown: false, lastSavedAt: EARLIER }]
] as const)('is %s for %o', (state, scene) => {
	expect(publicationState({ ...live, ...scene })).toBe(state)
})

it.each([
	[LATER, true, LATER],
	[EARLIER, true, PUBLISHED],
	[null, true, PUBLISHED],
	// Only the model waits then, and only a publish moves it.
	[LATER, false, PUBLISHED]
])(
	'dates a version saved %s (private saves: %s) to %s',
	(liveSavedAt, savesArePrivate, date) => {
		expect(
			visitorsVersionDate({
				publishedAt: PUBLISHED,
				liveSavedAt,
				savesArePrivate
			})
		).toBe(date)
	}
)
