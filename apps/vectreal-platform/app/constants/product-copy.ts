/**
 * Canonical marketing copy and product claims.
 *
 * Single source of truth for all user-facing business-side strings: plan names,
 * taglines, feature labels, pricing-page copy, and format claims. This file
 * used to mirror a PRD directory; those documents were stale and have been
 * removed, so this is now the only place these strings live.
 *
 * Rule: keep every claim here checkable against code. Plan and limit shapes come
 * from ./plan-config, and the offer descriptions read its values rather than
 * restating them; the accepted format set comes from `@vctrl/core/model-formats`
 * and is read here rather than restated. Do not inline any of these strings in
 * components.
 *
 * Prices are intentionally absent: they are Stripe-managed and loaded
 * dynamically. Point users to /pricing for current rates.
 */

import { IMPORTABLE_FORMAT_LABELS } from '@vctrl/core/model-formats'

import {
	DASHBOARD_LOCALE,
	formatLimitCount,
	formatLimitValue,
	PUBLISHED_COPY_LOCALE
} from './limit-format'
import { ALL_PLANS, PLAN_ENTITLEMENTS, PLAN_LIMITS } from './plan-config'

import type { EntitlementKey, LimitKey, PaidPlan, Plan } from './plan-config'

// ---------------------------------------------------------------------------
// Platform description strings
// ---------------------------------------------------------------------------

/*
  The position these three carry, copied from the Messaging Reference (sections
  1 and 6) rather than rewritten: a company that already has 3D keeps it in one
  place and publishes it on any site it runs, with services that set it up.
  Buyer copy, so none of them describes the pipeline (upload, optimize,
  publish); that belongs in the docs. Nothing here offers to make a model from
  photos: image-to-3D is internal R&D and never claimed.
*/
export const PLATFORM_TAGLINE =
	'Keep your product models in one place and publish them on any site you run.'

/** The boilerplate: llms.txt's summary, and anywhere a paragraph describes Vectreal to a stranger. */
export const PLATFORM_SHORT_DESCRIPTION =
	"Vectreal keeps a company's product 3D in one place and publishes it on any site it runs, with services that set it up. Its viewer, embed SDK and processing core are open source."

/*
  The most-read string in the product: it is DEFAULT_DESCRIPTION and the home
  page's meta description. The headline and the one sentence, as the home page
  opens with them.
*/
export const PLATFORM_SOCIAL_DESCRIPTION =
	'Your products in 3D, everywhere. Keep your product models in one place and publish them on any site you run.'

// ---------------------------------------------------------------------------
// Supported upload formats
// ---------------------------------------------------------------------------

/**
 * Short format names for use in prose, read from the owner.
 *
 * THIS WAS THE LAST HAND-MAINTAINED STATEMENT OF THE ACCEPTED SET, and the
 * warning that used to sit here pointed the wrong way. It said "do not claim
 * support for formats not listed here", written when the risk was
 * over-claiming; by the time STL, FBX and OBJ loaded, the risk was the
 * opposite, and this array still read `['GLB', 'glTF', 'USDZ']`. It feeds the
 * sitewide meta keywords, `/llms.txt`, the home page and a schema.org
 * `featureList`, so three formats the product reads were absent from every
 * machine-readable description of it - in the same sitemap as the converter
 * pages that read them.
 *
 * Adding a format to `MODEL_FORMATS` now moves all of that with no edit here.
 */
export const SUPPORTED_FORMAT_NAMES = IMPORTABLE_FORMAT_LABELS

// ---------------------------------------------------------------------------
// Open-source packages
// Source: packages/*/README.md
// ---------------------------------------------------------------------------

export const OPEN_SOURCE_PACKAGES = [
	{
		name: '@vctrl/viewer',
		description:
			'Ready-to-use React component for rendering 3D models. Built on Three.js and React Three Fiber.',
		npm: 'https://www.npmjs.com/package/@vctrl/viewer',
		docs: 'https://vectreal.com/docs/packages/viewer'
	},
	{
		name: '@vctrl/hooks',
		description:
			'Browser-side React hooks for loading, optimizing, and exporting 3D models.',
		npm: 'https://www.npmjs.com/package/@vctrl/hooks',
		docs: 'https://vectreal.com/docs/packages/hooks'
	},
	{
		name: '@vctrl/core',
		description:
			'Isomorphic 3D model processing for Node.js and browser/Web Worker environments.',
		npm: 'https://www.npmjs.com/package/@vctrl/core',
		docs: 'https://vectreal.com/docs/packages/core'
	},
	{
		name: '@vctrl/embed',
		description:
			'Framework-agnostic JavaScript SDK for controlling Vectreal embedded 3D scenes from any web page. Includes a CDN script-tag build.',
		npm: 'https://www.npmjs.com/package/@vctrl/embed',
		docs: 'https://vectreal.com/docs/guides/embed-sdk'
	},
	{
		name: '@vctrl/sdk',
		description:
			"A typed client for Vectreal's agent API, with the zod schemas every response is parsed through.",
		npm: 'https://www.npmjs.com/package/@vctrl/sdk',
		docs: 'https://vectreal.com/docs/packages/sdk'
	},
	{
		name: '@vctrl/cli',
		description:
			'The Vectreal command line and its MCP server: sign in once, then let a terminal or an agent upload, publish and embed scenes.',
		npm: 'https://www.npmjs.com/package/@vctrl/cli',
		docs: 'https://vectreal.com/docs/agents/cli'
	}
] as const

