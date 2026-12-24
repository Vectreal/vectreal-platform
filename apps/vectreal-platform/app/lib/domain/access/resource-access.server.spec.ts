import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

import { DashboardPermissionError } from '../dashboard/dashboard-operations'
import { ProjectAccess, SceneAccess } from './resource-access.server'

import type { MembershipRole } from '../dashboard/dashboard-operations'

const mocks = vi.hoisted(() => ({
	resolveProjectMembership: vi.fn(),
	resolveSceneMembership: vi.fn()
}))
vi.mock('../dashboard/dashboard-permissions.server', () => mocks)

const SCENE = '3f2b6c1e-8a4d-4e7b-9c1a-2d5e6f7a8b9c'
const HOME = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const TARGET = '8d0f7780-8536-41ef-955c-f18fd2f01bf8'

const project = async (organizationId: string, userId = 'user-1') => {
	mocks.resolveProjectMembership.mockResolvedValue({
		organizationId,
		projectId: TARGET,
		role: 'member'
	})
	return (await ProjectAccess.resolve(TARGET, {
		userId,
		operation: 'scene:create'
	}))!
}

const scene = async (role: MembershipRole) => {
	mocks.resolveSceneMembership.mockResolvedValue({
		organizationId: 'org-1',
		projectId: HOME,
		role
	})
	return (await SceneAccess.resolve(SCENE, {
		userId: 'user-1',
		operation: 'scene:update'
	}))!
}

beforeEach(() => {
	for (const fn of Object.values(mocks)) fn.mockReset().mockResolvedValue(null)
})

describe('resolving access', () => {
	it('answers null for a malformed id without a lookup', async () => {
		const request = { userId: 'user-1', operation: 'scene:read' } as const

		expect(await SceneAccess.resolve('nope', request)).toBeNull()
		expect(await ProjectAccess.resolve('nope', request)).toBeNull()
		expect(mocks.resolveSceneMembership).not.toHaveBeenCalled()
		expect(mocks.resolveProjectMembership).not.toHaveBeenCalled()
	})

	it('answers null when the resolver finds no membership', async () => {
		const request = { userId: 'user-1', operation: 'scene:read' } as const

		expect(await SceneAccess.resolve(SCENE, request)).toBeNull()
		expect(await ProjectAccess.resolve(HOME, request)).toBeNull()
	})

	it('answers null outside the named organization, before asking the role', async () => {
		mocks.resolveSceneMembership.mockResolvedValue({
			organizationId: 'org-2',
			projectId: HOME,
			role: 'member'
		})

		expect(
			await SceneAccess.resolve(SCENE, {
				userId: 'user-1',
				organizationId: 'org-1',
				operation: 'scene:delete'
			})
		).toBeNull()
	})

	it('throws for a member whose role is too low', async () => {
		mocks.resolveSceneMembership.mockResolvedValue({
			organizationId: 'org-1',
			projectId: HOME,
			role: 'member'
		})

		await expect(
			SceneAccess.resolve(SCENE, {
				userId: 'user-1',
				operation: 'scene:delete'
			})
		).rejects.toThrow(DashboardPermissionError)
	})
})

describe('moving a scene', () => {
	it('needs only the move inside the organization', async () => {
		const moved = (await scene('member')).moveTo(await project('org-1'))

		expect(moved).toMatchObject({
			projectId: TARGET,
			storedProjectId: HOME,
			isMove: true,
			isNew: false
		})
	})

	it('needs the right to delete it when it leaves the organization', async () => {
		const target = await project('org-2')

		const stays = await scene('member')
		expect(() => stays.moveTo(target)).toThrow(DashboardPermissionError)
		expect(() => stays.moveTo(target)).toThrow(
			/move a scene to another organization/
		)
		expect((await scene('admin')).moveTo(target).organizationId).toBe('org-2')
	})

	it('refuses a project resolved for somebody else', async () => {
		const target = await project('org-1', 'user-2')
		const mine = await scene('owner')

		expect(() => mine.moveTo(target)).toThrow(/by the person/)
	})
})

describe('the types', () => {
	it('accept neither a look-alike object nor access for another operation', () => {
		type Publish = SceneAccess<'scene:publish'>
		type Create = ProjectAccess<'scene:create'>

		expectTypeOf<{ [K in keyof Publish]: Publish[K] }>().not.toExtend<Publish>()
		expectTypeOf<SceneAccess<'scene:read'>>().not.toExtend<Publish>()
		expectTypeOf<{ [K in keyof Create]: Create[K] }>().not.toExtend<Create>()
		expectTypeOf<ProjectAccess<'project:read'>>().not.toExtend<Create>()
	})
})
