import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SceneAccess } from '../../access/resource-access.server'
import { publishScene } from './scene-publish.operations.server'

const mocks = vi.hoisted(() => ({
	resolveSceneMembership: vi.fn(),
	hasEntitlement: vi.fn(),
	reclaimUploadBatch: vi.fn(),
	publishSceneFromAssetId: vi.fn(),
	getSceneStats: vi.fn()
}))

// What a refusal offers is held by upgrade-action.server.spec.ts.
vi.mock('../../billing/upgrade-action.server', () => ({
	resolveRefusalReader: vi.fn(async () => ({
		managesBilling: true,
		upgrade: null
	}))
}))
vi.mock('../../dashboard/dashboard-permissions.server', () => ({
	resolveSceneMembership: mocks.resolveSceneMembership
}))
vi.mock('../../billing/entitlement-service.server', () => ({
	hasEntitlement: mocks.hasEntitlement,
	getRecommendedUpgrade: () => 'pro',
	getQuotaLimit: vi.fn()
}))
vi.mock('../../billing/quota-enforcement.server', () => ({
	assertWithinQuota: vi.fn()
}))
vi.mock('../../asset/asset-reclaim.server', () => ({
	reclaimUploadBatch: mocks.reclaimUploadBatch
}))
vi.mock('../../observability/report-server-error.server', () => ({
	reportServerError: vi.fn()
}))
vi.mock('../../../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('./scene-settings-service.server', () => ({
	sceneSettingsService: {
		publishSceneFromAssetId: mocks.publishSceneFromAssetId,
		getSceneStats: mocks.getSceneStats
	}
}))

const SCENE = '3f2b6c1e-8a4d-4e7b-9c1a-2d5e6f7a8b9c'

const request = {
	action: 'commit-scene-publish',
	publishedAssetId: 'asset-1',
	requestId: 'request-1'
}

beforeEach(() => {
	for (const fn of Object.values(mocks)) fn.mockReset()
	mocks.resolveSceneMembership.mockResolvedValue({
		organizationId: 'org-1',
		projectId: 'project-1',
		role: 'member'
	})
	mocks.reclaimUploadBatch.mockResolvedValue([])
})

describe('publishScene, the browser commit', () => {
	/*
	  Returned, not thrown: the route's request guard records an outcome only
	  for a returned response, so a thrown refusal would leave the request's
	  reservation pending forever.
	*/
	it.each([
		[
			'read-only billing',
			'unpaid',
			402,
			'Publishing is unavailable: payment required to restore access.'
		],
		[
			'a plan without publishing',
			'none',
			403,
			'Publishing is not available on your current plan.'
		]
	])(
		'returns the refusal for %s, publishes nothing and reclaims the upload',
		async (_, billingState, status, message) => {
			mocks.hasEntitlement.mockResolvedValue({
				granted: false,
				effectivePlan: 'free',
				billingState
			})

			const scene = await SceneAccess.resolve(SCENE, {
				userId: 'user-1',
				operation: 'scene:publish'
			})
			const response = await publishScene(scene!, request)

			expect(response.status).toBe(status)
			expect(await response.json()).toMatchObject({
				success: false,
				error: message
			})
			expect(mocks.publishSceneFromAssetId).not.toHaveBeenCalled()
			expect(mocks.reclaimUploadBatch).toHaveBeenCalledWith({
				requestId: 'request-1',
				projectId: 'project-1',
				keepAssetIds: []
			})
		}
	)

	// Visitors have it by then, so an error would tell the author otherwise.
	it('has published even when the size cannot be read after', async () => {
		mocks.hasEntitlement.mockResolvedValue({
			granted: true,
			effectivePlan: 'pro',
			billingState: 'active'
		})
		mocks.publishSceneFromAssetId.mockResolvedValue({ assetId: 'asset-1' })
		mocks.getSceneStats.mockRejectedValue(new Error('timeout'))
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

		const scene = await SceneAccess.resolve(SCENE, {
			userId: 'user-1',
			operation: 'scene:publish'
		})
		const response = await publishScene(scene!, {
			...request,
			publishedAssetId: undefined
		})

		expect(response.status).toBe(200)
		expect((await response.json()).data).toMatchObject({
			assetId: 'asset-1',
			stats: null
		})
		expect(logged).toHaveBeenCalledOnce()
		logged.mockRestore()
	})
})