// ---------------------------------------------------------------------------
// Feature list for schema.org WebApplication.featureList
// ---------------------------------------------------------------------------

// Shipped features only. This list is emitted as schema.org
// WebApplication.featureList, so anything here is a public claim about what the
// product does today.
//
// This list used to be the only honest surface. ./plan-config carried keys for
// features with no implementation, and this comment named six of them so they
// would stay out of here. Those keys are gone, so the exception list is empty
// and every EntitlementKey names something that exists.
//
// Two rules came out of removing them, and they pull in opposite directions:
//
//   1. A key naming a feature that does not exist is deleted.
//   2. A key naming a feature that DOES exist stays, set to what is true.
//      Several were `false` on free while the feature shipped ungated to
//      everyone - the optimization presets, the advanced parameters panel,
//      viewer customization. There the lie was the `false`, not the key, so
//      the fix is the value and deleting them would have dropped a true row.
//
// `scene_preview_private` and `data_export` were deleted under rule 1, and both
// turn on which reading you take. An authenticated owner-only preview route
// exists and a per-scene model export exists, both ungated; a shareable secret
// preview link and an organization-wide compliance export do not. On a pricing
// page those labels read as the second thing, which is why they went.
//
// The four support_* keys are the exception neither rule can decide, and they
// are kept on that basis rather than because the code backs them. Support is
// delivered by people, so no plan-aware code path is expected or present:
// contact-submission.server.ts branches on inquiry type alone, and there is one
// queue for everyone. `support_email` is true on every plan because
// contact-page.tsx already promises anyone a reply within one business day.
// `support_priority` and `support_dedicated` are true only if the business
// honors them. That is a commitment to keep, not a claim this file can check -
// which is also why the SLA hours came out of the labels.
//
// Buyer first, as the Messaging Reference orders it: one place for the 3D,
// publish once and every page follows, the sites you allow, the team. The
// pipeline (formats, optimization, the viewer, the SDK) follows for the
// readers who check it.
export const PLATFORM_FEATURE_LIST = [
	'Product 3D models in one place, sorted into projects and folders',
	'Publish a scene once and embed it on any page; republishing updates every page that shows it',
	'Embeds that show on any site, or only on the sites you list',
	'Team collaboration with role-based access',
	`Upload ${SUPPORTED_FORMAT_NAMES.join(', ')} 3D models`,
	'Automated 3D model optimization with Draco compression',
	'Maximum quality, Balanced, and Smallest optimization presets',
	'Embeddable 3D viewer via iframe, with no WebGL framework required on the embedding page',
	'Viewer customization: environment lighting, shadows, and camera presets',
	'JavaScript embed SDK for camera control, scroll interactions, and events',
	'Optional API keys to switch off the embed codes that carry them',
	'MCP server and CLI for AI agents to upload, publish and embed scenes'
] as const

/**
 * What an AI agent can do with Vectreal, for /llms.txt. True of the shipped
 * `vectreal mcp` tools and `/api/v1`: nothing an agent is granted can delete.
 */
export const AGENT_ACCESS_DESCRIPTION =
	'AI agents such as Claude Code, Cursor and VS Code can work with Vectreal through its MCP server, part of the @vctrl/cli package: upload a GLB as a scene, describe the model, change its look, publish it compressed, and get the embed snippet for a page. The user approves each agent for one organization and a set of scopes, and no scope can delete anything.'

// ---------------------------------------------------------------------------
// Plan names and per-plan copy
// ---------------------------------------------------------------------------

// Canonical display names, used wherever a plan ID maps to a human label.
export const PLAN_DISPLAY_NAMES: Record<Plan, string> = {
	free: 'Free',
	pro: 'Pro',
	business: 'Team',
	enterprise: 'Enterprise'
}

// The line under each plan's name on /pricing, from the wireframe.
export const PLAN_TAGLINES: Record<OfferedPlan, string> = {
	free: 'Try it with your own models.',
	business: 'Your 3D live on your pages, managed by your team.',
	enterprise: 'Your limits, a direct line to us.'
}

/*
  Each plan's button on /pricing.

  Team is a conversation, not a checkout, until Stripe is live in production.
  When it is, it becomes "Choose Team" and its href below goes back to null.
*/
export const PLAN_CTA: Record<OfferedPlan, string> = {
	free: 'Start free',
	business: 'Talk to us',
	enterprise: 'Talk to us'
}

