import { UUID_REGEX } from '../../../constants/utility-constants'
import { buildEmbedUrl, escapeHtmlAttributeValue } from './embed-snippet'

/**
 * oEmbed for published scenes (https://oembed.com), so a Vectreal embed link
 * pasted into Notion (through Iframely), Slack and other consumers renders as
 * the scene rather than as a bare link.
 *
 * Pure, with no database import, so the request parsing and the response it
 * answers with are tested directly; `routes/oembed.ts` does the lookup.
 */

export const OEMBED_PATH = '/oembed'

const PROVIDER_NAME = 'Vectreal'

/**
 * The frame an oEmbed consumer gets when it asks for no size: 16:10, the
 * shape the embed's own default box comes closest to.
 */
const DEFAULT_WIDTH = 640
const DEFAULT_HEIGHT = 400

/** Where a scene's embed page says its oEmbed lives, keyless whatever URL it was opened with. */
export function buildOEmbedDiscoveryUrl(params: {
	origin: string
	projectId: string
	sceneId: string
}): string {
	const url = new URL(OEMBED_PATH, params.origin)
	url.searchParams.set('url', buildEmbedUrl(params))
	url.searchParams.set('format', 'json')
	return url.toString()
}

export type OEmbedRequest =
	| {
			ok: true
			projectId: string
			sceneId: string
			maxWidth: number | null
			maxHeight: number | null
	  }
	| {
			ok: false
			/**
			 * 400 for a request with no `url`, 501 for a format other than JSON
			 * (the spec's code for it), 404 for a URL that names no embed here.
			 */
			status: 400 | 404 | 501
	  }

const EMBED_PATH_PATTERN = /^\/embed\/([^/]+)\/([^/]+)\/?$/

function positiveInteger(value: string | null): number | null {
	if (value === null || !/^\d+$/.test(value)) return null
	const parsed = Number(value)
	return parsed > 0 ? parsed : null
}

/**
 * What an oEmbed request asks for.
 *
 * The `url` must be an embed URL on one of `origins` (this deployment), with
 * two uuids for ids. Its query, a key included, is ignored: the answer is
 * always the keyless embed, which is all a consumer needs and keeps a key out
 * of every page the consumer renders.
 */
export function parseOEmbedRequest(
	requestUrl: URL,
	origins: readonly string[]
): OEmbedRequest {
	const format = requestUrl.searchParams.get('format')
	if (format !== null && format !== 'json') return { ok: false, status: 501 }

	const target = requestUrl.searchParams.get('url')
	if (!target) return { ok: false, status: 400 }

	let parsed: URL
	try {
		parsed = new URL(target)
	} catch {
		return { ok: false, status: 404 }
	}
	if (!origins.includes(parsed.origin)) return { ok: false, status: 404 }

	const match = EMBED_PATH_PATTERN.exec(parsed.pathname)
	const projectId = match?.[1]
	const sceneId = match?.[2]
	if (
		!projectId ||
		!sceneId ||
		!UUID_REGEX.test(projectId) ||
		!UUID_REGEX.test(sceneId)
	) {
		return { ok: false, status: 404 }
	}

	return {
		ok: true,
		projectId,
		sceneId,
		maxWidth: positiveInteger(requestUrl.searchParams.get('maxwidth')),
		maxHeight: positiveInteger(requestUrl.searchParams.get('maxheight'))
	}
}

/** The default frame, shrunk to fit `maxWidth` and `maxHeight` at the same shape. */
export function fitOEmbedFrame(
	maxWidth: number | null,
	maxHeight: number | null
): { width: number; height: number } {
	let width = Math.min(DEFAULT_WIDTH, maxWidth ?? DEFAULT_WIDTH)
	let height = Math.round((width * DEFAULT_HEIGHT) / DEFAULT_WIDTH)
	if (maxHeight !== null && height > maxHeight) {
		height = maxHeight
		width = Math.round((height * DEFAULT_WIDTH) / DEFAULT_HEIGHT)
	}
	return { width: Math.max(1, width), height: Math.max(1, height) }
}

/** The `rich` oEmbed response for a published scene. */
export function buildOEmbedResponse(params: {
	origin: string
	projectId: string
	sceneId: string
	title: string
	maxWidth: number | null
	maxHeight: number | null
}) {
	const { width, height } = fitOEmbedFrame(params.maxWidth, params.maxHeight)
	const src = escapeHtmlAttributeValue(
		buildEmbedUrl({
			origin: params.origin,
			projectId: params.projectId,
			sceneId: params.sceneId
		})
	)
	const title = escapeHtmlAttributeValue(params.title)

	return {
		version: '1.0',
		type: 'rich',
		title: params.title,
		provider_name: PROVIDER_NAME,
		provider_url: new URL('/', params.origin).toString(),
		width,
		height,
		html: `<iframe src="${src}" width="${width}" height="${height}" title="${title}" style="border: 0;" allow="autoplay; xr-spatial-tracking" allowfullscreen></iframe>`
	}
}
