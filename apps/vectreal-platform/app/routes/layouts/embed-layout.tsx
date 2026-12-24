import { data, Outlet, useRouteError } from 'react-router'

import { EmbedErrorState } from '../../components/scene-embed/embed-error-state'
import { resolveDeploymentOrigin } from '../../lib/deployment-origin'
import { authorizeEmbedAccess } from '../../lib/domain/auth/preview-api-key-auth.server'
import { hasEntitlement } from '../../lib/domain/billing/entitlement-service.server'
import { resolveRequestHostContext } from '../../lib/domain/embed/embed-access-policy'
import {
	resolveEmbedBranding,
	shouldShowVectrealBranding
} from '../../lib/domain/embed/embed-branding-policy'
import {
	embedDomainRefusal,
	embedRefusal
} from '../../lib/domain/embed/embed-refusal'
import {
	EMBED_RESPONSE_HEADERS,
	mergeEmbedResponseHeaders
} from '../../lib/domain/embed/embed-response-headers'
import {
	buildInlineEmbedManifest,
	EmbedSettingsReadFailure
} from '../../lib/domain/embed/inline-embed-manifest.server'
import { buildOEmbedDiscoveryUrl } from '../../lib/domain/embed/oembed'
import { parseSceneRouteParams } from '../../lib/domain/scene/scene-route-params'
import { readEmbedSceneSettings } from '../../lib/domain/scene/server/scene-manifest.server'
import { getPublishedScenePreview } from '../../lib/domain/scene/server/scene-preview-repository.server'
import {
	embedErrorKind,
	embedRefusedHost
} from '../../lib/errors/error-state-copy'
import { useErrorReport } from '../../lib/observability/use-error-report'
import { buildMeta } from '../../lib/seo'
import { Route } from './+types/embed-layout'

import type { SceneEmbedManifestResponse } from '../../types/api'

/**
 * Private as before (`noindex`), but named for the scene, and pointing oEmbed
 * consumers at the scene's oEmbed: Iframely (Notion) and Slack read a pasted
 * link's page for exactly this `<link>`.
 */
export const meta: Route.MetaFunction = ({ loaderData }) => {
	const sceneName = loaderData?.manifest?.meta?.name?.trim()
	const title = sceneName ? `${sceneName} - Vectreal` : 'Embed - Vectreal'

	return [
		...buildMeta(
			[{ title }, { property: 'og:title', content: title }],
			undefined,
			{ private: true }
		),
		...(loaderData
			? [
					{
						tagName: 'link',
						rel: 'alternate',
						type: 'application/json+oembed',
						href: loaderData.oembedUrl,
						title
					}
				]
			: [])
	]
}

/**
 * External embeds show published scenes, with or without a key, and never
 * read the session.
 *
 * A signed-in user opening an embed URL sees exactly what an anonymous
 * visitor sees: a draft is a 404 here even to its owner. The internal,
 * session-authenticated view lives at `/preview`.
 */