// Where each plan's button goes. null = computed checkout URL.
export const PLAN_CTA_HREF: Record<OfferedPlan, string | null> = {
	free: '/sign-up',
	business: '/contact',
	enterprise: '/contact'
}

/*
  Which plan card carries the recommendation.

  Labelled "Recommended", not "Most popular". Popularity is a claim about other
  customers that nothing here measures; a recommendation is a statement Vectreal
  can actually stand behind.
*/
export const PLAN_HIGHLIGHTED: Record<OfferedPlan, boolean> = {
	free: false,
	business: true,
	enterprise: false
}

// ---------------------------------------------------------------------------
// Fallback prices displayed when Stripe gives no price.
// Keep in sync with the Stripe product configuration.
// ---------------------------------------------------------------------------

/*
  The currency the Stripe account sells the plans in, and so the currency of
  the fallbacks below. Live prices carry their own currency from Stripe, and
  Free's zero takes whichever the row is priced in (`resolvePlanCurrency`).

  It was nobody's fact. The Free card was the literal "$0", the fallback branch
  a literal "$", `resolvePlanPrice` formatted fallbacks as 'usd' and the
  schema.org offer said USD, so when the account moved to euros only the live
  figures followed and /pricing showed "$0" beside "€19".
*/
export const PLAN_PRICE_CURRENCY = 'eur'

/*
  Keyed by `PaidPlan`, not `Partial<Record<Plan, ...>>`.

  "Which plans have a self-serve price" is the same fact as "which plans
  checkout sells": Free is absent because it costs nothing and Enterprise
  because it is sales-led, which are exactly the owner's two exclusions.

  `Partial` also made the values optional, so `ANNUAL_DISCOUNT_CLAIM` below
  destructures `monthly` and `annualMonthly` off something the type says may be
  undefined. A total Record makes both halves true.

  `annual` is the yearly total, as Stripe prices it, and per month is derived
  from it the way the live price is (`resolvePlanPrice`). A per-month figure
  cannot state Team's €790 a year: it is not a whole number of euros a month,
  and multiplying a rounded one back by twelve printed a yearly total nobody
  is charged.
*/
export const PLAN_FALLBACK_PRICES: Record<
	PaidPlan,
	{ monthly: number; annual: number }
> = {
	business: { monthly: 79, annual: 790 }
}

// Trust copy displayed near checkout CTAs.
export const PAYMENT_TRUST_COPY = 'Secured by Stripe · Cancel anytime'

// ---------------------------------------------------------------------------
// Plan offer descriptions for schema.org WebApplication.offers and llms.txt
// ---------------------------------------------------------------------------

/*
  These sentences are English prose that reaches machine readers: `/llms.txt`
  renders them verbatim and they are the `description` of every schema.org
  `Offer`. Both follow `PUBLISHED_COPY_LOCALE`, which is where the reasoning
  lives. Only one interpolated number groups its digits today (Business's 2,000
  scenes), but every one of them would change numbering system outside a
  Latin-digit locale.
*/

/**
 * A plan limit, written the way published copy writes it.
 *
 * Exported because two published pages state these numbers in prose and used to
 * type them by hand: `docs/guides/upload.mdx` and the `api-keys-101` article.
 * Both are prerendered, so a plan change left them stating a number nobody
 * served, and the claims blocks that guarded them could only pin that a literal
 * existed somewhere in `plan-config.ts`, never which plan owned it.
 */
export const publishedLimit = (plan: Plan, key: LimitKey) =>
	formatLimitValue(key, PLAN_LIMITS[plan][key], PUBLISHED_COPY_LOCALE)

const count = (plan: Plan, key: LimitKey, noun: string) =>
	formatLimitCount(key, PLAN_LIMITS[plan][key], noun, PUBLISHED_COPY_LOCALE)

/*
  The sentences stay hand-written. What moves into an interpolation is a number,
  its unit, and the noun it counts, so a copy edit is still an ordinary string
  edit - #828 changed the badge line here and would change it the same way today
  - though a noun is now an argument to `count` rather than plain text.

  Enterprise is left alone deliberately. Every limit it holds is null, which
  formats as "Unlimited" or "Custom", and "Custom storage" is not a sentence -
  which is why that entry was already written differently by hand.
*/
/** Enterprise's visible floor, in euros a month: the rest is by quote. */
export const ENTERPRISE_FROM_PRICE = 390

const euros = (amount: number) =>
	`€${amount.toLocaleString(PUBLISHED_COPY_LOCALE)}`

/*
  The plans offered to a buyer: Free, what checkout sells, and Enterprise by
  quote. Pro is a `Plan` that is no longer offered, so it has no offer.
*/
export type OfferedPlan = 'free' | PaidPlan | 'enterprise'

