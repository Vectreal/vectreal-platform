/**
 * Who each loader and action answers, by route module.
 *
 * `route-access.spec.ts` holds this complete: a loader or action without an
 * entry fails, and so does an entry without one. The integration spec beside
 * it calls every handler tied to a resource, as everybody it should refuse.
 *
 * Changing who may reach something means changing this file, which is the
 * point: it is the app's access list.
 */

import type { DashboardOperation } from '../app/lib/domain/dashboard/dashboard-operations'

/** An operation of the role table, or just belonging to the organization. */
export type Needs = DashboardOperation | 'membership'

export type HandlerAccess =
	/** Everybody. `why` says what makes that right. */
	| { who: 'public'; why: string }
	/** Everybody holding the credential `by` names, which is no session. */
	| { who: 'credential'; by: string }
	/** An approved agent, by the scopes `agent-api-routes.spec.ts` holds. */
	| { who: 'agent' }
	/** Anybody signed in, reaching only what is theirs, `may` for their role. */
	| { who: 'signed-in'; may?: DashboardOperation }
	/** A few internal accounts, let in by the lab's flag. */
	| { who: 'internal' }
	/** A member of the organization that owns the resource the request names. */
	| {
			who: 'member'
			of: 'project' | 'folder' | 'scene' | 'api-key' | 'organization'
			may: Needs | readonly Needs[]
	  }

/** A list where the request decides, such as a member or a visitor's preview. */
export type RouteAccess = {
	loader?: HandlerAccess | readonly HandlerAccess[]
	action?: HandlerAccess | readonly HandlerAccess[]
}

/** Everybody a handler answers; none for a handler the module has not got. */
export const audiences = (
	file: string,
	handler: 'loader' | 'action'
): readonly HandlerAccess[] => [ROUTE_ACCESS[file]?.[handler] ?? []].flat()

const PAGE: HandlerAccess = { who: 'public', why: 'a public page' }
const DEV_PAGE: HandlerAccess = {
	who: 'public',
	why: 'a page for development, which answers 404 everywhere else'
}
const FORM: HandlerAccess = {
	who: 'public',
	why: 'a form for people who are not signed in'
}
const PREFERENCE: HandlerAccess = {
	who: 'public',
	why: "a visitor's own cookie"
}
const NOT_FOUND: HandlerAccess = { who: 'public', why: 'answers only a 404' }
const EMBED: HandlerAccess = {
	who: 'credential',
	by: 'the embed key, or none where the project allows it'
}
const AGENT: HandlerAccess = { who: 'agent' }
const SIGNED_IN: HandlerAccess = { who: 'signed-in' }
const BILLING: HandlerAccess = { who: 'signed-in', may: 'billing:manage' }
const INTERNAL: HandlerAccess = { who: 'internal' }

const memberOf = (
	of: Extract<HandlerAccess, { who: 'member' }>['of'],
	may: Needs | readonly Needs[]
): HandlerAccess => ({ who: 'member', of, may })

