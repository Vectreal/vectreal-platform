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
	formatLimitCount,
	formatLimitValue,
	PUBLISHED_COPY_LOCALE
} from './limit-format'
import { ALL_PLANS, PLAN_ENTITLEMENTS, PLAN_LIMITS } from './plan-config'

import type {
	ModelIntakeFieldErrorCode,
	ModelIntakeFormErrorCode,
	ModelIntakeLocale,
	ModelIntakeProductType,
	ModelIntakeSizeField
} from '../lib/domain/model-intake/model-intake-shared'
import type { EntitlementKey, LimitKey, PaidPlan, Plan } from './plan-config'

// ---------------------------------------------------------------------------
// Platform description strings
// ---------------------------------------------------------------------------

/*
  The position these three carry, and the home page argues: companies that sell
  physical products, most of which have photos of them rather than 3D files,
  putting those products in 3D on their website, with developers as the
  second reader. Configurators are not named here, because they are built per
  pilot rather than shipped.
*/
export const PLATFORM_TAGLINE =
	'Your products in 3D on your website: from your photos or the 3D file you have, embedded on any page and managed in one place.'

export const PLATFORM_SHORT_DESCRIPTION =
	'Most brands that sell physical products have photos of them, not 3D files, so Vectreal makes models from photos as a service. The platform takes a 3D file, optimizes it for the browser, and publishes it as an embed on any website, with a dashboard for projects, scenes, team roles, API keys and allowed domains. The optimizer and format converters run in the browser with no account, and the viewer and embed SDK are open source on npm. The viewer needs no WebGL framework on the embedding page.'

/*
  The most-read string in the product: it is DEFAULT_DESCRIPTION and the home
  page's meta description. It used to stack two parallel triplets - "creating,
  sharing, and exploring" then "upload, optimize, and publish" - which is the
  rhythm rather than the content doing the work, and "exploring" named nothing
  the product does. One enumeration, of the pipeline that actually exists.
*/
export const PLATFORM_SOCIAL_DESCRIPTION =
	'Your products in 3D on your website. Bring a 3D file and embed it on any page you own, or send photos and we make the model. Open source.'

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
export const PLATFORM_FEATURE_LIST = [
	`Upload ${SUPPORTED_FORMAT_NAMES.join(', ')} 3D models`,
	'Automated 3D model optimization with Draco compression',
	'Maximum quality, Balanced, and Smallest optimization presets',
	'Embeddable 3D viewer via iframe, with no WebGL framework required on the embedding page',
	'Viewer customization: environment lighting, shadows, and camera presets',
	'JavaScript embed SDK for camera control, scroll interactions, and events',
	'Embeds that show on any site, or only on the sites you list',
	'Optional API keys to switch off the embed codes that carry them',
	'Team collaboration with role-based access',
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
	business: 'Business',
	enterprise: 'Enterprise'
}

// One-line value proposition per tier shown on pricing cards.
export const PLAN_TAGLINES: Record<Plan, string> = {
	free: 'For hobbyists and open-source projects',
	pro: 'For independent creators who need more room',
	business: 'For growing teams and agencies',
	enterprise: 'Custom limits and a dedicated support channel'
}

/*
  Primary CTA button text for each plan on the public pricing page.

  Pro and Business are a conversation, not a checkout, until Stripe is live in
  production. When it is, they go back to "Start with Pro" and "Start with
  Business", and their hrefs below back to null.
*/
export const PLAN_CTA: Record<Plan, string> = {
	free: 'Get started free',
	pro: 'Talk to us',
	business: 'Talk to us',
	enterprise: 'Contact sales'
}

// CTA link destination. null = computed checkout URL.
export const PLAN_CTA_HREF: Record<Plan, string | null> = {
	free: '/sign-up',
	pro: '/contact',
	business: '/contact',
	enterprise: '/contact'
}