/*
  Only limits the product enforces are named: live scenes, scenes and projects,
  seats, and storage, which every upload path checks against the bytes it
  writes (`uploadSceneAssets`).
*/
export const PLAN_OFFER_DESCRIPTIONS: Record<OfferedPlan, string> = {
	free: `${count('free', 'scenes_published_concurrent', 'live scene')}, ${count('free', 'scenes_total', 'scene').toLowerCase()}, ${count('free', 'projects_total', 'project').toLowerCase()} and ${publishedLimit('free', 'storage_bytes_total')} storage. Embed API keys and community support included. Embedded scenes carry a small Vectreal badge. No credit card required.`,
	business: `${count('business', 'scenes_published_concurrent', 'live scene')}, ${publishedLimit('business', 'storage_bytes_total')} storage, ${count('business', 'projects_total', 'project').toLowerCase()} and ${count('business', 'org_seats', 'seat').toLowerCase()} with role-based access. No Vectreal badge on embedded scenes, and priority support.`,
	enterprise: `Live scenes and storage sized to your needs, and a dedicated support channel. From ${euros(ENTERPRISE_FROM_PRICE)} a month, by quote.`
}

/** Each offered plan under its display name, for schema.org offers and `/llms.txt`. */
export const PLAN_OFFERS = (
	Object.keys(PLAN_OFFER_DESCRIPTIONS) as OfferedPlan[]
).map((plan) => ({
	plan,
	name: PLAN_DISPLAY_NAMES[plan],
	description: PLAN_OFFER_DESCRIPTIONS[plan]
}))

/** The plans offered, in ladder order: the columns a plan comparison shows. */
export const OFFERED_PLANS = PLAN_OFFERS.map(({ plan }) => plan)

// ---------------------------------------------------------------------------
// Pricing page copy
// ---------------------------------------------------------------------------

/*
  What the services cost, in euros, from the wireframe Moritz accepted on
  19 Dec. A starter project includes months of Team in the client's own
  account; until granting a plan without Stripe is built, those months are set
  by hand.
*/
export const SERVICE_PRICES = {
	starterProject: 1490,
	starterProjectTeamMonths: 3,
	customWorkPerDay: 750
} as const

/*
  What each plan's cell lists. The numbers come from PLAN_LIMITS, and only
  limits the product enforces are named: storage is left out while nothing
  enforces it.
*/
export const PLAN_CARD_POINTS: Record<OfferedPlan, readonly string[]> = {
	free: [
		count('free', 'scenes_published_concurrent', 'live scene'),
		count('free', 'projects_total', 'project'),
		'Vectreal badge on embeds'
	],
	business: [
		count('business', 'scenes_published_concurrent', 'live scene'),
		`${count('business', 'org_seats', 'seat')} with roles`,
		count('business', 'projects_total', 'project'),
		'No badge',
		'Priority support'
	],
	enterprise: ['More live scenes, set to your traffic', 'Dedicated support']
}

/*
  The rows where the offered plans differ, for the comparison under the plans.
  Everything every plan has is one line under the plan cells instead
  (`PRICING_PAGE_COPY.everyPlanIncludes`).
*/
const supportLevel = (plan: OfferedPlan) =>
	PLAN_ENTITLEMENTS[plan].support_dedicated
		? 'Dedicated'
		: PLAN_ENTITLEMENTS[plan].support_priority
			? 'Priority'
			: 'Community and email'

const byPlan = (value: (plan: OfferedPlan) => string) =>
	Object.fromEntries(
		OFFERED_PLANS.map((plan) => [plan, value(plan)])
	) as Record<OfferedPlan, string>

export const PLAN_COMPARISON_ROWS: ReadonlyArray<{
	label: string
	values: Record<OfferedPlan, string>
}> = [
	{
		label: 'Live scenes',
		values: byPlan((plan) =>
			plan === 'enterprise'
				? 'Set to your traffic'
				: publishedLimit(plan, 'scenes_published_concurrent')
		)
	},
	{
		label: 'Projects',
		values: byPlan((plan) => publishedLimit(plan, 'projects_total'))
	},
	{
		label: 'Seats and roles',
		values: byPlan((plan) =>
			PLAN_LIMITS[plan].org_seats === null
				? `${publishedLimit(plan, 'org_seats')}, no per-seat price`
				: count(plan, 'org_seats', 'seat')
		)
	},
	{
		label: 'Vectreal badge on embeds',
		values: byPlan((plan) =>
			PLAN_ENTITLEMENTS[plan].embed_branding_removal ? 'No' : 'Yes'
		)
	},
	{ label: 'Support', values: byPlan(supportLevel) }
]

/*
  What "every plan includes" names, as entitlements. `product-copy.spec.ts`
  checks every offered plan grants each one, so the line under the plans
  cannot outlive the entitlement behind it.
*/
export const EVERY_PLAN_INCLUDES: readonly EntitlementKey[] = [
	'scene_upload',
	'scene_optimize',
	'scene_publish',
	'scene_embed',
	'embed_domain_allowlist',
	'org_api_keys'
]

