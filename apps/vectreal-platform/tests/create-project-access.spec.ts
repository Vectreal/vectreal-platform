/**
 * Creating a project asks the role table. Every role may today, so only a
 * table that says no shows that it is asked.
 */
import { expect, it, vi } from 'vitest'

import type { DbExecutor } from '../app/db/client'

vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))
vi.mock(
	'../app/lib/domain/dashboard/dashboard-operations',
	async (original) => ({
		...(await original<
			typeof import('../app/lib/domain/dashboard/dashboard-operations')
		>()),
		canPerformDashboardOperation: (operation: string) =>
			operation !== 'project:create'
	})
)

it('refuses a role that may not create projects, before writing', async () => {
	const { createProject } =
		await import('../app/lib/domain/project/project-repository.server')
	const insert = vi.fn()
	const membership = { limit: async () => [{ role: 'member' }] }
	const executor = {
		select: () => ({ from: () => ({ where: () => membership }) }),
		insert
	} as unknown as DbExecutor

	await expect(
		createProject('org', 'Chairs', 'user', executor)
	).rejects.toThrow('create projects')
	expect(insert).not.toHaveBeenCalled()
})