/** By the module's path in `app`, which is how `routes.tsx` names it. */
export const ROUTE_ACCESS: Record<string, RouteAccess> = {
	// Served to machines and visitors
	'./routes/health.tsx': { loader: PAGE },
	'./routes/robots[.]txt.ts': { loader: PAGE },
	'./routes/oembed.ts': { loader: PAGE },
	'./routes/sitemap[.]xml.ts': { loader: PAGE },
	'./routes/llms[.]txt.ts': { loader: PAGE },
	'./routes/llms-full[.]txt.ts': { loader: PAGE },
	'./routes/page-markdown[.]md.ts': { loader: PAGE },
	'./routes/legal-short-link.ts': { loader: PAGE },
	'./routes/retired-page-redirect.ts': { loader: PAGE },
	'./routes/docs/docs-moved.ts': { loader: PAGE },
	'./routes/docs/docs-not-found.tsx': { loader: NOT_FOUND },
	'./routes/not-found-page.tsx': { loader: NOT_FOUND, action: NOT_FOUND },
	'./routes/pricing-page/pricing-page.tsx': { loader: PAGE },
	'./routes/contact-page.tsx': {
		loader: PAGE,
		action: { who: 'public', why: 'a form for everybody, signed in or not' }
	},
	'./routes/convert-page/convert.$pair.tsx': { loader: PAGE },
	'./routes/news-room-page/news-room-page.tsx': { loader: PAGE },
	'./routes/news-room-page/news-room-article-page.tsx': { loader: PAGE },
	'./routes/news-room-page/newsroom-scene-preview.tsx': { loader: DEV_PAGE },
	'./routes/normalize-model-page.tsx': { loader: DEV_PAGE },
	'./routes/api/consent.ts': { action: PREFERENCE },
	'./routes/api/theme.ts': { action: PREFERENCE },
	'./routes/api/home-tour.ts': { loader: PAGE },

	// Signing in and out
	'./routes/layouts/signin-layout.tsx': { loader: PAGE },
	'./routes/signup-page/signup-page.tsx': { loader: PAGE, action: FORM },
	'./routes/signin-page/signin-page.tsx': { loader: PAGE, action: FORM },
	'./routes/forgot-password-page/forgot-password.tsx': {
		loader: PAGE,
		action: FORM
	},
	'./routes/reset-password-page/reset-password.tsx': {
		loader: SIGNED_IN,
		action: SIGNED_IN
	},
	'./routes/confirm-pending.tsx': { loader: PAGE, action: FORM },
	'./routes/api/auth/session.ts': { loader: PREFERENCE },
	'./routes/api/auth/logout.ts': { loader: PREFERENCE, action: PREFERENCE },
	'./routes/api/auth/social-signin.ts': { action: FORM },
	'./routes/api/auth/callback.ts': {
		loader: { who: 'credential', by: "the sign-in provider's code" }
	},
	'./routes/api/auth/confirm.ts': {
		loader: { who: 'credential', by: "the emailed link's token" }
	},
	'./routes/api/auth/send-email.ts': {
		action: { who: 'credential', by: 'the auth hook signature' }
	},

	// Called by other services
	'./routes/api/billing/webhook.ts': {
		action: { who: 'credential', by: 'the Stripe signature' }
	},
	'./routes/api/billing/reconcile.ts': {
		action: { who: 'credential', by: 'the reconcile secret' }
	},
	'./routes/api/contact/webhook.ts': {
		action: { who: 'credential', by: 'the mail provider signature' }
	},

	// Published scenes
	'./routes/layouts/embed-layout.tsx': { loader: EMBED },
	'./routes/embed-page/embed-not-found.tsx': {
		loader: NOT_FOUND,
		action: NOT_FOUND
	},
	'./routes/embed-page/legacy-embed-redirect.ts': { loader: PAGE },

	// The agent API
	'./routes/api/v1/me.ts': { loader: AGENT },
	'./routes/api/v1/session.ts': { action: AGENT },
	'./routes/api/v1/projects.ts': { loader: AGENT, action: AGENT },
	'./routes/api/v1/projects.$projectId.scenes.ts': {
		loader: AGENT,
		action: AGENT
	},
	'./routes/api/v1/projects.$projectId.embed-keys.ts': {
		loader: AGENT,
		action: AGENT
	},
	'./routes/api/v1/projects.$projectId.allowed-domains.ts': {
		loader: AGENT,
		action: AGENT
	},
	'./routes/api/v1/scenes.$sceneId.publication.ts': { action: AGENT },
	'./routes/api/v1/scenes.$sceneId.embed.ts': { loader: AGENT },
	'./routes/api/v1/scenes.$sceneId.settings.ts': {
		loader: AGENT,
		action: AGENT
	},
	'./routes/api/v1/cli-client.ts': { loader: PAGE },
	'./routes/api/v1/not-found.ts': { loader: NOT_FOUND, action: NOT_FOUND },

	// A person's own things
	'./routes/onboarding-page/onboarding-page.tsx': {
		loader: SIGNED_IN,
		action: SIGNED_IN
	},
	'./routes/invite-page/invite-page.tsx': {
		loader: {
			who: 'public',
			why: 'says the same for every link until the invited person signs in'
		},
		action: SIGNED_IN
	},
	'./routes/oauth-consent-page/oauth-consent-page.tsx': {
		loader: SIGNED_IN,
		action: SIGNED_IN
	},
	'./routes/dashboard-page/connected-agents.tsx': {
		loader: SIGNED_IN,
		action: SIGNED_IN
	},
	'./routes/layouts/dashboard-layout.tsx': { loader: SIGNED_IN },
	'./routes/dashboard-page/dashboard-page.tsx': { loader: SIGNED_IN },
	'./routes/dashboard-page/usage.tsx': { loader: SIGNED_IN },
	'./routes/api/scene-location-options.ts': { loader: SIGNED_IN },
	'./routes/api/dashboard.internal-pages.ts': {
		loader: { who: 'public', why: 'tells everybody else that nothing is open' }
	},

	// Billing, for the organization the person owns
	'./routes/dashboard-page/billing.tsx': { loader: SIGNED_IN },
	'./routes/dashboard-page/billing-upgrade.tsx': { loader: SIGNED_IN },
	'./routes/dashboard-page/billing-upgrade-success.tsx': { loader: BILLING },
	'./routes/api/billing/checkout.ts': { action: BILLING },
	'./routes/api/billing/portal.ts': { action: BILLING },

	// Internal tools
	'./routes/dashboard-page/lab/generations.tsx': { loader: INTERNAL },
	'./routes/api/img-to-3d.generations.ts': {
		loader: INTERNAL,
		action: INTERNAL
	},
	'./routes/api/img-to-3d.generations.$jobId.ts': {
		loader: INTERNAL,
		action: INTERNAL
	},
	'./routes/api/img-to-3d.generations.$jobId.artifact.ts': {
		loader: INTERNAL,
		action: INTERNAL
	},

	// Scenes
	'./routes/layouts/publisher-layout.tsx': {
		loader: [
			{ who: 'public', why: 'opens empty, with nothing of the scene' },
			SIGNED_IN,
			memberOf('scene', 'scene:read')
		]
	},
	'./routes/layouts/preview-layout.tsx': {
		loader: memberOf('scene', 'scene:read')
	},
	'./routes/api/scenes.$sceneId.ts': {
		loader: [memberOf('scene', ['scene:read', 'project:read']), EMBED],
		action: memberOf('scene', [
			'project:read',
			'scene:read',
			'scene:create',
			'scene:update',
			'scene:move',
			'scene:delete',
			'scene:publish',
			'scene:unpublish'
		])
	},
	'./routes/api/scenes.$sceneId.assets.$assetId.ts': {
		loader: [
			memberOf('scene', 'scene:read'),
			EMBED,
			{
				who: 'credential',
				by: 'the signature of an address an embed was given'
			}
		]
	},
	'./routes/api/scenes.$sceneId.thumbnail.$assetId.ts': {
		loader: memberOf('scene', 'scene:read')
	},
	'./routes/dashboard-page/projects/scene.tsx': {
		loader: memberOf('scene', ['scene:read', 'project:read'])
	},
	'./routes/dashboard-page/projects/folder.tsx': {
		loader: memberOf('folder', 'project:read')
	},
	'./routes/api/dashboard.mutations.ts': {
		action: memberOf('project', [
			'project:read',
			'project:update',
			'project:delete',
			'scene-folder:create',
			'scene-folder:update',
			'scene-folder:move',
			'scene-folder:delete',
			'scene:update',
			'scene:move',
			'scene:delete'
		])
	},

	// Projects
	'./routes/dashboard-page/projects/projects.tsx': { loader: SIGNED_IN },
	'./routes/dashboard-page/projects/project.tsx': {
		loader: memberOf('project', 'project:read')
	},
	'./routes/dashboard-page/projects/projects-new.tsx': {
		loader: SIGNED_IN,
		action: memberOf('organization', 'project:create')
	},
	'./routes/dashboard-page/projects/projects-people.tsx': {
		loader: memberOf('project', 'project-member:manage'),
		action: memberOf('project', [
			'project-member:manage',
			'organization-member:invite'
		])
	},
	'./routes/dashboard-page/projects/projects-edit.tsx': {
		loader: memberOf('project', ['project:update', 'project:read']),
		action: memberOf('project', [
			'project:update',
			'project-embed-domains:update'
		])
	},

	// Organizations
	'./routes/dashboard-page/settings.tsx': {
		loader: SIGNED_IN,
		action: SIGNED_IN
	},
	'./routes/dashboard-page/organizations.tsx': { loader: SIGNED_IN },
	'./routes/dashboard-page/organizations.$organizationId.tsx': {
		loader: memberOf('organization', 'membership'),
		action: memberOf('organization', [
			'membership',
			'organization:update',
			'organization:hand-over',
			'organization:delete',
			'organization-member:invite',
			'organization-member:update',
			'organization-member:remove'
		])
	},

	// API keys
	'./routes/api/projects.$projectId.api-keys.ts': {
		loader: memberOf('project', ['api-key:read', 'project:read']),
		action: memberOf('project', ['api-key:create', 'project:read'])
	},
	'./routes/dashboard-page/api-keys.tsx': {
		loader: { who: 'signed-in', may: 'api-key:read' },
		action: memberOf('api-key', [
			'api-key:revoke',
			'api-key:rotate',
			'api-key:read'
		])
	},
	'./routes/dashboard-page/api-keys-new.tsx': {
		loader: { who: 'signed-in', may: 'api-key:create' },
		action: memberOf('organization', 'api-key:create')
	},
	'./routes/dashboard-page/api-keys-edit.tsx': {
		loader: memberOf('api-key', 'api-key:read'),
		action: memberOf('api-key', ['api-key:update', 'api-key:read'])
	}
}