export const PRICING_PAGE_COPY = {
	heading: 'One platform. Services when you need them.',
	description:
		'The platform keeps your 3D live and editable. Services get you there faster.',
	platformHeading: 'The platform',
	everyPlanIncludes:
		'Every plan includes upload, optimization, publishing, embedding, domain control and API keys.',
	enterpriseFrom: 'From',
	enterpriseByQuote: 'by quote',
	servicesHeading: 'Services',
	servicesLead: 'A project gets you live. The platform keeps you live.',
	servicesCta: 'Talk to us',
	starterProject: {
		title: 'Starter project',
		price: euros(SERVICE_PRICES.starterProject),
		terms: 'once',
		body: `We bring up to five of your existing 3D models in, build a scroll section for one product page and place your scenes on your site, all in your own account. Includes ${SERVICE_PRICES.starterProjectTeamMonths} months of ${PLAN_DISPLAY_NAMES.business}.`
	},
	customWork: {
		title: 'Custom work',
		price: euros(SERVICE_PRICES.customWorkPerDay),
		terms: 'a day, quoted per project',
		body: 'Scroll sections, configurator logic and features your pages need.'
	},
	comparisonHeading: 'Where the plans differ',
	faqHeading: 'Questions people ask',
	faq: [
		{
			question: 'Do I need a project to start?',
			answer: `No. Start on ${PLAN_DISPLAY_NAMES.free} yourself, and move to ${PLAN_DISPLAY_NAMES.business} when you need more.`
		},
		{
			question: 'What happens after the included months?',
			answer: `${PLAN_DISPLAY_NAMES.business} continues at ${euros(PLAN_FALLBACK_PRICES.business.monthly)} a month, or you move to ${PLAN_DISPLAY_NAMES.free} and keep ${count('free', 'scenes_published_concurrent', 'live scene')}.`
		},
		{ question: 'Who owns the models?', answer: 'You do.' }
	]
} as const

// ---------------------------------------------------------------------------
// Docs landing page
// The page's structure is derived from `lib/docs/docs-manifest.ts`, which is
// what the sidebar reads too, so only the page's own prose lives here.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Agencies page (`/agencies`)
//
// From the Messaging Reference, section 2: agencies want one place for every
// client's 3D, and help when a client needs more; they get the platform for
// all their clients and the services under their own name. One Team plan per
// agency; partner terms are not offered, so none are named.
// ---------------------------------------------------------------------------

export const AGENCY_PAGE_COPY = {
	heading: "One place for every client's 3D.",
	description:
		"Keep your clients' product models in one place, publish them on any site they run, and bring us in when a client needs more.",
	primaryCta: 'Talk to us',
	secondaryCta: 'See pricing',
	platform: {
		heading: `All your clients on one ${PLAN_DISPLAY_NAMES.business} plan.`,
		lead: 'Each client gets a project of its own, and your team works across all of them.',
		points: [
			{
				title: 'A project per client',
				body: `Each client's scenes and folders, kept apart from the others. ${count('business', 'projects_total', 'project')} on ${PLAN_DISPLAY_NAMES.business}.`
			},
			{
				title: "Each client's own sites",
				body: "Each project lists the sites its scenes may show on, and an API key can be limited to one client's project."
			},
			{
				title: 'Your team, with roles',
				body: `${count('business', 'org_seats', 'seat')} on ${PLAN_DISPLAY_NAMES.business}, each with the access their role needs.`
			}
		]
	},
	services: {
		heading: 'Under your name, when a client needs more.',
		lead: "We bring a client's models in and build the scenes, scroll sections and features their pages need. You deliver it as your own work."
	},
	plan: {
		line: `One ${PLAN_DISPLAY_NAMES.business} plan for your agency, ${euros(PLAN_FALLBACK_PRICES.business.monthly)} a month. ${count('business', 'scenes_published_concurrent', 'live scene')}, shared across your clients.`,
		cta: 'See pricing'
	}
} as const

export const DOCS_PAGE_COPY = {
	heading: 'Docs',
	description:
		'Try the publisher with a sample model, with nothing to install and no account. Or build on the open-source packages underneath.',
	publisherCta: 'Open the publisher',
	rocketSampleCta: 'Open the rocket sample',
	quickLinksLabel: 'Elsewhere',
	openSource: {
		heading: 'Open source, down to the viewer',
		lead: 'The platform and every package are published under AGPL-3.0. Read the code, run it yourself, or send a pull request.',
		repositoryUrl: 'https://github.com/Vectreal/vectreal-platform',
		discordUrl: 'https://discord.gg/A9a3nPkZw7',
		repositoryCta: 'View on GitHub',
		discordCta: 'Join the Discord',
		contributingCta: 'How to contribute',
		packagesLabel: 'Packages',
		/** The pane under the snippet, which runs it. */
		result: {
			label: 'Result',
			run: 'Run this code',
			failed: 'It would not run in this browser. Try again'
		}
	}
} as const

// ---------------------------------------------------------------------------
// Home page
//
// Written for two readers: a company that sells physical products and wants
// them in 3D on its website, and a developer who wants the open-source
// pieces. Every capability named here ships today. Configurators do not, so
// they are not named.
// ---------------------------------------------------------------------------

