import { markdownTwinPath } from '../../markdown/markdown-twin'
import { SITE_URL } from '../../seo'

import type { AiHandoffKind } from '../../ai-handoff/ai-handoff-targets'

/**
 * CDN URL for the `@vctrl/embed` script-tag build used by the generated SDK
 * snippet.
 *
 * This used to point at `cdn.vectreal.com`, a host that has never existed - no
 * DNS record for it is provisioned in `terraform/cloudflare.tf` and nothing
 * uploads build output to a CDN. The script-tag build only ever ships inside
 * the npm tarball, so the snippet serves it from an npm CDN instead.
 *
 * Deliberately unversioned: unpkg resolves the bare specifier to the latest
 * published version, so there is no version here to drift out of step with
 * `packages/embed/package.json`.
 */
export const EMBED_SDK_CDN_URL =
	'https://unpkg.com/@vctrl/embed/vectreal-embed.umd.js'

/**
 * The embedding guide, which is where the detail this panel used to inline
 * lives now.
 *
 * A path rather than a literal at the call site, so `embed-snippet.spec.ts` can
 * check it against `docsPages` - a link into the docs that no longer resolves is
 * invisible from the panel it is rendered in.
 */
export const EMBED_DOCS_PATH = '/docs/guides/publish-embed'

/*
  A working panel explains itself; this module is what is left when it cannot.

  The panel used to declare 757 characters of prose and render 415 of them with
  nothing wrong, because it was built around pasting a key: two hint lines
  saying which of two controls filled the field, a notice for the empty field, a
  warning for a mismatched one, and a caption under every group. The key is
  selected now, so the happy path renders none of these - every string below is
  conditional on a state the user needs told about.

  `embed-snippet.spec.ts` caps each one at 80 characters, with a named
  exemption map for the notices that are read once in place. It caps every
  string rather than the ones whose names end in `Help`: a cap a rename can
  escape is not a cap.
*/
export const EMBED_COPY = {
	unavailableUntilSaved:
		'Embedding is unavailable until this scene is saved and linked to a project.',
	accessTitle: 'Access',
	keyLabel: 'API key',
	keyPickerPlaceholder: 'Select a key',
	/*
	  Said once, above the picker, rather than once per row. Reaching this state
	  means every row is suffixed with the reason it cannot be used, so repeating
	  those reasons in a sentence adds nothing the list is not already showing.
	*/
	keyNoneUsable: 'No key here can build a snippet yet.',
	keyRevokedSuffix: 'revoked',
	keyExpiredSuffix: 'expired',
	/*
	  Not "rotate to fix". Rotation is refused for a revoked or expired key -
	  `rotateApiKey` throws unless the key is active - so this suffix belongs to
	  the third case only: a live key whose stored value cannot be read back.
	*/
	keyRotateSuffix: 'rotate to use',
	createKey: 'Create a key',
	createKeyPending: 'Creating...',
	/*
	  The whole message, not a prefix on the server's.

	  This briefly rendered `createError` alone, on the reasoning that the route
	  already returns a sentence. It does not: that string is only the fallback
	  for a non-`Error` throw, and every realistic failure is an `Error`, so
	  `error.message` went straight to the user - "database is down" from the
	  route's own spec, or the name of an organization they cannot see.
	*/
	createKeyFailure: 'Could not create an API key. Try again in a moment.',
	retry: 'Try again',
	retryPending: 'Trying...',
	allowedDomainsLabel: 'Allowed domains',
	allowedDomainsEmpty:
		'Only shows on your sites, and none are listed yet, so every other site is refused. Add the site you are embedding on in project settings before you ship.',
	embedAnywhere: 'Shows on any site. Project settings can keep it to your own.',
	embedOnlyListed: 'Only shows on these sites.',
	useKeyLabel: 'Use an API key',
	useKeyDescription:
		'For an embed code you can switch off on its own by revoking its key.',
	allowedDomainsLoading: 'Loading the allowed domains...',
	allowedDomainsUnavailable:
		'The allowed domains could not be loaded. Try again from the key picker.',
	editProject: 'Project settings',
	docsLink: 'Embedding guide',
	embedCodeLabel: 'Embed Code',
	copyEmbedCode: 'Copy embed code',
	copyHtml: 'Copy HTML',
	copySdk: 'Copy SDK',
	copyUrl: 'Copy URL',
	copyOptions: 'Copy options',
	copied: 'Copied',
	copyHtmlSuccess: 'HTML snippet copied.',
	copyHtmlFailure: 'Failed to copy the HTML snippet.',
	copySdkSuccess: 'SDK snippet copied.',
	copySdkFailure: 'Failed to copy SDK snippet.',
	copyUrlSuccess: 'Embed URL copied.',
	copyUrlFailure: 'Failed to copy embed URL.',
	clipboardUnavailable: 'Clipboard is not available in this browser.',
	testEmbedUrl: 'Test embed URL',
	openLiveScene: 'Open the live scene',
	tabHtml: 'HTML',
	tabSdk: 'SDK',
	tabUrl: 'URL',
	copyAgentPrompt: 'Copy a prompt for your coding agent',
	copyAgentPromptSuccess: 'Prompt copied. Paste it into your coding agent.',
	copyAgentPromptFailure: 'Failed to copy the prompt.',
	copyForAgent: 'Copy for your agent',
	/*
	  Where a live scene shows, in the words the Publisher's live block says
	  it. Each one states only what the embed route enforces: nothing lists a
	  scene (no gallery, `/embed` is noindex and out of the sitemap), and
	  whoever has the URL can load it wherever the project's domain rule lets
	  them (`embed-access-policy.ts`).
	*/
	visibilityAnySite:
		'Unlisted. Anyone with this code can view it, on any site.',
	visibilityListedSites: 'Unlisted. Shows only on your listed sites.',
	visibilityNoSites:
		'Unlisted. Shows on no site until you list one in project settings.'
} as const

