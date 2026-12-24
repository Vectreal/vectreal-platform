import { beforeEach, describe, expect, it, vi } from 'vitest'

const deps = vi.hoisted(() => ({
	validatePreviewApiKey: vi.fn(),
	validatePublicEmbedAccess: vi.fn(),
	getAuthUser: vi.fn(),
	resolveSceneMembership: vi.fn()
}))

vi.mock('./preview-api-key-auth.server', () => ({
	validatePreviewApiKey: deps.validatePreviewApiKey,
	validatePublicEmbedAccess: deps.validatePublicEmbedAccess
}))
vi.mock('../../http/auth.server', () => ({ getAuthUser: deps.getAuthUser }))
vi.mock('../dashboard/dashboard-permissions.server', () => ({
	resolveSceneMembership: deps.resolveSceneMembership
}))

import { authorizePreviewRequest } from './preview-request-auth.server'

const PROJECT_ID = '5f3c1b2a-7e4d-4a9b-8c6f-1d2e3f4a5b6c'
const SCENE_ID = '6a4d2c3b-8f5e-4b0c-9d7a-2e3f4a5b6c7d'
/** Where the scene is, when its address names the project it left. */
const CURRENT_ID = '7b5e3d4c-9a6f-4c1d-8e8b-3f4a5b6c7d8e'

const withKey = () =>
	new Request('https://vectreal.test/api/scenes/s?preview=1&token=key')
const withSession = () =>
	new Request('https://vectreal.test/api/scenes/s?preview=1')

beforeEach(() => {
	vi.clearAllMocks()
})

describe('authorizePreviewRequest', () => {
	it('admits a valid key holder without reading the session', async () => {
		deps.validatePreviewApiKey.mockResolvedValue({
			ok: true,
			projectId: CURRENT_ID
		})

		expect(
			await authorizePreviewRequest(withKey(), PROJECT_ID, SCENE_ID)
		).toEqual({
			mode: 'apiKey',
			userId: null,
			projectId: CURRENT_ID
		})
		expect(deps.getAuthUser).not.toHaveBeenCalled()
		expect(deps.validatePreviewApiKey).toHaveBeenCalledWith({
			request: expect.any(Request),
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})
	})

	it.each([
		['rate_limited', 429],
		['domain_not_allowed', 403],
		['invalid', 404]
	])('answers a %s key %i, uncached', async (error, status) => {
		deps.validatePreviewApiKey.mockResolvedValue({ ok: false, error })

		const response = (await authorizePreviewRequest(
			withKey(),
			PROJECT_ID,
			SCENE_ID
		)) as Response

		expect(response.status).toBe(status)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
	})

	it('admits a signed-in user who can open the scene where its address says', async () => {
		deps.getAuthUser.mockResolvedValue({ user: { id: 'u1' } })
		deps.resolveSceneMembership.mockResolvedValue({
			projectId: PROJECT_ID,
			role: 'member'
		})

		expect(
			await authorizePreviewRequest(withSession(), PROJECT_ID, SCENE_ID)
		).toEqual({
			mode: 'session',
			userId: 'u1',
			projectId: PROJECT_ID
		})
		expect(deps.resolveSceneMembership).toHaveBeenCalledWith(SCENE_ID, 'u1')
	})

	it.each([
		[
			'a signed-in user who cannot open the scene',
			() => {
				deps.getAuthUser.mockResolvedValue({ user: { id: 'u1' } })
				deps.resolveSceneMembership.mockResolvedValue(null)
			}
		],
		[
			'a signed-in user whose address names a project the scene has left',
			() => {
				deps.getAuthUser.mockResolvedValue({ user: { id: 'u1' } })
				deps.resolveSceneMembership.mockResolvedValue({
					projectId: CURRENT_ID,
					role: 'owner'
				})
			}
		],
		[
			'a visitor with no session',
			() =>
				deps.getAuthUser.mockResolvedValue(new Response(null, { status: 401 }))
		]
	])('judges %s by the keyless rule', async (_caller, arrange) => {
		arrange()
		deps.validatePublicEmbedAccess.mockResolvedValue({
			ok: true,
			projectId: CURRENT_ID
		})

		expect(
			await authorizePreviewRequest(withSession(), PROJECT_ID, SCENE_ID)
		).toEqual({ mode: 'public', userId: null, projectId: CURRENT_ID })
		expect(deps.validatePublicEmbedAccess).toHaveBeenCalledWith({
			request: expect.any(Request),
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})
	})

	it.each([
		['not_published', 404],
		['domain_not_allowed', 403],
		['rate_limited', 429]
	])('answers a keyless %s refusal %i, uncached', async (error, status) => {
		deps.getAuthUser.mockResolvedValue(new Response(null, { status: 401 }))
		deps.validatePublicEmbedAccess.mockResolvedValue({ ok: false, error })

		const response = (await authorizePreviewRequest(
			withSession(),
			PROJECT_ID,
			SCENE_ID
		)) as Response

		expect(response.status).toBe(status)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
	})

	it('refuses a non-member 404 without a lookup when keyless access is off', async () => {
		deps.getAuthUser.mockResolvedValue(new Response(null, { status: 401 }))

		const response = (await authorizePreviewRequest(
			withSession(),
			PROJECT_ID,
			SCENE_ID,
			{ keyless: false }
		)) as Response

		expect(response.status).toBe(404)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
		expect(deps.validatePublicEmbedAccess).not.toHaveBeenCalled()
	})

	it('never reads a refused key as a keyless request', async () => {
		deps.validatePreviewApiKey.mockResolvedValue({
			ok: false,
			error: 'invalid_token'
		})

		const response = (await authorizePreviewRequest(
			withKey(),
			PROJECT_ID,
			SCENE_ID
		)) as Response

		expect(response.status).toBe(404)
		expect(deps.validatePublicEmbedAccess).not.toHaveBeenCalled()
		expect(deps.getAuthUser).not.toHaveBeenCalled()
	})

	it.each([
		['a key holder', withKey],
		['a signed-in user', withSession]
	])(
		'tells %s a malformed project id the scene does not exist, querying nothing',
		async (_caller, request) => {
			const response = (await authorizePreviewRequest(
				request(),
				'not-a-uuid',
				SCENE_ID
			)) as Response

			expect(response.status).toBe(404)
			expect(response.headers.get('Cache-Control')).toBe('no-store')
			expect(deps.validatePreviewApiKey).not.toHaveBeenCalled()
			expect(deps.validatePublicEmbedAccess).not.toHaveBeenCalled()
			expect(deps.resolveSceneMembership).not.toHaveBeenCalled()
		}
	)
})