/** The contact page's `topic` for a pilot: it preselects a sales inquiry and asks the pilot's questions. */
export const PILOT_CONTACT_TOPIC = 'pilot'

/** What the contact form asks when it was opened with `?topic=pilot`, the link shared with agencies. */
export const PILOT_CONTACT_PROMPT =
	'About your project: tell us what you sell, whether you have 3D or CAD files, and where the product views should live.'

/*
  The lowest plan that lets a whole team in with roles (`ALL_PLANS` is in
  ladder order), read from the entitlements rather than named, so the home
  page stops naming the wrong plan the day that moves.
*/
const TEAM_PLAN =
	ALL_PLANS.find(
		(plan) =>
			PLAN_ENTITLEMENTS[plan].org_multi_member &&
			PLAN_ENTITLEMENTS[plan].org_roles
	) ?? 'enterprise'

export const HOME_PAGE_COPY = {
	hero: {
		/** One phrase per line, set as written: the breaks are part of the headline. */
		heading: ['Your products in 3D,', 'everywhere.'],
		lead: 'Keep your product models in one place and publish them on any site you run.',
		/** Into the contact page: the page's one orange action. */
		primaryCta: 'Talk to us',
		/** Into the publisher, free and with no account. */
		secondaryCta: 'Try it free',
		/** For a visitor with no model at hand: the camera on the page, untouched, in the publisher. */
		sampleCta: 'No file at hand? Open this camera in the publisher',
		/** The fold's cue, a link to the first section below. */
		foldCue: 'Scroll'
	},
	stage: {
		/** Between the size of the file as it was made and the size on the page. */
		downTo: 'down to',
		status: {
			loading: 'Loading',
			/** The live stage could not run: the baked still stays. */
			still: 'Still image',
			live: 'Live. Drag to turn'
		}
	},
	library: {
		heading: 'Every model, in one place.',
		/** CAD is named for where the files come from: STEP and IGES are not read, so the formats are listed from the owner. */
		body: `Bring the 3D you already have, exported from CAD, Sketchfab or your configurator as ${SUPPORTED_FORMAT_NAMES.join(', ')}. Sort it into projects and folders, and from ${PLAN_DISPLAY_NAMES[TEAM_PLAN]} up, give your team the access their role needs.`,
		/** The scroll story's name for assistive tech. */
		storyLabel: 'The dashboard, screen by screen',
		/**
		 * One step per captured frame, in the capture's order, each with its name
		 * in the story's step control and the frame's description. Each line says
		 * only what its frame shows; the roles are `membershipRoleEnum`'s.
		 */
		screens: [
			{
				name: 'Projects',
				line: 'Each product line gets a project, with its scenes sorted into folders.',
				alt: 'A Vectreal project, Spring collection, listing its three folders and three scenes'
			},
			{
				name: 'Team',
				line: `From ${PLAN_DISPLAY_NAMES[TEAM_PLAN]} up, invite your colleagues and give each one a role: owner, admin or member.`,
				alt: "A Vectreal organization's members, each with a role: owner, admin or member"
			},
			{
				name: 'Scene',
				line: 'Open a scene to see it live beside its size and files.',
				alt: 'A Vectreal scene of a lounge chair, live, beside its publishing, metrics and files'
			}
		]
	},
	publish: {
		heading: 'Change it once and every page follows.',
		body: 'Embed a scene wherever you need it, from a product page to a campaign. When you publish a change, every page that shows the scene updates. You decide which domains may show it.',
		/**
		 * The demo's one control, which says what it does: a change made once,
		 * to the scene, that every page shows.
		 */
		control: 'Change the fabric, and all three pages change with it',
		/** Names the pages beside the scene for assistive tech. */
		pagesLabel: 'Three pages of a sample store that embed the scene',
		/** Each page's address bar, by the kind of page: a sample store's, named as one. */
		pages: {
			product: 'sample-store.example/products/lounge-chair',
			campaign: 'sample-store.example/autumn',
			storefront: 'sample-store.example'
		},
		/** The sample chair's two fabrics, as its scene's variants name them. */
		fabrics: {
			mango: 'Mango Velvet',
			peacock: 'Peacock Velvet'
		},
		/** Read out after each change, for a reader who cannot see the pages follow. */
		showing: 'Every page now shows'
	},
	services: {
		heading: 'We set it up with you.',
		body: 'Your first project is done with you. We bring your models in and build the scenes and scroll sections your pages need. If you need a custom feature, we build that too.',
		doors: {
			own: {
				label: 'For your own products',
				cta: 'Talk to us',
				to: '/contact'
			},
			clients: {
				label: "For your clients' stores",
				cta: 'For agencies',
				to: '/agencies'
			}
		},
		/** Names the toured scene for a screen reader when it has no name of its own. */
		tourLabel: 'A product scene toured by scrolling',
		/**
		 * The scroll story under the heading: a product page's scroll section,
		 * the kind a project builds, told in three steps beside the scene. Shop
		 * typography about the sample chair, said as a sample in the first step.
		 */
		story: {
			label: 'A sample scroll section',
			steps: [
				{
					name: 'Chair',
					title: 'Sheen Lounge Chair',
					body: 'This is a sample of the scroll sections we build with you. The text walks through the product while the scene stays in view.'
				},
				{
					name: 'Fabric',
					title: 'Mango or peacock velvet',
					body: 'Pick a fabric and the chair changes. The swatches are cut from pictures of the velvet itself.'
				},
				{
					name: 'Handover',
					title: 'Your team takes over',
					body: 'After the handover, your team changes the scene in the Publisher. Once they publish, every page that shows it updates.'
				}
			],
			/** A phone's fabric control, under stills of the scene: its name for assistive tech. */
			fabricLabel: 'Fabric',
			/** A phone scrolls through stills; this loads the scene itself, to turn by hand. */
			explore: 'Explore in 3D'
		}
	},
	sample: {
		/** The services band's stand-in scene, said plainly as a sample; its fabric switches from the story's text. */
		caption:
			"A sample scene: the Sheen Chair from Khronos's glTF sample models. Drag to turn it."
	},
	/** The band holding the pricing and developers lines, for assistive tech. */
	closingLabel: 'Pricing and developers',
	pricing: {
		line: `Start free. ${PLAN_DISPLAY_NAMES.business} for ${euros(PLAN_FALLBACK_PRICES.business.monthly)} a month. Projects from ${euros(SERVICE_PRICES.starterProject)}.`,
		cta: 'See pricing'
	},
	developers: {
		line: 'Developers: the viewer, the embed SDK and the processing core are open source.',
		cta: 'Read the docs'
	}
} as const

