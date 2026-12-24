import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { DrizzleQueryError } from 'drizzle-orm/errors'
import { UNSAFE_ErrorResponseImpl as ErrorResponseImpl } from 'react-router'
import { describe, expect, it } from 'vitest'

import { CRITICAL_FLOWS, criticalFlowsForPathname } from './critical-flows'
import { buildErrorReport } from './error-report'

/**
 * What the reporting rules actually do, tested without a PostHog client.
 *
 * Note what this file does *not* contain: any of the module paths in
 * `CRITICAL_FLOWS`. `critical-path.spec.ts` decides whether a funnel module is
 * covered by searching every spec's source text for an import of it, so writing
 * one of those paths here as a string would report that module as guarded by
 * this file. Flows are referred to by id below for that reason.
 */

const REPO_ROOT = resolve(
	dirname(fileURLToPath(import.meta.url)),
	'../../../../..'
)

describe('critical flow attribution', () => {
	it('has a unique id per step', () => {
		const ids = CRITICAL_FLOWS.map((flow) => flow.id)
		expect(new Set(ids).size).toBe(ids.length)
	})

	/*
	  Every pattern is checked against the route table rather than against a
	  reviewer's memory of it. A pattern for a route that has moved matches
	  nothing and tags nothing, silently and forever, which is the failure mode
	  worth a test: it looks exactly like "no errors on the critical path".
	*/
	it('names only routes that are still registered', () => {
		const routeConfig = readFileSync(
			join(REPO_ROOT, 'apps/vectreal-platform/app/routes.tsx'),
			'utf8'
		)
		const missing = CRITICAL_FLOWS.flatMap((flow) =>
			flow.routes
				.filter((route) => !routeConfig.includes(`'${route.file}'`))
				.map((route) => `${flow.id} -> ${route.file}`)
		)
		expect(missing).toEqual([])
	})

	it.each([
		[
			'/api/scenes/abc',
			['save-scene', 'publish-scene', 'authorize-embed', 'serve-manifest']
		],
		['/api/scenes/abc/assets/xyz', ['publish-scene', 'authorize-embed']],
		['/api/scenes/abc/thumbnail/xyz', ['publish-scene']],
		['/api/projects/p1/api-keys', ['mint-api-key', 'allow-domain']],
		['/dashboard/api-keys/new', ['mint-api-key']],
		['/dashboard/projects/edit/p1', ['allow-domain']],
		['/dashboard/projects/p1/edit', ['allow-domain']],
		['/embed/p1/s1', ['authorize-embed', 'render-embed-scene']],
		['/preview/p1/s1', ['copy-snippet', 'render-embed-scene']],
		['/publisher/s1', ['serve-manifest']],
		// Off the funnel entirely. Reported, but not as a critical-path failure.
		['/pricing', []],
		['/dashboard/billing', []],
		['/news-room/some-article', []]
	])('%s belongs to %j', (pathname, expected) => {
		expect(criticalFlowsForPathname(pathname)).toEqual(expected)
	})

	/*
	  The scene page and the edit drawer are the same URL shape, and the drawer's
	  route sorts first. Without the lookaheads in the scene pattern, an error in
	  "allow the storefront domain" would be filed under "copy a snippet" - a
	  wrong attribution, which is worse than none because it is believed.
	*/
	it('does not confuse the scene page with the drawers of a project', () => {
		// The scene detail panel both offers the snippet and draws the scene, so
		// an error there is attributable to either step.
		expect(criticalFlowsForPathname('/dashboard/projects/p1/s1')).toEqual([
			'copy-snippet',
			'render-embed-scene'
		])
		expect(
			criticalFlowsForPathname('/dashboard/projects/edit/p1')
		).not.toContain('copy-snippet')
		expect(
			criticalFlowsForPathname('/dashboard/projects/p1/edit')
		).not.toContain('copy-snippet')
		expect(criticalFlowsForPathname('/dashboard/projects/people/p1')).toEqual(
			[]
		)
		expect(criticalFlowsForPathname('/dashboard/projects/p1/people')).toEqual(
			[]
		)
	})
})

