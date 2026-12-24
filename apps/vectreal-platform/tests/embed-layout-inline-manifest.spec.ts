/**
 * The `/embed` document's inline manifest and its fallbacks, with the
 * database mocked out.
 *
 * Null tells the client to fetch the manifest itself, so every case where an
 * inline manifest would be wrong must come back null rather than as a
 * manifest: one built from a failed settings read renders the published model
 * with default lighting and no shadow.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))

vi.mock('../app/lib/domain/auth/preview-api-key-auth.server', () => ({
	authorizeEmbedAccess: vi.fn(async () => ({
		ok: true,
		projectId: '11111111-1111-4111-8111-111111111111',
		organizationId: 'org-1',
		apiKeyId: 'key-1'
	}))
}))

vi.mock('../app/lib/domain/billing/entitlement-service.server', () => ({
	hasEntitlement: vi.fn(async () => false)
}))

vi.mock(
	'../app/lib/domain/scene/server/scene-preview-repository.server',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		getPublishedScenePreview: vi.fn()
	})
)

vi.mock('../app/lib/domain/scene/server/scene-settings-service.server', () => ({
	sceneSettingsService: {
		getLiveSceneSettings: vi.fn(),
		getSceneMetadata: vi.fn(async () => null)
	}
}))

vi.mock('../app/lib/observability/report-server-error.server', () => ({
	reportServerError: vi.fn()
}))

import { getPublishedScenePreview } from '../app/lib/domain/scene/server/scene-preview-repository.server'
import { sceneSettingsService } from '../app/lib/domain/scene/server/scene-settings-service.server'
import { reportServerError } from '../app/lib/observability/report-server-error.server'
import { loader, meta } from '../app/routes/layouts/embed-layout'

import type { Route } from '../app/routes/layouts/+types/embed-layout'

const PROJECT_ID = '11111111-1111-4111-8111-111111111111'
const SCENE_ID = '22222222-2222-4222-8222-222222222222'

const loadEmbed = async (query: string, init?: RequestInit) => {
	const response = await loader({
		request: new Request(
			`https://vectreal.test/embed/${PROJECT_ID}/${SCENE_ID}${query}`,
			init
		),
		params: { projectId: PROJECT_ID, sceneId: SCENE_ID }
	} as unknown as Route.LoaderArgs)
	return (response as unknown as { data: { manifest: unknown } }).data
		.manifest as { publishedModel: { url: string } } | null
}

beforeEach(() => {
	vi.mocked(getPublishedScenePreview).mockResolvedValue({
		publishedAssetId: 'glb-1',
		publishedAt: new Date('2026-10-01T00:00:00Z'),
		publishedAssetName: 'scene.glb',
		publishedAssetMimeType: 'model/gltf-binary',
		publishedAssetSizeBytes: 3,
		publishedAssetMetadata: null
	} as never)
	vi.mocked(sceneSettingsService.getLiveSceneSettings).mockResolvedValue({
		meta: null,
		settings: null,
		settingsUpdatedAt: null,
		assets: [],
		sourceAsset: null,
		gltfJson: null
	} as never)
})

afterEach(() => {
	vi.clearAllMocks()
	vi.unstubAllEnvs()
})

it('leaves the manifest to the client when the scene went live as the page loaded', async () => {
	vi.mocked(sceneSettingsService.getLiveSceneSettings).mockResolvedValue(null)

	expect(await loadEmbed('?token=vctrl_key')).toBeNull()
	expect(reportServerError).not.toHaveBeenCalled()
})

describe('the oEmbed discovery', () => {
	const loadResponse = async (query: string) =>
		(await loader({
			request: new Request(
				`https://vectreal.test/embed/${PROJECT_ID}/${SCENE_ID}${query}`
			),
			params: { projectId: PROJECT_ID, sceneId: SCENE_ID }
		} as unknown as Route.LoaderArgs)) as unknown as {
			data: { oembedUrl: string }
			init: { headers: Record<string, string> }
		}

	it('points at the keyless embed, even from a URL that carries a key', async () => {
		vi.stubEnv('APPLICATION_URL', 'https://vectreal.com')
		const { data: loaded, init } = await loadResponse('?token=vctrl_key')

		const oembed = new URL(loaded.oembedUrl)
		expect(oembed.origin + oembed.pathname).toBe('https://vectreal.com/oembed')
		expect(oembed.searchParams.get('url')).toBe(
			`https://vectreal.com/embed/${PROJECT_ID}/${SCENE_ID}`
		)
		expect(loaded.oembedUrl).not.toContain('vctrl_key')
		expect(init.headers.Link).toBe(
			`<${loaded.oembedUrl}>; rel="alternate"; type="application/json+oembed"`
		)
		// The embed header contract still holds alongside it.
		expect(init.headers['Cache-Control']).toBe('no-store')
	})

	it('is advertised from the document head, named for the scene', () => {
		const tags = meta({
			loaderData: {
				oembedUrl: 'https://vectreal.com/oembed?url=x&format=json',
				manifest: { meta: { name: 'Chair' } }
			}
		} as unknown as Route.MetaArgs)

		expect(tags).toContainEqual({
			tagName: 'link',
			rel: 'alternate',
			type: 'application/json+oembed',
			href: 'https://vectreal.com/oembed?url=x&format=json',
			title: 'Chair - Vectreal'
		})
		expect(tags).toContainEqual({ title: 'Chair - Vectreal' })
	})

	it('is not advertised from a refusal, which has no scene to describe', () => {
		const tags = meta({ loaderData: undefined } as unknown as Route.MetaArgs)

		expect(tags.some((tag) => 'tagName' in tag)).toBe(false)
		expect(tags).toContainEqual({ title: 'Embed - Vectreal' })
	})
})

describe('the inline embed manifest', () => {
	it('is left to the client when the settings cannot be read', async () => {
		vi.stubEnv('EMBED_ASSET_SIGNING_SECRET', 'secret')
		vi.mocked(sceneSettingsService.getLiveSceneSettings).mockRejectedValue(
			new Error('connection reset')
		)

		expect(await loadEmbed('?token=vctrl_key')).toBeNull()
		expect(reportServerError).toHaveBeenCalledOnce()
	})

	/*
	  Keyless unsigned URLs authenticate as a published scene's, so an embed
	  with no key in its URL, or one whose key came in a header the client
	  never repeats, still gets its manifest inline.
	*/
	it.each([
		['no key at all', {}],
		['a header-only key', { headers: { authorization: 'Bearer vctrl_key' } }]
	])('serves keyless unsigned asset URLs for %s', async (_case, init) => {
		vi.stubEnv('EMBED_ASSET_SIGNING_SECRET', '')

		const manifest = await loadEmbed('', init)

		expect(manifest?.publishedModel.url).toContain(`projectId=${PROJECT_ID}`)
		expect(manifest?.publishedModel.url).not.toContain('token=')
	})

	it('carries the query key in unsigned asset URLs', async () => {
		vi.stubEnv('EMBED_ASSET_SIGNING_SECRET', '')

		const manifest = await loadEmbed('?token=vctrl_key')

		expect(manifest?.publishedModel.url).toContain('token=vctrl_key')
	})

	it('signs its asset URLs when a secret is set', async () => {
		vi.stubEnv('EMBED_ASSET_SIGNING_SECRET', 'secret')

		const manifest = await loadEmbed('?token=vctrl_key')

		expect(manifest?.publishedModel.url).toMatch(/\?exp=\d+&sig=/)
		expect(manifest?.publishedModel.url).not.toContain('token=')
	})
})
