/**
 * The `/oembed` route, with the lookup and the limiter mocked out: which
 * status each request gets, and that every refusal counts as a failure.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))

const deps = vi.hoisted(() => ({
	findOEmbedSceneTitle: vi.fn(),
	checkRateLimit: vi.fn(),
	recordRateLimitAttempt: vi.fn()
}))

vi.mock('../app/lib/domain/embed/oembed-scene.server', () => ({
	findOEmbedSceneTitle: deps.findOEmbedSceneTitle
}))
vi.mock('../app/lib/http/rate-limit.server', () => ({
	checkRateLimit: deps.checkRateLimit,
	recordRateLimitAttempt: deps.recordRateLimitAttempt
}))
vi.mock('../app/lib/deployment-origin', () => ({
	resolveDeploymentOrigin: () => 'https://vectreal.com'
}))

import { loader } from '../app/routes/oembed'

import type { Route } from '../app/routes/+types/oembed'

const PROJECT_ID = '11111111-1111-4111-8111-111111111111'
const SCENE_ID = '22222222-2222-4222-8222-222222222222'
const EMBED_URL = `https://vectreal.com/embed/${PROJECT_ID}/${SCENE_ID}`

const get = (query: string) =>
	loader({
		request: new Request(`https://vectreal.com/oembed?${query}`)
	} as unknown as Route.LoaderArgs) as Promise<Response>

beforeEach(() => {
	vi.clearAllMocks()
	deps.checkRateLimit.mockReturnValue({ limited: false })
	deps.findOEmbedSceneTitle.mockResolvedValue('Chair')
})

describe('GET /oembed', () => {
	it('answers a published, open scene with its rich oEmbed, cacheable briefly', async () => {
		const response = await get(`url=${encodeURIComponent(EMBED_URL)}`)

		expect(response.status).toBe(200)
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=300')
		expect(await response.json()).toMatchObject({
			type: 'rich',
			title: 'Chair',
			width: 640,
			height: 400
		})
		expect(deps.findOEmbedSceneTitle).toHaveBeenCalledWith(PROJECT_ID, SCENE_ID)
		expect(deps.recordRateLimitAttempt).not.toHaveBeenCalled()
	})

	it('answers 404 for a scene the lookup does not hand out, as a failure', async () => {
		deps.findOEmbedSceneTitle.mockResolvedValue(null)

		const response = await get(`url=${encodeURIComponent(EMBED_URL)}`)

		expect(response.status).toBe(404)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
		expect(deps.recordRateLimitAttempt).toHaveBeenCalledOnce()
	})

	it.each([
		[
			'a format other than JSON',
			`url=${encodeURIComponent(EMBED_URL)}&format=xml`,
			501
		],
		['no url', 'format=json', 400],
		['a URL that is no embed here', 'url=https%3A%2F%2Fevil.example%2F', 404]
	])('answers %s with %i before any lookup', async (_case, query, status) => {
		const response = await get(query)

		expect(response.status).toBe(status)
		expect(deps.findOEmbedSceneTitle).not.toHaveBeenCalled()
		expect(deps.recordRateLimitAttempt).toHaveBeenCalledOnce()
	})

	it('answers 429 while the failure limiter is full, looking nothing up', async () => {
		deps.checkRateLimit.mockReturnValue({ limited: true })

		const response = await get(`url=${encodeURIComponent(EMBED_URL)}`)

		expect(response.status).toBe(429)
		expect(deps.findOEmbedSceneTitle).not.toHaveBeenCalled()
	})
})