describe('buildErrorReport', () => {
	const server = { source: 'server' } as const

	it('reports a thrown Error, tagged with its source', () => {
		const report = buildErrorReport(new Error('boom'), server)
		expect(report?.error.message).toBe('boom')
		expect(report?.properties.error_source).toBe('server')
	})

	it('reports a thrown string', () => {
		expect(buildErrorReport('boom', server)?.error.message).toBe('boom')
	})

	/*
	  Thrown objects are circular all the time - a DOM event, a Node error
	  holding its socket, a component's props - and `JSON.stringify` throws on
	  one. A reporter that throws while describing an exception takes out the
	  request it was reporting on, which is a worse outage than the error it was
	  called for.
	*/
	it('survives a thrown value it cannot serialize', () => {
		const circular: Record<string, unknown> = { kind: 'weird' }
		circular.self = circular

		expect(() => buildErrorReport(circular, server)).not.toThrow()
		expect(buildErrorReport(circular, server)).not.toBeNull()
	})

	/*
	  A 404 for a scene that does not exist, or a 403 for a member who may not
	  delete, is the product working. Reporting those buries the real failures
	  under routine traffic, which is how teams end up not reading the feed.
	*/
	it.each([404, 403, 429, 499])('drops a deliberate %i', (status) => {
		expect(
			buildErrorReport(
				{ status, statusText: 'No', data: null, internal: false },
				server
			)
		).toBeNull()
	})

	it('reports a 500 response, with its status', () => {
		const report = buildErrorReport(
			{ status: 500, statusText: 'Boom', data: null, internal: false },
			server
		)
		expect(report?.properties.route_status).toBe(500)
		expect(report?.error.message).toBe('500 Boom')
	})

	/*
	  React Router builds these itself, with an `Error` inside, for a request it
	  cannot route. Unwrapping that error before applying the floor reported
	  about 62,000 scanner probes for `/.env` and `/wp-content/` in September
	  2026. Built with the real class so the shape cannot drift from the router's.
	*/
	it.each([
		[404, 'Not Found', 'No route matches URL "/.env"'],
		[405, 'Method Not Allowed', 'You made a POST request to "/"']
	])(
		'drops the router’s own %i on the server, despite the error it wraps',
		(status, statusText, message) => {
			expect(
				buildErrorReport(
					new ErrorResponseImpl(status, statusText, new Error(message), true),
					server
				)
			).toBeNull()
		}
	)

	/*
	  In the browser the router only builds these from our own code: a fetcher
	  aimed at a route with no action, a form posting to a page without one.
	*/
	it('reports the router’s own 405 in the browser, as the error it wraps', () => {
		const report = buildErrorReport(
			new ErrorResponseImpl(
				405,
				'Method Not Allowed',
				new Error('You made a POST request to "/pricing"'),
				true
			),
			{ source: 'client-boundary' }
		)
		expect(report?.error.message).toBe('You made a POST request to "/pricing"')
		expect(report?.properties.route_status).toBe(405)
	})

	it('still drops a deliberate 404 in the browser', () => {
		expect(
			buildErrorReport(new ErrorResponseImpl(404, 'Not Found', null), {
				source: 'client-boundary'
			})
		).toBeNull()
	})

	it('unwraps the real error a 500 response is carrying', () => {
		const report = buildErrorReport(
			new ErrorResponseImpl(
				500,
				'Internal Server Error',
				new Error('the loader actually threw')
			),
			server
		)
		expect(report?.error.message).toBe('the loader actually threw')
		expect(report?.properties.route_status).toBe(500)
	})

	it('marks a funnel path as on the critical path', () => {
		const report = buildErrorReport(new Error('boom'), {
			source: 'server',
			pathname: '/api/scenes/abc/assets/xyz',
			method: 'GET'
		})
		expect(report?.properties.on_critical_path).toBe(true)
		expect(report?.properties.critical_flows).toContain('authorize-embed')
		expect(report?.properties.request_method).toBe('GET')
	})

	it('keeps a fallback the page survived off the critical path', () => {
		const report = buildErrorReport(new Error('map missing'), {
			source: 'client-fallback',
			pathname: '/embed/project/scene'
		})
		expect(report?.properties.on_critical_path).toBe(false)
		expect(report?.properties.error_source).toBe('client-fallback')
	})

	it('leaves a path off the funnel unmarked', () => {
		const report = buildErrorReport(new Error('boom'), {
			source: 'client-boundary',
			pathname: '/pricing'
		})
		expect(report?.properties.on_critical_path).toBe(false)
		expect(report?.properties.critical_flows).toEqual([])
	})

	/*
	  An embed authenticates by a `token` query parameter, so a live API key is in
	  the URL of every embed request - and therefore in the message of anything
	  that formats that URL into a failure, and in any stack frame naming it.
	  `posthog-js` strips those through `before_send`; `posthog-node` has no such
	  hook and serializes `message` and `stack` itself, so the only place to
	  intervene is the error handed to it. #750 already had to stop the client
	  leaking this key. An exception reporter is not allowed to put it back.
	*/
	describe('embed token redaction', () => {
		it('strips the token from the message', () => {
			const report = buildErrorReport(
				new Error('fetch failed: /embed/p/s?token=vk_live_secret&x=1'),
				server
			)
			expect(report?.error.message).not.toContain('vk_live_secret')
			expect(report?.error.message).toContain('token=redacted')
			// The rest of the URL survives, or the report is useless.
			expect(report?.error.message).toContain('/embed/p/s')
			expect(report?.error.message).toContain('x=1')
		})

		it('strips the token from the stack', () => {
			const error = new Error('boom')
			error.stack = 'Error: boom\n    at /embed/p/s?token=vk_live_secret:1:1'
			expect(buildErrorReport(error, server)?.error.stack).not.toContain(
				'vk_live_secret'
			)
		})

		it('strips the token from the reported pathname', () => {
			const report = buildErrorReport(new Error('boom'), {
				source: 'server',
				pathname: '/embed/p/s?token=vk_live_secret'
			})
			expect(String(report?.properties.pathname)).not.toContain(
				'vk_live_secret'
			)
		})

		it('does not rewrite the caller’s error in place', () => {
			const original = new Error('token=vk_live_secret')
			buildErrorReport(original, server)
			expect(original.message).toBe('token=vk_live_secret')
		})

		it('keeps name and stack, which is what PostHog groups on', () => {
			const original = new TypeError('boom')
			const report = buildErrorReport(original, server)
			expect(report?.error.name).toBe('TypeError')
			expect(report?.error.stack).toBe(original.stack)
		})
	})

	/*
	  Drizzle writes the values a query ran with into the message, and V8 copies
	  the message into the stack. Built with the real class, so a changed wording
	  fails here instead of quietly sending values again.
	*/
	describe('database values', () => {
		const query = 'insert into "users" ("name", "note") values ($1, $2)'
		const failure = () =>
			new DrizzleQueryError(
				query,
				['Lena Hoff', 'first line\n    at second line, private'],
				new Error('duplicate key')
			)
		const sent = (error: unknown) => {
			const report = buildErrorReport(error, server)
			return `${report?.error.message}\n${report?.error.stack}`
		}

		it('names the failed query without the values it ran with', () => {
			const report = buildErrorReport(failure(), server)

			expect(report?.error.message).toBe(
				`Failed query: ${query}\nparams: redacted`
			)
			expect(sent(failure())).not.toMatch(/Lena|private/)
		})

		it('keeps the stack frames', () => {
			expect(buildErrorReport(failure(), server)?.error.stack).toMatch(
				/params: redacted\n\s+at .*error-report\.spec/
			)
		})

		it('drops them from an error that quotes the first one', () => {
			const { message } = failure()
			expect(sent(new Error(`Save failed: ${message}`))).not.toMatch(
				/Lena|private/
			)
			expect(sent(`Save failed: ${message}`)).not.toMatch(/Lena|private/)
		})

		// The part of the message a caller kept, against a stack that has all of it.
		it.each([
			'Save failed',
			'Failed query',
			`Failed query: ${query}`,
			`Failed query: ${query}\nparams: Lena Hoff`
		])('drops them from a stack whose message became %j', (message) => {
			const error = failure()
			error.stack = `Error: ${error.message}\n    at save (save.ts:1:1)`
			error.message = message
			expect(sent(error)).not.toMatch(/Lena|private/)
		})

		it.each([
			['the error', { error: failure() }],
			['its message', { error: failure().message }]
		])('drops them from a thrown object that holds %s', (_what, thrown) => {
			expect(sent(thrown)).not.toMatch(/Lena|private/)
			expect(sent(thrown)).toContain('Failed query')
		})

		it('drops them from a property', () => {
			const report = buildErrorReport(new Error('boom'), {
				...server,
				properties: { reason: failure().message }
			})
			expect(JSON.stringify(report?.properties)).not.toMatch(/Lena|private/)
		})
	})
})