/**
 * The three ways to take the same embed away: one artifact and three views of
 * it, for every surface that offers it. The URL first, one line to read where
 * the markup is a page.
 */
export const EMBED_FORMATS = [
	{
		id: 'url',
		tab: EMBED_COPY.tabUrl,
		copy: EMBED_COPY.copyUrl,
		success: EMBED_COPY.copyUrlSuccess,
		failure: EMBED_COPY.copyUrlFailure
	},
	{
		id: 'html',
		tab: EMBED_COPY.tabHtml,
		copy: EMBED_COPY.copyHtml,
		success: EMBED_COPY.copyHtmlSuccess,
		failure: EMBED_COPY.copyHtmlFailure
	},
	{
		id: 'sdk',
		tab: EMBED_COPY.tabSdk,
		copy: EMBED_COPY.copySdk,
		success: EMBED_COPY.copySdkSuccess,
		failure: EMBED_COPY.copySdkFailure
	}
] as const

export type EmbedFormat = (typeof EMBED_FORMATS)[number]
export type EmbedFormatId = EmbedFormat['id']

type EmbedSnippetOptions = {
	src: string
	width?: string
	height?: string
}

const DEFAULT_WIDTH = '100%'
const DEFAULT_HEIGHT = '400px'

/** Marks the wrapper so the rule below can find it, and only it. */
const EMBED_WRAPPER_CLASS = 'vctrl-embed'

