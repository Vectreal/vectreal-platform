/**
 * What a scene's publication is to the version that would be published now.
 * The Publisher answers it for what is on screen and the server for what is
 * saved, by these rules.
 *
 * `unsure` is a live scene published before what its file was made from was
 * recorded, and saved since: its model may have changed, and nothing can tell.
 */
export type PublicationState = 'draft' | 'live' | 'changed' | 'unsure'

/** The words for it, the same wherever an author reads them. */
export const PUBLICATION_LABELS: Record<PublicationState, string> = {
	draft: 'Draft',
	live: 'Live',
	changed: 'Unpublished changes',
	unsure: 'Live'
}

type Moment = Date | string | null | undefined

export function publicationState({
	isPublished,
	hasChanges,
	isModelKnown,
	publishedAt,
	lastSavedAt
}: {
	isPublished: boolean
	/** Something named waits for a publish. */
	hasChanges: boolean
	/** Whether the live file can be told from the one a publish would make. */
	isModelKnown: boolean
	publishedAt: Moment
	lastSavedAt: Moment
}): PublicationState {
	if (!isPublished) return 'draft'
	if (hasChanges) return 'changed'
	if (isModelKnown) return 'live'
	const savedSince =
		!lastSavedAt ||
		!publishedAt ||
		new Date(lastSavedAt) > new Date(publishedAt)
	return savedSince ? 'unsure' : 'live'
}

/**
 * When the version visitors see was last changed. That is the publish, or a
 * later save that went live by itself while saves were not private.
 */
export function visitorsVersionDate({
	publishedAt,
	liveSavedAt,
	savesArePrivate
}: {
	publishedAt: string | null
	/** The last save of the version visitors get. */
	liveSavedAt: Moment
	savesArePrivate: boolean
}): string | null {
	// While saves go live, only the model waits, and only a publish moves it.
	if (!savesArePrivate || !liveSavedAt || !publishedAt) return publishedAt
	return new Date(liveSavedAt) > new Date(publishedAt)
		? new Date(liveSavedAt).toISOString()
		: publishedAt
}

/** The saved scene's publication, as the server tells the scene page. */
export interface ScenePublicationSummary {
	state: PublicationState
	/** What publishing now would change for visitors, by name. */
	changes: readonly string[]
	/** See `visitorsVersionDate`. */
	visitorsVersionDate: string | null
	savesArePrivate: boolean
}