// ---------------------------------------------------------------------------
// Entitlement display labels
// Canonical human-readable label for each entitlement key.
// Used in: feature comparison grid, upgrade flow unlocked-features list,
//          upgrade success page, and any other entitlement-keyed UI.
// ---------------------------------------------------------------------------

export const ENTITLEMENT_DISPLAY_LABELS: Record<EntitlementKey, string> = {
	scene_upload: 'Scene upload',
	scene_optimize: 'Optimization pipeline',
	scene_publish: 'Publish to CDN',
	scene_embed: 'Embed snippet',
	optimization_preset_low: 'Balanced and Smallest presets',
	optimization_preset_high: 'Maximum quality preset',
	optimization_custom_params: 'Custom optimization parameters',
	embed_domain_allowlist: 'Only show on my sites',
	embed_branding_removal: 'Remove Vectreal branding',
	embed_viewer_customisation: 'Viewer customization',
	org_multi_member: 'Multi-member workspace',
	org_roles: 'Role-based access',
	org_api_keys: 'API keys',
	support_community: 'Community & Discord',
	support_email: 'Email support',
	support_priority: 'Priority support',
	support_dedicated: 'Dedicated support channel'
}

// ---------------------------------------------------------------------------
// Limit display config
// Keys shown on plan cards, in display order.
// ---------------------------------------------------------------------------

export const PLAN_CARD_LIMIT_KEYS: readonly LimitKey[] = [
	'storage_bytes_total',
	'scenes_total',
	'scenes_published_concurrent',
	'projects_total',
	'folders_total',
	'storage_bytes_per_scene',
	'api_keys_per_org',
	'org_seats'
]

/*
  A total record, not a partial one. Six of the twelve limits had no label, for
  two different reasons: four were claims nothing measured, and two were real
  limits nobody had got around to showing. The four are deleted and the two are
  below, so every surviving limit is one a customer can be shown, and a limit
  added without a label is now a compile error rather than a blank row.

  `folders_total` and `api_keys_per_org` are new here. Both are enforced - the
  folder limit is the oldest working one in the codebase - and neither had ever
  appeared on a plan card, so an organization could be refused a folder or a key
  it was never told it was near.
*/
export const LIMIT_DISPLAY_LABELS: Record<LimitKey, string> = {
	storage_bytes_total: 'Storage',
	scenes_total: 'Scenes',
	scenes_published_concurrent: 'Published scenes',
	projects_total: 'Projects',
	folders_total: 'Folders',
	storage_bytes_per_scene: 'Max scene size',
	api_keys_per_org: 'API keys',
	org_seats: 'Team seats'
}

// ---------------------------------------------------------------------------
// The limit notice: what was reached, and what the next plan gives.
// ---------------------------------------------------------------------------