export async function loader({ request, params }: Route.LoaderArgs) {
	const parsedParams = parseSceneRouteParams(params)
	if (!parsedParams.ok) {
		throw embedRefusal('not_available', 400)
	}

	const { sceneId } = parsedParams.value
	const url = new URL(request.url)
	const tokenFromQuery = url.searchParams.get('token')?.trim() || null

	const authResult = await authorizeEmbedAccess({
		request,
		...parsedParams.value
	})

	if (!authResult.ok) {
		if (authResult.error === 'rate_limited') {
			throw embedRefusal('busy')
		}
		if (authResult.error === 'domain_not_allowed') {
			/*
			  Safe to explain, unlike every other refusal here. This one is only
			  reached after a live key matched this project, so the caller has
			  already proved they hold it - and it fires before the scene is looked
			  up, so it discloses nothing about whether that scene exists. The
			  others stay a flat 404 for exactly that reason. The host it names is
			  the one the access check refused, the requesting page's own.
			*/
			throw embedDomainRefusal(resolveRequestHostContext(request).host)
		}

		throw embedRefusal('not_available')
	}
	// Where the scene is, which the address may not name.
	const { projectId } = authResult

	/*
	  Read together rather than in turn: each depends only on what the access
	  check already established. The settings are read before the scene is
	  known to be published and dropped unread if it is not, so a refusal
	  costs one query and discloses nothing.

	  The branding answer stays here rather than in the manifest, because this
	  is the only response on the embed path that already knows the owning
	  organization - both access lookups select it - and because these headers are `no-store`, while the manifest is
	  cached against an ETag keyed on the scene; putting a plan answer behind
	  that tag would leave an org that upgrades serving the old one until it
	  next edited the scene.
	*/
	const [previewScene, settingsData, brandingRemoval] = await Promise.all([
		getPublishedScenePreview(projectId, sceneId),
		readEmbedSceneSettings(sceneId).catch(
			(error: unknown) => new EmbedSettingsReadFailure(error)
		),
		hasEntitlement(authResult.organizationId, 'embed_branding_removal')
	])
	if (!previewScene) {
		throw embedRefusal('not_available')
	}

	const manifest = await buildInlineEmbedManifest(request, {
		projectId,
		sceneId,
		previewScene,
		settingsData,
		token: tokenFromQuery,
		// A keyless embed's unsigned asset URLs authenticate as a published
		// scene's, so there is always a credential to serve them with.
		allowUnsignedWithoutToken: true
	})

	/*
	  The success path carried no headers at all until now, so it was the one
	  response a crawler could actually reach and index, and the only one not
	  marked `no-store` - while being the only one whose body embeds the token
	  and the id of the key that authorized it.
	*/
	/*
	  Built from the keyless embed URL, never the one requested, so a key in
	  the request never reaches the consumer that follows the link. Also sent
	  as a `Link` header, which a consumer reading only part of the page
	  still sees.
	*/
	const oembedUrl = buildOEmbedDiscoveryUrl({
		origin: resolveDeploymentOrigin(),
		projectId,
		sceneId
	})

	return data(
		{
			projectId,
			sceneId,
			tokenFromQuery,
			authenticatedByApiKeyId: authResult.apiKeyId,
			showsVectrealBranding: shouldShowVectrealBranding(brandingRemoval),
			manifest,
			oembedUrl
		},
		{
			headers: {
				...EMBED_RESPONSE_HEADERS,
				Link: `<${oembedUrl}>; rel="alternate"; type="application/json+oembed"`
			}
		}
	)
}

/**
 * Without this the headers above never reach the browser.
 *
 * `/embed/:projectId/:sceneId` renders a document, so React Router builds the
 * HTTP response through `getDocumentHeaders`. For any route module with no
 * `headers` export it takes `new Headers(parentHeaders)` and then merges only
 * `Set-Cookie` from the loader - every other header the loader set is dropped
 * on the floor. `Cache-Control`, `X-Robots-Tag` and `Referrer-Policy` all
 * qualify, so the loader would have been setting them into nothing.
 *
 * No other route in this app exports `headers`, which is why it looks
 * unnecessary and is not. The child route has no loader of its own, so it falls
 * through to `new Headers(parentHeaders)` and passes these along unchanged.
 */
export function headers({ loaderHeaders }: Route.HeadersArgs) {
	return mergeEmbedResponseHeaders(loaderHeaders)
}

/**
 * Every embed failure, rendered inside the customer's iframe.
 *
 * It no longer re-throws to the root, whose boundary is the marketing site's
 * error page: that would load our nav-free hero, and its links, into somebody
 * else's page. Refusals the loader threw on purpose stay unreported, because
 * the status floor in `buildErrorReport` drops every response below 500; a
 * real fault is reported.
 *
 * Retrying reloads the iframe, which is the whole embed.
 */
export function ErrorBoundary() {
	const error = useRouteError()
	useErrorReport(error)

	return (
		<EmbedErrorState
			kind={embedErrorKind(error)}
			refusedHost={embedRefusedHost(error)}
			onRetry={() => window.location.reload()}
		/>
	)
}

/**
 * What the embed route needs from this layout.
 *
 * Passed as outlet context rather than read back with `useRouteLoaderData`,
 * matching how the auth layout hands its children the Turnstile token: the
 * child states the shape it needs and the compiler checks the layout supplies
 * it, which a route-id string lookup cannot do.
 */
export interface EmbedLayoutContext {
	/**
	 * Whether this embed carries the Vectreal mark, decided from the plan of
	 * the organization that owns the scene. Only `/embed` resolves it; the
	 * internal `/preview` renders no mark at all.
	 */
	showsVectrealBranding: boolean
	/** The scene manifest, when the document could carry it. */
	manifest: SceneEmbedManifestResponse | null
}

const EmbedLayout = ({ loaderData }: Route.ComponentProps) => {
	const context: EmbedLayoutContext = {
		showsVectrealBranding: resolveEmbedBranding(loaderData),
		/*
		  Cast back from the serialized type, which strips the methods off the
		  three.js types `SceneSettings` names (a `Vector3` position, say). The
		  value never had any: settings are stored as JSON and were plain data
		  before they were ever serialized.
		*/
		manifest: loaderData.manifest as SceneEmbedManifestResponse | null
	}

	return <Outlet context={context} />
}

export default EmbedLayout
