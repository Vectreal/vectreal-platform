import {
	index,
	layout,
	prefix,
	route,
	type RouteConfig
} from '@react-router/dev/routes'

import { docsPages } from './lib/docs/docs-manifest'

/*
  Every docs page as markdown (see `page-markdown[.]md.ts`), listed from the
  docs manifest so a page that exists has a twin and one that does not cannot.
*/
const DOCS_MARKDOWN_TWIN_PATHS = docsPages.map((page) => `docs/${page.slug}.md`)

export default [
	// Health check endpoint for Docker and monitoring
	route('health', './routes/health.tsx'),

	// Crawl endpoints
	route('robots.txt', './routes/robots[.]txt.ts'),
	// oEmbed for published scenes, advertised from every embed page
	route('oembed', './routes/oembed.ts'),
	route('sitemap.xml', './routes/sitemap[.]xml.ts'),
	route('llms.txt', './routes/llms[.]txt.ts'),
	route('llms-full.txt', './routes/llms-full[.]txt.ts'),
	...DOCS_MARKDOWN_TWIN_PATHS.map((path) =>
		route(path, './routes/page-markdown[.]md.ts', {
			id: `markdown-twin:${path}`
		})
	),
	/*
	  Every article's markdown twin is this one route, never one per slug: the
	  route list reaches every visitor's browser, so a route per article would
	  name a scheduled article before its time. A param followed by a suffix is
	  not documented React Router syntax, so `news-schedule-build.spec.ts` pins
	  how the installed version matches it.
	*/
	route('news-room/:slug.md', './routes/page-markdown[.]md.ts', {
		id: 'markdown-twin:news-room'
	}),

	/// API
	route(
		'api/scenes/:sceneId/thumbnail/:assetId',
		'./routes/api/scenes.$sceneId.thumbnail.$assetId.ts'
	),
	route(
		'api/scenes/:sceneId/assets/:assetId',
		'./routes/api/scenes.$sceneId.assets.$assetId.ts'
	),
	route('api/scenes/:sceneId?', './routes/api/scenes.$sceneId.ts'),
	route('api/scene-location-options', './routes/api/scene-location-options.ts'),
	route(
		'api/dashboard/internal-pages',
		'./routes/api/dashboard.internal-pages.ts'
	),
	route('api/img-to-3d/generations', './routes/api/img-to-3d.generations.ts'),
	route(
		'api/img-to-3d/generations/:jobId',
		'./routes/api/img-to-3d.generations.$jobId.ts'
	),
	route(
		'api/img-to-3d/generations/:jobId/artifact',
		'./routes/api/img-to-3d.generations.$jobId.artifact.ts'
	),
	route('api/dashboard/mutations', './routes/api/dashboard.mutations.ts'),
	route(
		'api/projects/:projectId/api-keys',
		'./routes/api/projects.$projectId.api-keys.ts'
	),

	// Auth api
	route('auth/session', './routes/api/auth/session.ts'),
	route('auth/logout', './routes/api/auth/logout.ts'),
	route('auth/social-signin', './routes/api/auth/social-signin.ts'),
	route('auth/callback', './routes/api/auth/callback.ts'),
	route('auth/confirm', './routes/api/auth/confirm.ts'),
	route('auth/send-email', './routes/api/auth/send-email.ts'),

	// Billing api
	route('api/billing/checkout', './routes/api/billing/checkout.ts'),
	route('api/billing/portal', './routes/api/billing/portal.ts'),
	route('api/billing/webhook', './routes/api/billing/webhook.ts'),
	route('api/billing/reconcile', './routes/api/billing/reconcile.ts'),
	route('api/contact/webhook', './routes/api/contact/webhook.ts'),
	route('api/consent', './routes/api/consent.ts'),
	route('api/theme', './routes/api/theme.ts'),
	route('api/home-tour', './routes/api/home-tour.ts'),
	// Agent API: bearer tokens only, through each route's agentGate.
	// Its layout keeps every refusal in the coded envelope the SDK reads.
	layout('./routes/api/v1/layout.ts', [
		route('api/v1/me', './routes/api/v1/me.ts'),
		route('api/v1/projects', './routes/api/v1/projects.ts'),
		route(
			'api/v1/projects/:projectId/scenes',
			'./routes/api/v1/projects.$projectId.scenes.ts'
		),
		route(
			'api/v1/projects/:projectId/embed-keys',
			'./routes/api/v1/projects.$projectId.embed-keys.ts'
		),
		route(
			'api/v1/projects/:projectId/allowed-domains',
			'./routes/api/v1/projects.$projectId.allowed-domains.ts'
		),
		route(
			'api/v1/scenes/:sceneId/publication',
			'./routes/api/v1/scenes.$sceneId.publication.ts'
		),
		route(
			'api/v1/scenes/:sceneId/embed',
			'./routes/api/v1/scenes.$sceneId.embed.ts'
		),
		route(
			'api/v1/scenes/:sceneId/settings',
			'./routes/api/v1/scenes.$sceneId.settings.ts'
		),
		// Public: tells the CLI which OAuth client and redirect ports to use.
		route('api/v1/cli/client', './routes/api/v1/cli-client.ts'),
		route('api/v1/session', './routes/api/v1/session.ts'),
		route('api/v1/*', './routes/api/v1/not-found.ts')
	]),

	/// PAGES
	layout('./routes/layouts/nav-layout.tsx', [
		// sign-in, sign-up, forgot-password, and post-signup confirmation gate
		layout('./routes/layouts/signin-layout.tsx', [
			route('sign-up', './routes/signup-page/signup-page.tsx'),
			route('sign-in', './routes/signin-page/signin-page.tsx'),
			route(
				'forgot-password',
				'./routes/forgot-password-page/forgot-password.tsx'
			),
			route(
				'reset-password',
				'./routes/reset-password-page/reset-password.tsx'
			),
			route('auth/confirm-pending', './routes/confirm-pending.tsx')
		]),

		// home page - index route
		// This is the default route that will be loaded when the app starts
		index('./routes/home-page/home-page.tsx', {
			id: 'home-index'
		}),

		// For users which are authenticated, the home page is available at "/home"
		route('home', './routes/home-page/home-page.tsx', {
			id: 'home-page'
		}),

		// Pricing page
		route('pricing', './routes/pricing-page/pricing-page.tsx'),
		route('agencies', './routes/agencies-page/agencies-page.tsx'),
		route('contact', './routes/contact-page.tsx'),

		// Legal pages
		layout('./routes/layouts/mdx-layout.tsx', { id: 'legal-mdx-layout' }, [
			route('about', './routes/about-page.mdx'),
			route('changelog', './routes/changelog-page.mdx'),
			route('code-of-conduct', './routes/code-of-conduct-page.mdx'),
			route('privacy-policy', './routes/privacy-policy-page.mdx'),
			route('terms-of-service', './routes/terms-of-service-page.mdx'),
			route('imprint', './routes/imprint-page.mdx')
		]),

		// Dev-only newsroom scene contact sheet. Mounted at the top level rather
		// than under news-room/ so it can never collide with news-room/:slug.
		// Its loader 404s outside DEV, and it is absent from prerender paths and
		// the sitemap because both derive from the article manifest.
		//
		// Registered unconditionally on purpose: gating it on NODE_ENV stops
		// `react-router typegen` emitting its +types module, so the route loses
		// type safety. It compiles to its own lazy chunk that production never
		// loads, which is a better trade than an untyped route.
		route('__scenes', './routes/news-room-page/newsroom-scene-preview.tsx'),

		// Dev-only host for the normalize step; its loader 404s outside DEV,
		// registered unconditionally for the same typegen reason as __scenes.
		route('__normalize', './routes/normalize-model-page.tsx'),

		// Publisher. Nested here, rather than in its own top-level branch, so the
		// nav survives navigating into it instead of being torn down and rebuilt.
		// It suppresses the nav and the footer through routePageChrome.
		layout('./routes/layouts/publisher-layout.tsx', [
			route(
				'publisher/:sceneId?',
				'./routes/publisher-page/publisher.$sceneId.tsx'
			)
		]),

		// Format-pair converters. One indexable page per pair, paths derived from
		// the manifest in app/lib/convert/convert-pairs.ts, which also feeds the
		// prerender list, the sitemap and /llms.txt.
		//
		// The layout wraps the index too, unlike /docs where the landing page sits
		// outside it: the docs landing page is a full-width directory of a section
		// with its own hero, while /convert is the first rung of the same rail its
		// pair pages use and should carry it.
		...prefix('convert', [
			layout('./routes/layouts/convert-layout.tsx', [
				index('./routes/convert-page/convert-index.tsx'),
				route(':pair', './routes/convert-page/convert.$pair.tsx')
			])
		]),

		// News room page
		layout('./routes/layouts/news-room-layout.tsx', [
			route('news-room', './routes/news-room-page/news-room-page.tsx'),
			route(
				'news-room/:slug',
				'./routes/news-room-page/news-room-article-page.tsx'
			)
		]),

		// Docs - platform-first open-source documentation
		...prefix('docs', [
			// Docs landing page - full-width hero, outside the sidebar layout
			index('./routes/docs/index.tsx'),
			// Pages that moved when the docs split into two audiences: 301s, see `docs-moved.ts`.
			route('getting-started/first-model', './routes/docs/docs-moved.ts', {
				id: 'docs-moved-first-model'
			}),
			route('getting-started/installation', './routes/docs/docs-moved.ts', {
				id: 'docs-moved-installation'
			}),
			route('operations/deployment', './routes/docs/docs-moved.ts', {
				id: 'docs-moved-deployment'
			}),
			layout('./routes/layouts/docs-layout.tsx', [
				// Getting Started: the browser's first page
				route('getting-started', './routes/docs/getting-started/index.mdx', {
					id: 'docs-getting-started-index'
				}),
				// Guides
				...prefix('guides', [
					route('upload', './routes/docs/guides/upload.mdx'),
					route('convert', './routes/docs/guides/convert.mdx'),
					route('optimize', './routes/docs/guides/optimize.mdx'),
					route('lighting', './routes/docs/guides/lighting.mdx'),
					route('publish-embed', './routes/docs/guides/publish-embed.mdx'),
					route(
						'working-with-others',
						'./routes/docs/guides/working-with-others.mdx'
					),
					route('embed-sdk', './routes/docs/guides/embed-sdk.mdx')
				]),
				// Package Reference
				...prefix('packages', [
					route('embed', './routes/docs/packages/embed.mdx'),
					route('viewer', './routes/docs/packages/viewer.mdx'),
					route('hooks', './routes/docs/packages/hooks.mdx'),
					route('core', './routes/docs/packages/core.mdx'),
					route('sdk', './routes/docs/packages/sdk.mdx')
				]),
				// Agents and API
				...prefix('agents', [
					index('./routes/docs/agents/index.mdx', {
						id: 'docs-agents-index'
					}),
					route('cli', './routes/docs/agents/cli.mdx'),
					route('api', './routes/docs/agents/api.mdx')
				]),
				// Run It Yourself
				...prefix('self-hosting', [
					index('./routes/docs/self-hosting/index.mdx', {
						id: 'docs-self-hosting-index'
					}),
					route('installation', './routes/docs/self-hosting/installation.mdx'),
					route('deployment', './routes/docs/self-hosting/deployment.mdx')
				]),
				// Contributing
				route('contributing', './routes/docs/contributing.mdx'),
				// Docs fallback for unknown nested pages
				route('*', './routes/docs/docs-not-found.tsx')
			])
		]),

		// Everything else. Must stay: without a match React Router reports each
		// miss as an exception, see `not-found-page.tsx`.
		route('*', './routes/not-found-page.tsx')
	]),

	// First-run onboarding (standalone page, no nav layout)
	route('onboarding', './routes/onboarding-page/onboarding-page.tsx'),

	// OAuth consent for agents and the CLI (standalone page, no nav layout).
	// Supabase Auth redirects here: `[auth.oauth_server] authorization_url_path`.
	route('oauth/consent', './routes/oauth-consent-page/oauth-consent-page.tsx'),

	// Where an invitation's email leads (standalone page, no nav layout)
	route('invite/:invitationId', './routes/invite-page/invite-page.tsx'),

	// External embeds: preview API key only, never internal chrome
	layout('./routes/layouts/embed-layout.tsx', [
		route('embed/:projectId/:sceneId', './routes/embed-page/embed-scene.tsx')
	]),
	// A malformed embed URL renders inside somebody's iframe, so its 404 must
	// not fall through to the site-wide one and bring the site nav with it.
	route('embed/*', './routes/embed-page/embed-not-found.tsx'),

	// Internal preview: session only, reachable from the dashboard
	layout('./routes/layouts/preview-layout.tsx', [
		route(
			'preview/:projectId/:sceneId',
			'./routes/preview-page/preview-scene.tsx'
		)
	]),

	// Embeds published before the /embed split still point here
	route(
		'preview/fullscreen/:projectId/:sceneId/',
		'./routes/embed-page/legacy-embed-redirect.ts'
	),
	route('privacy', './routes/legal-short-link.ts', {
		id: 'privacy-short-link'
	}),
	route('terms', './routes/legal-short-link.ts', { id: 'terms-short-link' }),
	// Pages that left the product or moved, each sent permanently to the page that answers it now
	route('free-model', './routes/retired-page-redirect.ts', {
		id: 'free-model-redirect'
	}),
	route('agenturen', './routes/retired-page-redirect.ts', {
		id: 'agenturen-redirect'
	}),

	// Dashboard - each route handles its own data loading
	...prefix('dashboard', [
		layout('./routes/layouts/dashboard-layout.tsx', [
			index('./routes/dashboard-page/dashboard-page.tsx'),
			...prefix('projects', [
				route('/', './routes/dashboard-page/projects/projects.tsx', [
					route('new', './routes/dashboard-page/projects/projects-new.tsx'),
					/*
					  The same drawer, registered a second time as a child of the list.
					  Opening it from a card used to mount the project detail page
					  behind it and leave you there on close, because the only edit
					  route was nested under `:projectId`. Both entries carry an
					  explicit id so neither takes the implicit path-derived default.
					*/
					route(
						'edit/:projectId',
						'./routes/dashboard-page/projects/projects-edit.tsx',
						{ id: 'projects-list-edit' }
					),
					route(
						'people/:projectId',
						'./routes/dashboard-page/projects/projects-people.tsx',
						{ id: 'projects-list-people' }
					)
				]),
				route(':projectId', './routes/dashboard-page/projects/project.tsx', [
					route('edit', './routes/dashboard-page/projects/projects-edit.tsx', {
						id: 'project-detail-edit'
					}),
					route(
						'people',
						'./routes/dashboard-page/projects/projects-people.tsx',
						{ id: 'project-detail-people' }
					),
					route(
						'folder/:folderId',
						'./routes/dashboard-page/projects/folder.tsx'
					),
					route(':sceneId', './routes/dashboard-page/projects/scene.tsx')
				])
			]),
			route('api-keys', './routes/dashboard-page/api-keys.tsx', [
				route('new', './routes/dashboard-page/api-keys-new.tsx'),
				route(':keyId/edit', './routes/dashboard-page/api-keys-edit.tsx')
			]),
			route('organizations', './routes/dashboard-page/organizations.tsx', [
				route(
					':organizationId',
					'./routes/dashboard-page/organizations.$organizationId.tsx'
				)
			]),
			route('usage', './routes/dashboard-page/usage.tsx'),
			route('billing', './routes/dashboard-page/billing.tsx'),
			route('billing/upgrade', './routes/dashboard-page/billing-upgrade.tsx'),
			route(
				'billing/upgrade-success',
				'./routes/dashboard-page/billing-upgrade-success.tsx'
			),
			route(
				'billing/upgrade-canceled',
				'./routes/dashboard-page/billing-upgrade-canceled.tsx'
			),
			route('settings', './routes/dashboard-page/settings.tsx'),
			route('connected-agents', './routes/dashboard-page/connected-agents.tsx'),
			// Internal R&D tools, gated once in the lab layout's middleware
			...prefix('lab', [
				layout('./routes/dashboard-page/lab/lab-layout.tsx', [
					route('generations', './routes/dashboard-page/lab/generations.tsx')
				])
			])
		])
	])
] satisfies RouteConfig