/*
  Single fetch is how every real submission arrives. With JavaScript running the
  sign-up form posts to `/sign-up.data`, not `/sign-up`, and `reportServerError`
  reads the pathname straight off the request - so matching the raw path tagged
  no flow at all on the one route whose only entry is a form action.
*/
describe('critical flows on single-fetch paths', () => {
	it('tags the sign-up action however the browser submitted it', () => {
		expect(criticalFlowsForPathname('/sign-up')).toContain('create-account')
		expect(criticalFlowsForPathname('/sign-up.data')).toContain(
			'create-account'
		)
	})

	/*
	  React Router appends `_.data` rather than `.data` when the path already
	  ends in a slash, and it matches routes case-insensitively - so both of
	  these serve the sign-up page and both must tag the flow.
	*/
	it('tags the `_.data` spelling a trailing slash produces', () => {
		expect(criticalFlowsForPathname('/sign-up/_.data')).toContain(
			'create-account'
		)
		expect(criticalFlowsForPathname('/sign-up/')).toContain('create-account')
	})

	it('tags a route reached with different casing', () => {
		expect(criticalFlowsForPathname('/SIGN-UP.data')).toContain(
			'create-account'
		)
	})

	it('still tags nothing for a path off the funnel', () => {
		expect(criticalFlowsForPathname('/pricing.data')).toEqual([])
	})
})
