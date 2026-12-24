/*
  Import-free, so the client-safe rule modules that read an embed URL from
  config (the home tour's) take nothing else with it.
*/

/** A published scene, as its embed URL names it. */
export interface EmbedSceneRef {
	projectId: string
	sceneId: string
	/** The embed key the URL carries, if any: a published scene needs none. */
	token: string | null
}

const EMBED_PATH_PATTERN =
	/^\/embed\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i

/**
 * The scene an embed URL names, the inverse of `buildEmbedUrl` in
 * `embed-snippet.ts`: the URL exactly as the publisher's embed panel copies
 * it, keyless, or an older one that carries a key. Only its path and key are
 * read, so the scene has to live on the deployment that reads it. Null for
 * anything that is not an embed URL.
 */
export function parseEmbedUrl(value: string): EmbedSceneRef | null {
	const url = URL.canParse(value) ? new URL(value) : null
	const ids = url && EMBED_PATH_PATTERN.exec(url.pathname)
	if (!ids) return null
	const token = url.searchParams.get('token')?.trim() || null
	return { projectId: ids[1], sceneId: ids[2], token }
}