/**
 * The one rule the snippet needs that an inline style cannot express.
 *
 * `width: 100%` on the wrapper only resolves against a parent with a definite
 * width, and the snippet does not own its parent. Shopify's Horizon renders a
 * Custom Liquid *block* into a `<div>` with no attributes at all. Where the
 * merchant has set that section's direction to Horizontal - `row` is the
 * option, `column` the default - that `<div>` is a row flex item, and a flex
 * item sizes to its content. The only content-derived width an iframe has is
 * the 300px every iframe defaults to, so the scene renders 300px wide inside a
 * full-width section. (Horizon's Custom Liquid *section* is a different
 * element, carrying a class and an inline style, and never had this problem.)
 *
 * Only that parent can fix it, and only a stylesheet can reach a parent, which
 * is why this is a `<style>` element rather than one more attribute.
 *
 * Two things keep a rule aimed at an element we do not own from doing harm.
 *
 * `@layer` puts it in an anonymous cascade layer, which loses to every
 * unlayered declaration on the page regardless of specificity. Measured, a
 * theme's own `.row > div { flex: 0 0 220px }` keeps its 220px, so the rule
 * applies only where the theme said nothing. The gap is a theme rule inside its
 * own named layer, since ours is declared later and wins; Horizon's layered
 * sizing targets classed elements, which the selector below skips anyway.
 *
 * `div:not([class]):not([style])` skips any wrapper the theme marked up itself.
 * Both filters fail closed - the embed stays 300px, which is visible and
 * documented, rather than quietly resizing part of somebody's page. So does a
 * host interposing another element, which defeats the child combinator.
 *
 * `flex-grow` alone: growing never reaches the automatic minimum, so the
 * `min-width: 0` this once carried did nothing for the bug while changing grid
 * items, where `min-width` is not initially `0`.
 *
 * Measured in a 900px container, parent width before and after: a bare parent
 * in a row 300 to 900, or 300 to 800 beside a 100px sibling. A theme-sized
 * parent, a column at content height, a grid track and a block parent are all
 * unchanged. The residual is that `flex-grow` acts on the main axis, so a
 * column parent with a definite height grows in HEIGHT instead - 400 to 500 in
 * a 600px shell beside a 100px sibling, 400 to 600 alone. Horizon is in scope:
 * `layout-panel-flex` sets `height: 100%` and only the row direction resets it
 * to `auto`, so a column panel keeps that height at every viewport width. A
 * column also only escapes the width collapse through the default
 * `align-items: stretch`; under `flex-start` or `center` the parent is 300px
 * wide and this rule cannot help, the width being the cross axis there.
 *
 * Nothing here is interpolated, deliberately. `width` and `height` stay in the
 * `style` attribute below, where `escapeHtmlAttributeValue` is the correct
 * escaper; `<style>` is a raw-text element and needs a different one, so no
 * caller-controlled value may reach it.
 *
 * A browser without `:has()` or `@layer` drops the rule and renders what it
 * rendered before.
 */
const EMBED_PARENT_FIX = `<style>
  /* Lets the embed fill a bare flex parent, such as a Shopify Custom Liquid block. */
  @layer { div:not([class]):not([style]):has(> .${EMBED_WRAPPER_CLASS}) { flex-grow: 1; } }
</style>`

/** External embed target. Token-authenticated, never renders internal chrome. */
export function buildEmbedPath(params: {
	projectId: string
	sceneId: string
}): string {
	return `/embed/${params.projectId}/${params.sceneId}`
}

/** Internal preview target. Session-authenticated, reachable from the dashboard. */
export function buildInternalPreviewPath(params: {
	projectId: string
	sceneId: string
}): string {
	return `/preview/${params.projectId}/${params.sceneId}`
}

/**
 * The embed URL a visitor loads, with the token when one is given.
 *
 * Built through `URLSearchParams` rather than string concatenation so the token
 * is percent-encoded. The panel used to emit a literal `YOUR_PREVIEW_API_KEY`
 * for the user to substitute by hand inside an HTML attribute, and the obvious
 * substitution - pasting a quoted key - closed the attribute early:
 *
 *     src="https://vectreal.com/embed/p/s?token="vctrl_abc"   style="..."
 *
 * The browser then requested `?token=`, and an empty token is a 404. Nothing
 * about that failure points at the quoting, which is why the placeholder is
 * gone and the real token is interpolated here instead.
 */
export function buildEmbedUrl(params: {
	origin: string
	projectId: string
	sceneId: string
	token?: string
}): string {
	const url = new URL(
		buildEmbedPath({ projectId: params.projectId, sceneId: params.sceneId }),
		params.origin
	)

	const token = params.token?.trim()
	if (token) {
		url.searchParams.set('token', token)
	}

	return url.toString()
}

/**
 * Escapes a value for interpolation into a quoted HTML attribute.
 *
 * `&` has to go first, or the escapes emitted below get double-escaped. Both
 * quote characters are covered so the result is safe in either quoting style
 * rather than only in the one the snippet builders happen to use today.
 *
 * A multi-parameter embed URL is the case that needs this: `URLSearchParams`
 * percent-encodes the values but joins them with a bare `&`, which is invalid
 * inside an attribute and silently truncates the URL in strict parsers.
 */
export function escapeHtmlAttributeValue(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;')
}