/*
  Which plan card carries the recommendation.

  Labelled "Recommended", not "Most popular". Popularity is a claim about other
  customers that nothing here measures; a recommendation is a statement Vectreal
  can actually stand behind.
*/
export const PLAN_HIGHLIGHTED: Record<Plan, boolean> = {
	free: false,
	pro: true,
	business: false,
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

  `annualMonthly` is `null` for a plan with no yearly price: Stripe sells
  Business monthly only, so on the yearly toggle it shows its monthly price and
  no saving, rather than a yearly figure nobody can be charged.
*/
export const PLAN_FALLBACK_PRICES: Record<
	PaidPlan,
	{ monthly: number; annualMonthly: number | null }
> = {
	pro: { monthly: 19, annualMonthly: 14 },
	business: { monthly: 62, annualMonthly: null }
}

/*
  Annual billing toggle badge copy, derived rather than written.

  It was the string 'Save up to 20%', and the same screen computed 21% from the
  same numbers: `pricing-cards-section` derives each plan's real discount and
  renders it on the card, so Pro could read "Save 21%" beside a toggle claiming
  "up to 20%". Pro saves 21% and Business 20%, so "up to" was understating its
  own best case.

  Computed from the fallback prices, which are the documented reference for what
  a plan costs. `product-copy.spec.ts` pins the two together, so changing a price
  without the claim following fails rather than quietly contradicting a card.
*/
export const ANNUAL_DISCOUNT_CLAIM = `Save up to ${Math.max(
	...Object.values(PLAN_FALLBACK_PRICES).map(({ monthly, annualMonthly }) =>
		annualMonthly === null ? 0 : Math.round((1 - annualMonthly / monthly) * 100)
	)
)}%`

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
export const PLAN_OFFER_DESCRIPTIONS: Record<Plan, string> = {
	free: `${count('free', 'scenes_total', 'scene')}, ${publishedLimit('free', 'storage_bytes_total')} storage, ${count('free', 'scenes_published_concurrent', 'concurrent published scene')}. Embed API keys and community support included. Embedded scenes carry a small Vectreal badge. No credit card required.`,
	pro: `${count('pro', 'scenes_total', 'scene')}, ${publishedLimit('pro', 'storage_bytes_total')} storage, ${count('pro', 'scenes_published_concurrent', 'concurrent published scene')}, ${count('pro', 'projects_total', 'project')}. Removes the Vectreal badge from embedded scenes; otherwise the feature set matches Free.`,
	business: `${count('business', 'scenes_total', 'scene')}, ${publishedLimit('business', 'storage_bytes_total')} storage, ${count('business', 'scenes_published_concurrent', 'concurrent published scene')}. Adds team collaboration with role-based access (up to ${count('business', 'org_seats', 'seat')}) and priority support.`,
	enterprise:
		'Unlimited scenes, published scenes, projects and seats, with storage sized to your needs. Adds a dedicated support channel. Custom pricing via sales.'
}

// ---------------------------------------------------------------------------
// Pricing page copy
// ---------------------------------------------------------------------------

/*
  What a brand pays for models we make, in euros, as decided on 16 Nov on the
  "Offer and pricing" page (Notion): change them here and the pricing page
  follows. The pilot is five standard models plus the setup, so its price is
  derived, never typed twice.
*/
export const MADE_FOR_YOU_PRICES = {
	free: 0,
	standard: 150,
	/** A range, quoted per product. */
	artist: { from: 250, to: 400 },
	setup: 240,
	pilotModels: 5
} as const

export const PILOT_PRICE =
	MADE_FOR_YOU_PRICES.pilotModels * MADE_FOR_YOU_PRICES.standard +
	MADE_FOR_YOU_PRICES.setup

export const PRICING_PAGE_COPY = {
	heading: 'Start free. Pay when your scenes go live.',
	description:
		'Start for free and upgrade when you need more. Every plan includes the core 3D publishing workflow without hidden fees.',
	comparisonHeading: 'What each plan includes',
	comparisonDescription:
		'Every entitlement, across all four plans. Limits are per organization.',
	// The "every entitlement" claim above is pinned by product-copy.spec.ts,
	// which fails when an entitlement key is added without a row in the grid.
	/** Models we make for a brand, before the software plans: the offer the letters and the home page lead to. */
	madeForYou: {
		heading: 'Models made for you',
		lead: 'We make the 3D models and place them in your Shopify store. Start with one free model.',
		pilot: {
			label: 'Pilot',
			body: 'Five standard models, set up in your store.',
			terms:
				'Nothing up front: half when you approve the preview, half when the models are live.'
		},
		rowsLabel: 'What each part costs',
		rows: {
			free: {
				title: 'Free model',
				body: 'One product, from your 3D or CAD data, a one-minute walk-around video, or three photos of a simple product. GLB and USDZ files in two working days.'
			},
			standard: {
				title: 'Standard model',
				body: 'One product, one revision round. Up to five per delivery, in five working days.'
			},
			artist: {
				title: 'Artist model',
				body: 'A complex product, modeled by a vetted 3D artist. A preview to approve first, two revision rounds, about ten working days.',
				byQuote: 'By quote, typically'
			},
			setup: {
				title: 'Setup',
				body: "Your models in Shopify's own 3D slot, plus the 3D scene and scroll section on your product page.",
				once: 'once'
			}
		},
		cta: 'Request a free model',
		pilotCta: 'Ask about a pilot'
	},
	enterpriseHeading: 'Enterprise',
	enterpriseDescription:
		'Custom limits and a direct line to the team. Tell us what you need and we will price it.'
} as const

// ---------------------------------------------------------------------------
// Docs landing page
// The page's structure is derived from `lib/docs/docs-manifest.ts`, which is
// what the sidebar reads too, so only the page's own prose lives here.
// ---------------------------------------------------------------------------

export const DOCS_PAGE_COPY = {
	heading: 'Docs',
	description:
		'Try the publisher with a sample model, with nothing to install and no account. Or build on the open-source packages underneath.',
	publisherCta: 'Open the publisher',
	rocketSampleCta: 'Open the rocket sample',
	quickLinksLabel: 'Elsewhere'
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
	'About your project: tell us what you sell, whether you have 3D or CAD files or only photos, and where the product views should live.'

/*
  The lowest plan that lets a whole team in with roles (`ALL_PLANS` is in
  ladder order), read from the entitlements rather than named, so the home page stops naming the wrong plan
  the day that moves.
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
		heading: ['A free 3D model', 'from three photos.'],
		/**
		  The brand offer the letters make, in their words: the free model first,
		  in two working days ("in zwei Werktagen"), then the paid five. It claims
		  nothing `/free-model` does not: we look at the photos first, and the
		  model is a service we perform.
		*/
		lead: "Send us three photos of one product. If they're enough, we make the model and you have it in two working days, as GLB and USDZ files for Shopify's own 3D slot. If you like it, a paid pilot makes five products for that slot, plus a 3D scene embedded on your page.",
		/** Into the free-model intake, the same door as the offer band below. */
		primaryCta: 'Request a free model',
		/** Into the publisher, where a visitor brings their own file. */
		secondaryCta: 'Try the publisher',
		/** For a visitor with no model at hand: the camera on the page, untouched, in the publisher. */
		sampleCta: 'No file at hand? Open this camera in the publisher',
		/** The fold's cue, a link to the first section below. */
		foldCue: 'Scroll'
	},
	stage: {
		figure: 'Fig 01',
		/** The label once the live stage has taken over from the still. */
		liveView: 'Live view',
		readouts: {
			file: 'File',
			original: 'Original',
			size: 'Size',
			status: 'Status'
		},
		status: {
			loading: 'Loading',
			/** The live stage could not run: the baked still stays. */
			still: 'Still image',
			live: 'Live. Drag to turn'
		}
	},
	product: {
		/**
		  The steps themselves are the tabs below it, so the heading names where
		  they go rather than listing them a second time.
		*/
		heading: 'From your file to your product page, in three steps.',
		/** The chain's accessible name: the heading is a sentence, this names the control. */
		stepsLabel: 'The three steps',
		views: {
			prepare: {
				label: 'Prepare',
				body: `Upload ${SUPPORTED_FORMAT_NAMES.join(', ')}. Pick a preset, compare before and after, and download the result without an account.`,
				link: 'Open the optimizer'
			},
			manage: {
				label: 'Manage',
				body: `Projects, folders and scenes in one place, with API keys and allowed domains for every embed. From the ${PLAN_DISPLAY_NAMES[TEAM_PLAN]} plan up, your whole team works in it, and owners, admins and members each get the actions their role allows.`,
				link: 'Compare plans'
			},
			embed: {
				label: 'Publish',
				body: 'One snippet puts a scene on your site. Allow only the domains you own, and drive the camera from your page with the JavaScript SDK.',
				link: 'See the embed guide',
				/** The address bar of the product page the view shows the camera on: anyone's shop, not one we name. */
				pageAddress: 'your-store.example/products/camera'
			}
		}
	},
	mission: {
		/** One paragraph, in parts: the `key` ones light up in turn as it scrolls through the screen; the `highlight` one is in full ink throughout. */
		statement: [
			'Most brands that sell physical products ',
			{ key: 'have photos of them, not 3D files' },
			'. ',
			{
				highlight: 'Very few can show those products in 3D on their website'
			},
			' ',
			{
				key: 'without an agency, an enterprise platform or a plugin that keeps their data'
			},
			'. We make the model from ',
			{ key: 'the photos you already have' },
			', put it on ',
			{ key: 'a product page that loads fast' },
			', and ',
			{ key: 'we build it in public' },
			'.'
		],
		signature: 'Moritz Becker, founder'
	},
	/**
	  How the free-model offer works, in steps. It claims nothing the
	  `/free-model` page (`MODEL_INTAKE_COPY.en`) does not, so the offer cannot
	  promise what the intake does not deliver: a service we perform, never how
	  the model is made. The offer itself is the hero's, so it is not repeated
	  here: the band says what happens, then the same door.
	*/
	pilot: {
		heading: 'Your product in 3D, from three photos.',
		cta: 'Request a free model',
		stepsLabel: 'How it works',
		steps: [
			{
				title: 'Send three photos',
				body: 'Front, side and back of one product, on a plain background.'
			},
			{
				title: 'We check, then make the model',
				body: 'We tell you whether your photos will work. If they do, we make the model, check it by hand and email you GLB and USDZ files.'
			},
			{
				title: 'It goes on your product page',
				body: "Upload it to your product's own 3D slot in Shopify. Nothing to install."
			}
		],
		note: 'A model made from photos approximates your product. You see it before anything goes live.'
	},
	openSource: {
		heading: 'Open source, down to the viewer',
		lead: 'The platform and every package are published under AGPL-3.0. Read the code, run it yourself, or send a pull request.',
		repositoryUrl: 'https://github.com/Vectreal/vectreal-platform',
		discordUrl: 'https://discord.gg/A9a3nPkZw7',
		repositoryCta: 'View on GitHub',
		discordCta: 'Join the Discord',
		contributingCta: 'How to contribute',
		packagesLabel: 'Packages',
		/** The second reader's door, kept to one line under the section. */
		developers: {
			lead: 'Developer or 3D artist? The packages behind the publisher are on npm.',
			cta: 'Read the docs'
		},
		/** The pane under the snippet, which runs it. */
		result: {
			label: 'Result',
			run: 'Run this code',
			failed: 'It would not run in this browser. Try again'
		}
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

// Entitlement keys grouped for the feature comparison grid, in display order.
export const ENTITLEMENT_FEATURE_GROUPS: Array<{
	label: string
	features: Array<{ key: EntitlementKey; label: string }>
}> = [
	{
		label: 'Publishing',
		features: [
			{ key: 'scene_upload', label: ENTITLEMENT_DISPLAY_LABELS.scene_upload },
			{
				key: 'scene_optimize',
				label: ENTITLEMENT_DISPLAY_LABELS.scene_optimize
			},
			{ key: 'scene_publish', label: ENTITLEMENT_DISPLAY_LABELS.scene_publish },
			{ key: 'scene_embed', label: ENTITLEMENT_DISPLAY_LABELS.scene_embed }
		]
	},
	{
		label: 'Optimization',
		features: [
			{
				key: 'optimization_preset_low',
				label: ENTITLEMENT_DISPLAY_LABELS.optimization_preset_low
			},
			{
				key: 'optimization_preset_high',
				label: ENTITLEMENT_DISPLAY_LABELS.optimization_preset_high
			},
			{
				key: 'optimization_custom_params',
				label: ENTITLEMENT_DISPLAY_LABELS.optimization_custom_params
			}
		]
	},
	{
		label: 'Embed & Viewer',
		features: [
			{
				key: 'embed_domain_allowlist',
				label: ENTITLEMENT_DISPLAY_LABELS.embed_domain_allowlist
			},
			{
				key: 'embed_branding_removal',
				label: ENTITLEMENT_DISPLAY_LABELS.embed_branding_removal
			},
			{
				key: 'embed_viewer_customisation',
				label: ENTITLEMENT_DISPLAY_LABELS.embed_viewer_customisation
			}
		]
	},
	{
		label: 'Organization',
		features: [
			{
				key: 'org_multi_member',
				label: ENTITLEMENT_DISPLAY_LABELS.org_multi_member
			},
			{ key: 'org_roles', label: ENTITLEMENT_DISPLAY_LABELS.org_roles },
			{ key: 'org_api_keys', label: ENTITLEMENT_DISPLAY_LABELS.org_api_keys }
		]
	},
	{
		label: 'Support',
		features: [
			{
				key: 'support_community',
				label: ENTITLEMENT_DISPLAY_LABELS.support_community
			},
			{
				key: 'support_email',
				label: ENTITLEMENT_DISPLAY_LABELS.support_email
			},
			{
				key: 'support_priority',
				label: ENTITLEMENT_DISPLAY_LABELS.support_priority
			},
			{
				key: 'support_dedicated',
				label: ENTITLEMENT_DISPLAY_LABELS.support_dedicated
			}
		]
	}
]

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

// ---------------------------------------------------------------------------
// Free-model intake (`/free-model`)
//
// The single intake for the pilot sales test: a brand sends three photos of
// one product and gets one 3D model back. It describes a service we perform,
// "we make the model from your photos", never a product feature, and says
// "Shopify's own 3D slot", never "integration". German because the letters go
// to German brands; `?lang=de` picks it. Approved by Moritz before shipping;
// a German-law check of the consent and privacy lines is advised before the
// letters go out.
// ---------------------------------------------------------------------------

/** One copy per locale, so a string missing from either is a compile error. */
interface ExamplePhoto {
	view: string
	hint: string
}

interface ModelIntakeCopy {
	meta: { title: string; description: string }
	hero: {
		heading: string
		/** The one sentence on the phone's first screen, beside the turning product. Moritz's "ich", like the letters. */
		lead: string
		/** Under the lead: the brand's own data or a video, as a link, before three photos. */
		alternatives: string
		sceneLabel: string
		/** The hero's button, down to the form. */
		action: string
	}
	/** Opens the hero for a visit from one of our letters; the organization comes from the letter's code. */
	letterGreeting: (organization: string) => string
	/** Switches to the other language; the letter code and batch are kept. */
	languageLink: string
	fields: {
		name: { label: string; placeholder: string }
		email: { label: string; placeholder: string }
		company: { label: string }
		productType: {
			label: string
			placeholder: string
			options: Record<ModelIntakeProductType, string>
			otherHint: string
		}
		/** The optional link to 3D or CAD data or a video; with it, the photos are optional. */
		link: { label: string; help: string }
		photos: {
			label: string
			help: string
			/** The example photos, front to back: a view named inside its empty slot, and why under it. */
			examples: readonly [ExamplePhoto, ExamplePhoto, ExamplePhoto]
			slot: (n: number) => string
			add: string
			remove: (n: number) => string
		}
		size: {
			label: string
			parts: Record<ModelIntakeSizeField, string>
			help: string
		}
		message: { label: string; placeholder: string }
		consentFollowUp: string
		consentPhotos: string
	}
	privacyNote: (retentionDays: number) => string
	privacyLink: string
	/** Shown when bot verification cannot load; the address follows it as a link. */
	turnstileFailed: string
	submit: string
	submitting: string
	next: {
		heading: string
		steps: readonly string[]
		note: string
		retention: (retentionDays: number) => string
	}
	fieldErrors: Record<ModelIntakeFieldErrorCode, (n?: number) => string>
	formErrors: Record<ModelIntakeFormErrorCode, string>
	success: {
		heading: string
		body: (code: string) => string
		confirmationFailed: string
		again: string
	}
	confirmationEmail: {
		subject: (code: string) => string
		preview: string
		greeting: (name: string) => string
		body: string
		reference: string
		deletion: string
		signature: string
	}
}

export const MODEL_INTAKE_COPY: Record<ModelIntakeLocale, ModelIntakeCopy> = {
	en: {
		meta: {
			title: 'A free 3D model of your product - Vectreal',
			description:
				"Three photos of one product are enough. If they work for a 3D model, it comes back ready for Shopify's own 3D slot."
		},
		hero: {
			heading: 'A free 3D model of one of your products',
			lead: "Three photos of one product become a model your customers turn themselves in Shopify's own 3D slot.",
			alternatives:
				'Existing 3D or CAD data works best, such as files made for planners; otherwise a one-minute video walking once around the product. Either goes in as a link. For simple products, three photos are enough.',
			sceneLabel: 'An example product in 3D, to turn',
			action: 'Send three photos'
		},
		letterGreeting: (organization) => `Hello, ${organization}.`,
		languageLink: 'Deutsch',
		fields: {
			name: { label: 'Your name', placeholder: 'Jane Doe' },
			email: { label: 'Work email', placeholder: 'you@company.com' },
			company: { label: 'Company or brand' },
			productType: {
				label: 'What kind of product?',
				placeholder: 'Choose a product type',
				options: {
					furniture: 'Furniture and lamps',
					shoes: 'Shoes',
					bags: 'Bags and accessories',
					electronics: 'Small electronics',
					ceramics: 'Ceramics and kitchenware (no glass, enamel or cast iron)',
					other: 'Something else'
				},
				otherHint: "You'll hear first whether a model of it is possible."
			},
			link: {
				label: 'Link to 3D or CAD data, or to a video (optional)',
				help: 'A shared link is enough, such as a planner download or a cloud folder. For the video: about a minute, slowly once around the product. With a link, the photos are optional.'
			},
			photos: {
				label: 'Three photos of the product',
				help: 'Front, side and back work best, on a plain background. JPEG, PNG, WebP or HEIC, up to 15 MB each.',
				examples: [
					{ view: 'Front', hint: 'the whole product in frame' },
					{ view: 'Side', hint: 'against the same plain background' },
					{ view: 'Back', hint: "so the model doesn't have to guess it" }
				],
				slot: (n) => `Photo ${n}`,
				add: 'Add photo',
				remove: (n) => `Remove photo ${n}`
			},
			size: {
				label: 'Approximate size in cm (optional)',
				parts: { height: 'Height', width: 'Width', depth: 'Depth' },
				help: "So the model has your product's real size."
			},
			message: {
				label: 'Anything else to know? (optional)',
				placeholder: 'Colors, materials, or a link to the product page.'
			},
			consentFollowUp:
				'Vectreal may email me about this model and about a paid pilot offer. I can withdraw this at any time.',
			consentPhotos:
				"I'm allowed to share these photos or data, and Vectreal may use them to make this model."
		},
		privacyNote: (days) =>
			`Your details, photos and anything you share through a link are used only for this model and deleted ${days} days after delivery, unless you book a pilot. The model stays private unless you agree otherwise. To have everything deleted sooner, email info@vectreal.com with your reference code.`,
		privacyLink: 'Privacy policy',
		turnstileFailed:
			'Verification could not load, which is usually an extension or a network blocking it. Reload to try again, or email the photos to',
		submit: 'Send photos',
		submitting: 'Sending',
		next: {
			heading: 'What happens next',
			steps: [
				'Your photos or data are looked at first, and you hear whether a model can be made from them.',
				'If so, it arrives by email within two working days, as GLB and USDZ files, checked by hand.',
				"You upload it to your product's own 3D slot in Shopify. Nothing to install."
			],
			note: 'A model made from photos approximates your product. You see it before anything goes live, and if you like it, five products can follow as a paid pilot.',
			retention: (days) =>
				`Your details, photos and data from your link are deleted ${days} days after the model is delivered, or ${days} days after you send them if no model can be made. A booked pilot follows its own agreement.`
		},
		fieldErrors: {
			name: () => 'Please enter your name.',
			email: () => 'Please enter a valid email address.',
			company: () => 'Please enter your company or brand.',
			productType: () => 'Please choose a product type.',
			link: () => 'Please enter a valid link.',
			photosCount: () => 'Please add three photos, or give a link above.',
			photoType: (n) => `Photo ${n} isn't a JPEG, PNG, WebP or HEIC image.`,
			photoSize: (n) => `Photo ${n} is larger than 15 MB.`,
			size: () =>
				'Please enter a size between 1 and 500 cm, or leave it empty.',
			message: () => 'Please keep the message under 2,000 characters.',
			consent: () => 'Please confirm this to send your photos.'
		},
		formErrors: {
			validation: 'Please fix the highlighted fields.',
			bot: 'Bot verification failed. Please try again.',
			rateLimit:
				'Too many requests from this address. Please wait a few minutes and try again.',
			server:
				"Your request couldn't be received right now. Please write to info@vectreal.com."
		},
		success: {
			heading: 'Photos received',
			body: (code) =>
				`You'll hear back by email once your photos or data have been looked at. Your reference code is ${code}.`,
			confirmationFailed:
				"Your request arrived, but the confirmation email couldn't be sent. Keep your reference code.",
			again: 'Send another product'
		},
		confirmationEmail: {
			subject: (code) => `Your request arrived (${code})`,
			preview: 'Your request is being looked at.',
			greeting: (name) => `Hi ${name},`,
			body: "Thanks for your request. You'll hear by email whether a 3D model can be made from it. If it can, the GLB and USDZ files follow within two working days.",
			reference: 'Your reference code',
			deletion:
				'To have your photos, data and details deleted, reply to this email with your reference code.',
			signature: 'Moritz Becker, Vectreal, Hamburg'
		}
	},
	de: {
		meta: {
			title: 'Ein kostenloses 3D-Modell Ihres Produkts - Vectreal',
			description:
				'Drei Fotos eines Produkts genügen. Reichen sie für ein 3D-Modell, kommt es zurück, bereit für Shopifys eigenen 3D-Platz.'
		},
		hero: {
			heading: 'Ein kostenloses 3D-Modell eines Ihrer Produkte',
			lead: 'Aus drei Fotos eines Produkts wird ein Modell, das Ihre Kundinnen und Kunden im 3D-Platz Ihrer Shopify-Produktgalerie selbst drehen.',
			alternatives:
				'Am besten sind vorhandene 3D- oder CAD-Daten, etwa für Planer, sonst ein einminütiges Video einmal um das Produkt herum, beides als Link. Bei einfachen Produkten reichen drei Fotos.',
			sceneLabel: 'Ein Beispielprodukt in 3D, zum Drehen',
			action: 'Drei Fotos senden'
		},
		letterGreeting: (organization) => `Guten Tag, ${organization}.`,
		languageLink: 'English',
		fields: {
			name: { label: 'Ihr Name', placeholder: 'Erika Mustermann' },
			email: { label: 'Geschäftliche E-Mail', placeholder: 'sie@firma.de' },
			company: { label: 'Firma oder Marke' },
			productType: {
				label: 'Welche Art von Produkt?',
				placeholder: 'Produktart wählen',
				options: {
					furniture: 'Möbel und Leuchten',
					shoes: 'Schuhe',
					bags: 'Taschen und Accessoires',
					electronics: 'Kleine Elektronik',
					ceramics:
						'Keramik und Küchenware (kein Glas, Emaille oder Gusseisen)',
					other: 'Etwas anderes'
				},
				otherHint: 'Vorab erfahren Sie, ob sich davon ein Modell machen lässt.'
			},
			link: {
				label: 'Link zu 3D- oder CAD-Daten oder zu einem Video (optional)',
				help: 'Ein geteilter Link genügt, etwa ein Download für Planer oder ein Cloud-Ordner. Das Video: etwa eine Minute, langsam einmal um das Produkt herum. Mit Link sind die Fotos optional.'
			},
			photos: {
				label: 'Drei Fotos des Produkts',
				help: 'Am besten von vorne, von der Seite und von hinten, vor einem ruhigen Hintergrund. JPEG, PNG, WebP oder HEIC, bis zu 15 MB pro Foto.',
				examples: [
					{ view: 'Von vorn', hint: 'das ganze Produkt im Bild' },
					{ view: 'Von der Seite', hint: 'vor demselben ruhigen Hintergrund' },
					{
						view: 'Von hinten',
						hint: 'damit das Modell die Rückseite nicht raten muss'
					}
				],
				slot: (n) => `Foto ${n}`,
				add: 'Foto hinzufügen',
				remove: (n) => `Foto ${n} entfernen`
			},
			size: {
				label: 'Ungefähre Maße in cm (optional)',
				parts: { height: 'Höhe', width: 'Breite', depth: 'Tiefe' },
				help: 'Damit das Modell die echte Größe Ihres Produkts hat.'
			},
			message: {
				label: 'Noch etwas Wichtiges? (optional)',
				placeholder: 'Farben, Materialien oder ein Link zur Produktseite.'
			},
			consentFollowUp:
				'Vectreal darf mir zu diesem Modell und zu einem kostenpflichtigen Pilotangebot E-Mails senden. Ich kann das jederzeit widerrufen.',
			consentPhotos:
				'Ich darf diese Fotos oder Daten weitergeben, und Vectreal darf sie verwenden, um dieses Modell zu erstellen.'
		},
		privacyNote: (days) =>
			`Ihre Angaben, Fotos und alles, was Sie über einen Link teilen, werden nur für dieses Modell verwendet und ${days} Tage nach der Lieferung gelöscht, sofern Sie keinen Pilot buchen. Das Modell bleibt privat, wenn Sie nichts anderes vereinbaren. Für eine frühere Löschung schreiben Sie mit Ihrer Referenznummer an info@vectreal.com.`,
		privacyLink: 'Datenschutzerklärung',
		turnstileFailed:
			'Die Prüfung konnte nicht geladen werden, meist weil eine Erweiterung oder das Netzwerk sie blockiert. Laden Sie die Seite neu oder senden Sie die Fotos an',
		submit: 'Fotos senden',
		submitting: 'Wird gesendet',
		next: {
			heading: 'So geht es weiter',
			steps: [
				'Ihre Fotos oder Daten werden zuerst angesehen, und Sie erfahren, ob sich daraus ein Modell machen lässt.',
				'Wenn ja, kommt es in zwei Werktagen per E-Mail, als GLB- und USDZ-Datei und von Hand geprüft.',
				'Sie laden es in den 3D-Platz Ihres Produkts in Shopify, ohne App.'
			],
			note: 'Ein Modell aus Fotos bildet Ihr Produkt nach. Sie sehen es, bevor etwas live geht, und gefällt es Ihnen, können fünf Produkte als bezahlter Pilot folgen.',
			retention: (days) =>
				`Ihre Angaben, Fotos und Daten aus Ihrem Link werden ${days} Tage nach der Lieferung des Modells gelöscht, oder ${days} Tage nach dem Senden, wenn sich keines machen lässt. Für einen gebuchten Pilot gilt dessen eigene Vereinbarung.`
		},
		fieldErrors: {
			name: () => 'Bitte geben Sie Ihren Namen ein.',
			email: () => 'Bitte geben Sie eine gültige E-Mail-Adresse ein.',
			company: () => 'Bitte geben Sie Ihre Firma oder Marke ein.',
			productType: () => 'Bitte wählen Sie eine Produktart.',
			link: () => 'Bitte geben Sie einen gültigen Link ein.',
			photosCount: () =>
				'Bitte fügen Sie drei Fotos hinzu oder geben Sie oben einen Link an.',
			photoType: (n) => `Foto ${n} ist kein JPEG-, PNG-, WebP- oder HEIC-Bild.`,
			photoSize: (n) => `Foto ${n} ist größer als 15 MB.`,
			size: () =>
				'Bitte geben Sie eine Größe zwischen 1 und 500 cm ein oder lassen Sie das Feld leer.',
			message: () => 'Bitte halten Sie die Nachricht unter 2.000 Zeichen.',
			consent: () => 'Bitte bestätigen Sie dies, um Ihre Fotos zu senden.'
		},
		formErrors: {
			validation: 'Bitte korrigieren Sie die markierten Felder.',
			bot: 'Die Bot-Prüfung ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
			rateLimit:
				'Zu viele Anfragen von dieser Adresse. Bitte warten Sie einige Minuten und versuchen Sie es erneut.',
			server:
				'Ihre Anfrage konnte gerade nicht empfangen werden. Bitte schreiben Sie an info@vectreal.com.'
		},
		success: {
			heading: 'Fotos erhalten',
			body: (code) =>
				`Nach einem Blick auf Ihre Fotos oder Daten bekommen Sie eine E-Mail. Ihre Referenznummer lautet ${code}.`,
			confirmationFailed:
				'Ihre Anfrage ist angekommen, aber die Bestätigung per E-Mail ging nicht raus. Bitte notieren Sie Ihre Referenznummer.',
			again: 'Weiteres Produkt senden'
		},
		confirmationEmail: {
			subject: (code) => `Ihre Anfrage ist angekommen (${code})`,
			preview: 'Ihre Anfrage wird angesehen.',
			greeting: (name) => `Guten Tag ${name},`,
			body: 'vielen Dank für Ihre Anfrage. Per E-Mail erfahren Sie, ob sich daraus ein 3D-Modell machen lässt. Wenn ja, kommen die GLB- und USDZ-Datei in zwei Werktagen.',
			reference: 'Ihre Referenznummer',
			deletion:
				'Sollen Ihre Fotos, Daten und Angaben gelöscht werden, antworten Sie auf diese E-Mail mit Ihrer Referenznummer.',
			signature: 'Moritz Becker, Vectreal, Hamburg'
		}
	}
}
