import { resolveDeploymentOrigin } from '../lib/deployment-origin'
import { EMBED_RATE_LIMIT } from '../lib/domain/auth/preview-api-key-auth.server'
import {
	buildOEmbedResponse,
	parseOEmbedRequest
} from '../lib/domain/embed/oembed'
import { findOEmbedSceneTitle } from '../lib/domain/embed/oembed-scene.server'
import {
	checkRateLimit,
	recordRateLimitAttempt
} from '../lib/http/rate-limit.server'
import { noStoreHeaders } from '../lib/http/response-headers.server'

import type { Route } from './+types/oembed'

/**
 * How long a consumer may keep an answer. Short, because unpublishing a scene
 * or limiting it to the owner's sites should reach Notion and Slack soon.
 */
const OEMBED_MAX_AGE_SECONDS = 300

/**
 * GET /oembed?url=<embed URL>&format=json[&maxwidth=&maxheight=]
 *
 * The oEmbed provider endpoint (https://oembed.com) for published scenes
 * that show on any site. Its address is advertised from every embed page by
 * `<link rel="alternate" type="application/json+oembed">` and a `Link`
 * header, which is how Iframely (Notion), Slack and others find it.
 *
 * Refusals answer with the status the spec gives and no body worth reading:
 * an unknown scene, an unpublished one and one limited to its owner's sites
 * are all a 404. They count against the same failure limiter the embed uses,
 * so the endpoint is not a cheaper way to probe ids.
 */
export async function loader({ request }: Route.LoaderArgs) {
	if (checkRateLimit(request, EMBED_RATE_LIMIT).limited) {
		return refusal(429)
	}

	const origin = resolveDeploymentOrigin()
	const requestUrl = new URL(request.url)
	const parsed = parseOEmbedRequest(requestUrl, [origin, requestUrl.origin])
	if (!parsed.ok) {
		recordRateLimitAttempt(request, EMBED_RATE_LIMIT)
		return refusal(parsed.status)
	}

	const title = await findOEmbedSceneTitle(parsed.projectId, parsed.sceneId)
	if (title === null) {
		recordRateLimitAttempt(request, EMBED_RATE_LIMIT)
		return refusal(404)
	}

	return Response.json(
		buildOEmbedResponse({
			origin,
			projectId: parsed.projectId,
			sceneId: parsed.sceneId,
			title,
			maxWidth: parsed.maxWidth,
			maxHeight: parsed.maxHeight
		}),
		{
			headers: {
				'Cache-Control': `public, max-age=${OEMBED_MAX_AGE_SECONDS}`,
				'X-Robots-Tag': 'noindex'
			}
		}
	)
}

function refusal(status: number) {
	return new Response(null, { status, headers: noStoreHeaders() })
}