/**
 * Every value either builder interpolates, escaped.
 *
 * `width` and `height` are builder options that default to the box below; the
 * panel no longer offers fields for them, because the values are visible and
 * editable in the snippet it hands over. They still land in a quoted `style`
 * attribute, so a value ending in a quote breaks out of it exactly the way the
 * old `?token=` placeholder broke out of `src`, and any caller that passes one
 * gets the same escaping. Escaping rather than validating: the goal is a
 * snippet that parses, not a policy about which CSS lengths are allowed, which
 * would silently discard `calc(...)`.
 */
function escapeSnippetValues(options: EmbedSnippetOptions): {
	width: string
	height: string
	src: string
} {
	return {
		width: escapeHtmlAttributeValue(options.width?.trim() || DEFAULT_WIDTH),
		height: escapeHtmlAttributeValue(options.height?.trim() || DEFAULT_HEIGHT),
		src: escapeHtmlAttributeValue(options.src)
	}
}

export function buildResponsiveEmbedSnippet(
	options: EmbedSnippetOptions
): string {
	const { width, height, src } = escapeSnippetValues(options)

	return `${EMBED_PARENT_FIX}
<div class="${EMBED_WRAPPER_CLASS}" style="width: ${width}; max-width: 100%; height: ${height};">
  <iframe
    src="${src}"
    style="width: 100%; height: 100%; border: 0;"
    allow="autoplay; xr-spatial-tracking"
    allowfullscreen
  ></iframe>
</div>`
}

export function buildSdkEmbedSnippet(options: EmbedSnippetOptions): string {
	const { width, height, src } = escapeSnippetValues(options)

	return `<!-- 1. Include the SDK (or: npm install @vctrl/embed) -->
<script src="${EMBED_SDK_CDN_URL}"></script>

<!-- 2. Your iframe, and the rule that lets it fill a flex parent -->
${EMBED_PARENT_FIX}
<div class="${EMBED_WRAPPER_CLASS}" style="width: ${width}; max-width: 100%; height: ${height};">
  <iframe
    id="vectreal-scene"
    src="${src}"
    style="width: 100%; height: 100%; border: 0;"
    allow="autoplay; xr-spatial-tracking"
    allowfullscreen
  ></iframe>
</div>

<!-- 3. Control it -->
<script>
  // The script-tag build exposes named exports on the global, so the class is
  // reached as VectrealEmbed.VectrealEmbed.
  const embed = new VectrealEmbed.VectrealEmbed(
    document.getElementById('vectreal-scene')
  )

  embed.ready().then(({ cameras }) => {
    console.log('Scene ready. Cameras:', cameras)
  })

  // Switch camera
  // embed.activateCamera('your-camera-id')

  // Listen to events
  embed.on('camera_changed', ({ cameraId }) => {
    console.log('Active camera:', cameraId)
  })
</script>`
}

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/

/** The SDK guide, which the agent prompt points at beside the embedding guide. */
export const EMBED_SDK_DOCS_PATH = '/docs/guides/embed-sdk'

/** The agents guide: the MCP server and its `get_embed_snippet` tool. */
export const AGENTS_DOCS_PATH = '/docs/agents'

/**
 * The MCP tool that returns the same snippet, named in the agent prompt so
 * an agent with the Vectreal MCP server connected can fetch it itself.
 * `packages/cli/src/operations/scenes.ts` owns the name; the spec holds them
 * together.
 */
export const EMBED_SNIPPET_MCP_TOOL = 'get_embed_snippet'

/**
 * A prompt that has a coding agent put this scene on the user's site.
 *
 * It carries the snippets the card copies rather than building its own, so the
 * agent pastes exactly what the user would have. The token stays in: it is
 * already in the markup the user publishes. The prompt says where the embed
 * shows: any site, or only the project's listed domains (or warns there are
 * none, which is the embed failing on every site).
 *
 * Docs go by URL, as markdown twins on vectreal.com, so the prompt stays a few
 * thousand characters and fits every target's link.
 */