/*
  Each limit as an amount that fits "Free includes ___." The count keys take
  their noun's plural from the value; the two byte keys read as a size. Total,
  so a new limit cannot reach the notice without its words.
*/
const LIMIT_NOTICE_AMOUNTS: Record<LimitKey, (limit: number | null) => string> =
	{
		storage_bytes_total: (v) =>
			`${formatLimitValue('storage_bytes_total', v, DASHBOARD_LOCALE)} of storage`,
		storage_bytes_per_scene: (v) =>
			`scenes up to ${formatLimitValue('storage_bytes_per_scene', v, DASHBOARD_LOCALE)}`,
		scenes_total: (v) =>
			formatLimitCount('scenes_total', v, 'scene', DASHBOARD_LOCALE),
		scenes_published_concurrent: (v) =>
			formatLimitCount(
				'scenes_published_concurrent',
				v,
				'published scene',
				DASHBOARD_LOCALE
			),
		projects_total: (v) =>
			formatLimitCount('projects_total', v, 'project', DASHBOARD_LOCALE),
		folders_total: (v) =>
			formatLimitCount('folders_total', v, 'folder', DASHBOARD_LOCALE),
		org_seats: (v) =>
			formatLimitCount('org_seats', v, 'team seat', DASHBOARD_LOCALE),
		api_keys_per_org: (v) =>
			formatLimitCount('api_keys_per_org', v, 'API key', DASHBOARD_LOCALE)
	}

// Mid-sentence, so "Unlimited projects" reads "unlimited projects".
const amountOf = (key: LimitKey, limit: number | null) =>
	LIMIT_NOTICE_AMOUNTS[key](limit).replace(/^Unlimited/, 'unlimited')

/**
 * The title and sentence of the notice shown where a limit was reached.
 *
 * `limit` is the one that refused, with any per-organization override in it,
 * so the sentence states what this organization has. The next plan's figure
 * is its published one; Enterprise has none to publish.
 */
export function describeLimitReached(input: {
	limitKey: LimitKey
	limit: number | null
	plan: Plan
	upgradeTo: Plan | null
}): { title: string; body: string } {
	const { limitKey, limit, plan, upgradeTo } = input
	const includes = `${PLAN_DISPLAY_NAMES[plan]} includes ${amountOf(limitKey, limit)}.`
	const next =
		upgradeTo === null
			? ''
			: upgradeTo === 'enterprise'
				? ' Enterprise sets your limits with you.'
				: ` ${PLAN_DISPLAY_NAMES[upgradeTo]} gives you ${amountOf(limitKey, PLAN_LIMITS[upgradeTo][limitKey])}.`

	return {
		title: `${LIMIT_DISPLAY_LABELS[limitKey]} limit reached`,
		body: includes + next
	}
}

/** The same, for somebody who does not manage the organization's billing. */
export const describeNoRoom = (ask: string) => ({
	title: 'No room left',
	body: `This organization has no room for more. ${ask}`
})

/** What they are told when it is the plan or a payment that refuses. */
export const describeNotPossible = (ask: string) =>
	`This organization cannot do that right now. ${ask}`

/** Whom they can turn to: the owners who gave a name, two at most. */
export const describeWhomToAsk = (ownerNames: readonly string[]) =>
	ownerNames.length > 0
		? `Ask ${ownerNames.slice(0, 2).join(' or ')}.`
		: 'Ask one of its owners or admins.'

/**
 * The words on the notice's one button, by what it does. `plan` is the plan
 * the action moves to; `billing` has none.
 */
export function upgradeActionLabel(
	kind: 'checkout' | 'change' | 'contact' | 'billing',
	plan: Plan | null
): string {
	const name = plan ? PLAN_DISPLAY_NAMES[plan] : ''
	switch (kind) {
		case 'checkout':
			return `Upgrade to ${name}`
		case 'change':
			return `Change to ${name}`
		case 'contact':
			return `Talk to us about ${name}`
		case 'billing':
			return 'Update payment'
	}
}

// ---------------------------------------------------------------------------
// Storage: what the quota actually measures.
// ---------------------------------------------------------------------------

/*
  The publisher reports a scene at ~4 MB while storage reports several times
  that for the same scene, and both figures are correct - they describe
  different files. Compression is applied at publish, so the editable copy a
  scene keeps is necessarily larger than the one that ships.

  Two screens describing one scene with that gap and no explanation reads as a
  bug, so the label and the tooltip below are shared by the dashboard and the
  billing page rather than written twice with different wording.
*/
export const STORAGE_USAGE_LABEL = 'Scene storage'

export const STORAGE_USAGE_HINT =
	'Counts the editable copy, the published file, its thumbnail, and any baked shadow. Visitor downloads do not count against it.'

// ---------------------------------------------------------------------------
// The entitlements worth leading with when an upgrade is described, in priority
// order. Both billing pages show the same list, through
// `getUnlockedEntitlementLabels`, and this orders it. It used to filter the
// success page's copy of that list, which is how the two pages came to promise
// different things: a key omitted here was sold before payment and absent after.
// ---------------------------------------------------------------------------

export const UPGRADE_FEATURE_HIGHLIGHT_KEYS: readonly EntitlementKey[] = [
	'embed_branding_removal',
	'org_multi_member',
	'org_roles',
	'support_priority'
]
