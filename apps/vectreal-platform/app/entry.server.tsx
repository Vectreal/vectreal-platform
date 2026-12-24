/**
 * By default, React Router will handle generating the HTTP Response for you.
 * You are free to delete this file if you'd like to, but if you ever want it revealed again, you can run `npx remix reveal` ✨
 * For more information, see https://reactrouter.com/explanation/special-files#entryservertsx
 */

import { PassThrough } from 'node:stream'

import { createReadableStreamFromReadable } from '@react-router/node'
import { isbot } from 'isbot'
import { renderToPipeableStream } from 'react-dom/server'
import { ServerRouter } from 'react-router'

import {
	isAnonymousCacheableRequest,
	PUBLIC_CACHE_CONTROL
} from './lib/http/cacheable-public-paths.server'
import { reportServerError } from './lib/observability/report-server-error.server'

import type { RenderToPipeableStreamOptions } from 'react-dom/server'
import type {
	ActionFunctionArgs,
	EntryContext,
	HandleErrorFunction,
	LoaderFunctionArgs,
	RouterContextProvider
} from 'react-router'

export const streamTimeout = 5_000

/*
  Not a React Router export: `server.mjs` reads it from the server build to
  keep a scheduled article's prerendered files from being served on
  production before its time. See `createServerApp` in `server-app.mjs`.
*/
export { isUnpublishedNewsPath } from './lib/news/news-manifest.server'

/*
  Also read by `server.mjs`: `createServerApp` runs every logged URL through it,
  so an embed's `?token=` never reaches the request log.
*/
export { redactUrlSecrets } from './lib/posthog/redact-url-secrets'

/*
  Also read by `server.mjs`, which starts it once listening: it tells search
  engines when an article goes live. See `news-indexnow.server.ts`.
*/
export { startIndexNowSubmissions } from './lib/news/news-indexnow.server'

/*
  And started there too: deletes the invitations nobody needs anymore. See
  `invitation-cleanup.server.ts`.
*/
export { startInvitationCleanup } from './lib/domain/invitation/invitation-cleanup.server'

function applyDefaultCacheHeaders(
	request: Request,
	responseHeaders: Headers,
	responseStatusCode: number
): void {
	if (responseHeaders.has('Cache-Control')) {
		return
	}

	if (request.method !== 'GET' || responseStatusCode !== 200) {
		responseHeaders.set('Cache-Control', 'no-store')
		return
	}

	if (isAnonymousCacheableRequest(request)) {
		responseHeaders.set('Cache-Control', PUBLIC_CACHE_CONTROL)
		responseHeaders.set('Vary', 'Accept-Encoding')
		return
	}

	responseHeaders.set('Cache-Control', 'no-store')
}

/**
 * Apply the same cache policy to single-fetch loader/action (`.data`) responses
 * that `handleRequest` applies to documents. React Router does not propagate a
 * loader's `data(payload, { headers })` onto the `.data` response, so without
 * this hook authenticated `.data` responses ship with no `Cache-Control` and
 * Cloudflare (cache=true, respect_origin) caches them by URL — serving one
 * visitor's user/org/scene data to another. Routing through the same predicate
 * keeps documents and data on a single source of truth.
 */
export function handleDataRequest(
	response: Response,
	{ request }: LoaderFunctionArgs | ActionFunctionArgs
): Response {
	applyDefaultCacheHeaders(request, response.headers, response.status)
	return response
}

/**
 * Every unhandled server-side error, in one place.
 *
 * React Router calls this for loader, action, resource-route and
 * document-render failures. It skips a thrown `Response` that carries no
 * underlying error, so a loader's deliberate 404 never arrives here. Its own
 * 404 for an unmatched URL and 405 for a missing action do arrive, because it
 * wraps an `Error` in both: `buildErrorReport` drops them by status, and the
 * site-wide `*` route means an unmatched URL rarely reaches this at all.
 *
 * Exporting this replaces React Router's built-in handler, which logged to
 * stdout and did nothing else. `reportServerError` keeps the log.
 */
export const handleError: HandleErrorFunction = (error, { request }) => {
	reportServerError(error, { request })
}

export default function handleRequest(
	request: Request,
	responseStatusCode: number,
	responseHeaders: Headers,
	routerContext: EntryContext,
	_loadContext: RouterContextProvider
) {
	return new Promise((resolve, reject) => {
		let shellRendered = false
		/*
		  A HEAD response has no body, and React Router throws away the one we
		  return: it answers HEAD with `new Response(null, ...)`, never cancels
		  ours, and the adapter's finished response means `request.signal`
		  never aborts. So nothing stopped a HEAD render. It ran to the end for
		  nobody, and under a burst of probes, any render still unfinished at
		  the timeout below was aborted and every pending boundary reached
		  `onError` as a server error with no visitor behind it. The shell
		  already settles the status and the headers, so a HEAD request stops
		  there.
		*/
		const headersOnly = request.method === 'HEAD'
		let stoppedAtShell = false
		const userAgent = request.headers.get('user-agent')

		// Ensure requests from bots and SPA Mode renders wait for all content to load before responding
		// https://react.dev/reference/react-dom/server/renderToPipeableStream#waiting-for-all-content-to-load-for-crawlers-and-static-generation
		const readyOption: keyof RenderToPipeableStreamOptions =
			(userAgent && isbot(userAgent)) || routerContext.isSpaMode
				? 'onAllReady'
				: 'onShellReady'

		const { pipe, abort } = renderToPipeableStream(
			<ServerRouter context={routerContext} url={request.url} />,
			{
				[readyOption]() {
					shellRendered = true

					responseHeaders.set('Content-Type', 'text/html')
					applyDefaultCacheHeaders(request, responseHeaders, responseStatusCode)

					if (headersOnly) {
						resolve(
							new Response(null, {
								headers: responseHeaders,
								status: responseStatusCode
							})
						)
						// Set first: `abort` reports each pending boundary synchronously.
						stoppedAtShell = true
						abort()
						return
					}

					const body = new PassThrough()
					const stream = createReadableStreamFromReadable(body)

					resolve(
						new Response(stream, {
							headers: responseHeaders,
							status: responseStatusCode
						})
					)

					pipe(body)
				},
				onShellError(error: unknown) {
					reject(error)
				},
				onError(error: unknown) {
					responseStatusCode = 500
					/*
					  Report streaming rendering errors from inside the shell. Errors
					  during initial shell rendering are left alone: those reject the
					  render, and the rejection reaches `handleError` above, so
					  reporting them here as well would double every one of them.
					  Nor is the abort that stops a HEAD render at its shell.
					*/
					if (shellRendered && !stoppedAtShell) {
						reportServerError(error, { request })
					}
				}
			}
		)

		// Abort the rendering stream after the `streamTimeout` so it has time to
		// flush down the rejected boundaries
		setTimeout(abort, streamTimeout + 1000)
	})
}
