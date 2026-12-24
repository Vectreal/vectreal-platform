/** How a manifest request authenticated; `public` is no credential at all. */
export type SceneManifestCaller = 'apiKey' | 'session' | 'public'

/**
 * Which manifest a request receives.
 *
 * - `embed`: the published GLB, the redacted settings and only the assets an
 *   embed may fetch.
 * - `working`: the editor's draft, with every scene asset.
 * - `not-found`: nothing to serve this caller.
 */
export type SceneManifestKind = 'embed' | 'working' | 'not-found'

/**
 * The one rule deciding what a scene manifest describes.
 *
 * A published scene is shown as published, so the dashboard renders what a
 * visitor gets. Only `/preview` asks for its saved version, while changes wait
 * for a publish, and only a member is given it. A key exists to serve
 * published scenes and nothing else, and so does the keyless path: neither
 * reaches a draft or a saved version, whatever it asks for.
 */
export function chooseSceneManifestKind({
	hasPublication,
	caller,
	asksForSaved = false
}: {
	hasPublication: boolean
	caller: SceneManifestCaller
	asksForSaved?: boolean
}): SceneManifestKind {
	const isMember = caller === 'session'
	if (hasPublication) return isMember && asksForSaved ? 'working' : 'embed'
	return isMember ? 'working' : 'not-found'
}