export function buildEmbedAgentPrompt(params: {
	/** A coding agent edits the project; a chat walks the user through it. */
	kind: AiHandoffKind
	code: { html: string; url: string }
	projectId: string
	sceneId: string
	allowedDomains: readonly string[]
	/**
	 * Whether the embed only shows on `allowedDomains`; else on any site. Null
	 * when the project's settings have not been read (still loading, or
	 * refused), so the prompt claims nothing about where it shows.
	 */
	embedRestricted: boolean | null
}): string {
	const { kind, code, projectId, sceneId, allowedDomains, embedRestricted } =
		params
	const docs = (path: string) => `${SITE_URL}${markdownTwinPath(path)}`

	/*
	  `*.shop.com` is matched as a strict suffix (`isAllowedEmbedHost`), so it
	  never covers `shop.com` itself, and an agent reading the bare pattern would
	  reasonably assume it does.
	*/
	const wildcardNote = allowedDomains.some((domain) => domain.startsWith('*.'))
		? ' A *. pattern covers subdomains only, never the bare domain.'
		: ''
	const domains =
		embedRestricted === null
			? 'Where it may show is set in the project settings on Vectreal. If the site refuses it, tell me to check them.'
			: !embedRestricted
				? 'It loads on any site.'
				: allowedDomains.length > 0
					? `It loads only on these domains: ${allowedDomains.join(', ')}.${wildcardNote} If the site runs anywhere else, tell me which domain to allow before anything else.`
					: "The project only shows its embeds on its own sites and lists none yet, so the embed will be refused on every site. Tell me to add the site's domain in the project settings on Vectreal before you finish."

	/*
	  The snippet is built on the origin the panel was opened from, which on
	  staging or a local instance is not the vectreal.com the guides show. Said
	  out loud, or an agent comparing the two "fixes" the host and the key, which
	  only that instance knows, stops working. A local one is worse: no visitor
	  can reach it, so the embed is for trying out and never for shipping.
	  Compared as strings rather than parsed, so no URL shape can throw here.
	*/
	// Compared as a string, like the origin below, so no URL shape can throw.
	const keyed = /[?&]token=/.test(code.url)
	const canonical = code.url.startsWith(`${SITE_URL}/`)
	const local = LOCAL_ORIGIN.test(code.url)
	const originNote = canonical
		? ''
		: local
			? ' This embed URL is on a local development instance that visitors cannot reach: use it to try the integration, and tell me to swap in a production embed before it ships.'
			: keyed
				? ' It is not on vectreal.com: keep its host, the key only works there.'
				: ' It is not on vectreal.com: keep its host, the scene lives there.'

	/*
	  Said only where nothing above contradicts it: not for a keyed URL, not
	  for a local one no visitor can reach, and not where the project refuses
	  the embed on every site.
	*/
	const refusedEverywhere =
		embedRestricted === true && allowedDomains.length === 0
	const noKeyNote =
		!keyed && !local && !refusedEverywhere
			? ' No API key is needed: the embed URL works as it is.'
			: ''

	/*
	  The MCP tool answers with the keyless snippet on vectreal.com, so it is
	  "this same snippet" only for a keyless one on vectreal.com. A chat has no
	  MCP server to call, so only an agent is told about it.
	*/
	const mcpNote =
		kind === 'agent' && !keyed && canonical
			? `\n\nIf the Vectreal MCP server is connected, ${EMBED_SNIPPET_MCP_TOOL} with scene id ${sceneId} returns this same snippet.`
			: ''

	const task =
		kind === 'agent'
			? 'Add this Vectreal 3D scene to the site in this project. Find the page where it belongs, or ask me.'
			: 'Help me add this Vectreal 3D scene to my website. Ask what the site is built with, then walk me through it.'

	return `${task}

Project id: ${projectId}
Scene id: ${sceneId}
Embed URL: ${code.url}

${domains}

Use the iframe snippet below as it is for plain HTML or a template. If the page needs to switch cameras or react to viewer events, keep the same iframe and control it with @vctrl/embed (npm install @vctrl/embed), following ${docs(EMBED_SDK_DOCS_PATH)}. Keep the embed URL exactly as given${keyed ? ', token included' : ''}.${originNote}${noKeyNote}${mcpNote}

Iframe snippet:

\`\`\`html
${code.html}
\`\`\`

Embedding guide: ${docs(EMBED_DOCS_PATH)}
Agents and MCP: ${docs(AGENTS_DOCS_PATH)}`
}
