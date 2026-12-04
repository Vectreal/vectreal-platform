/**
 * The `/oembed` route, with the lookup and the limiter mocked out: which
 * status each request gets, and which refusals count as failures.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))

const deps = vi.hoisted(() => ({
	findOEmbedScene: vi.fn(),
	checkRateLimit: vi.fn(),
	recordRateLimitAttempt: vi.fn()
}))

vi.mock('../app/lib/domain/embed/oembed-scene.server', () => ({
	findOEmbedScene: deps.findOEmbedScene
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
const FOR_EMBED = `url=${encodeURIComponent(EMBED_URL)}`

const get = (query: string) =>
	loader({
		request: new Request(`https://vectreal.com/oembed?${query}`)
	} as unknown as Route.LoaderArgs) as Promise<Response>

beforeEach(() => {
	vi.clearAllMocks()
	deps.checkRateLimit.mockReturnValue({ limited: false })
	deps.findOEmbedScene.mockResolvedValue({ found: true, title: 'Chair' })
})

describe('GET /oembed', () => {
	it('answers a published, open scene with its rich oEmbed, cacheable briefly', async () => {
		const response = await get(FOR_EMBED)

		expect(response.status).toBe(200)
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=300')
		expect(await response.json()).toMatchObject({
			type: 'rich',
			title: 'Chair',
			width: 640,
			height: 400
		})
		expect(deps.findOEmbedScene).toHaveBeenCalledWith(PROJECT_ID, SCENE_ID)
		expect(deps.recordRateLimitAttempt).not.toHaveBeenCalled()
	})

	it('answers 404 for a URL that names no published scene, as a failure', async () => {
		deps.findOEmbedScene.mockResolvedValue({ found: false, reason: 'unknown' })

		const response = await get(FOR_EMBED)

		expect(response.status).toBe(404)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
		expect(deps.recordRateLimitAttempt).toHaveBeenCalledOnce()
	})

	/*
	  A consumer such as Iframely asks from a few shared addresses, so a
	  restricted scene linked from many pages would otherwise fill the limiter
	  and stop every other link unfurling there.
	*/
	it('answers 404 for a restricted scene, without counting it', async () => {
		deps.findOEmbedScene.mockResolvedValue({
			found: false,
			reason: 'restricted'
		})

		const response = await get(FOR_EMBED)

		expect(response.status).toBe(404)
		expect(deps.recordRateLimitAttempt).not.toHaveBeenCalled()
	})

	it('keeps a limiter of its own, apart from the embed', async () => {
		await get(FOR_EMBED)

		expect(deps.checkRateLimit).toHaveBeenCalledWith(
			expect.any(Request),
			expect.objectContaining({ bucket: 'oembed' })
		)
	})

	it.each([
		['a format other than JSON', `${FOR_EMBED}&format=xml`, 501],
		['no url', 'format=json', 400],
		['a URL that is no embed here', 'url=https%3A%2F%2Fevil.example%2F', 404]
	] as const)(
		'answers %s with its status before any lookup, as a failure',
		async (_case, query, status) => {
			const response = await get(query)

			expect(response.status).toBe(status)
			expect(deps.findOEmbedScene).not.toHaveBeenCalled()
			expect(deps.recordRateLimitAttempt).toHaveBeenCalledOnce()
		}
	)

	it('answers 429 while the failure limiter is full, looking nothing up', async () => {
		deps.checkRateLimit.mockReturnValue({ limited: true })

		const response = await get(FOR_EMBED)

		expect(response.status).toBe(429)
		expect(deps.findOEmbedScene).not.toHaveBeenCalled()
	})
})
