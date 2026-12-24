/**
 * A project says which organization it is in only to someone in several,
 * against real tables.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type ProjectRepository =
	typeof import('../../app/lib/domain/project/project-repository.server')

describe('the organization of a project', () => {
	let schema: Schema
	let db: Db
	let repository: ProjectRepository
	const [lena, kim] = [randomUUID(), randomUUID()]

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		repository =
			await import('../../app/lib/domain/project/project-repository.server')

		await db.insert(schema.users).values(
			[lena, kim].map((id) => ({
				id,
				name: 'Person',
				email: `${id}@several.test`
			}))
		)
		const [nordform, studio] = await db
			.insert(schema.organizations)
			.values([
				{ name: 'Nordform', ownerId: lena },
				{ name: 'Studio', ownerId: kim }
			])
			.returning()
		// Kim is in both, Lena only in her own.
		await db.insert(schema.organizationMemberships).values([
			{ userId: lena, organizationId: nordform.id, role: 'owner' },
			{ userId: kim, organizationId: nordform.id, role: 'member' },
			{ userId: kim, organizationId: studio.id, role: 'owner' }
		])
		await db.insert(schema.projects).values([
			{ name: 'Chairs', organizationId: nordform.id },
			{ name: 'Lamps', organizationId: studio.id }
		])
	})

	afterAll(async () => {
		if (!db) return
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.ownerId, [lena, kim]))
		await db.delete(schema.users).where(inArray(schema.users.id, [lena, kim]))
	})

	it.each([
		['one organization', lena, [['Chairs', null]]],
		[
			'two organizations',
			kim,
			[
				['Chairs', 'Nordform'],
				['Lamps', 'Studio']
			]
		]
	])('for someone in %s', async (_case, userId, expected) => {
		const sidebar = await repository.getSidebarProjects(userId)
		expect(
			sidebar.map(({ name, organizationName }) => [name, organizationName])
		).toEqual(expected)

		const all = await repository.getUserProjects(userId)
		expect(
			all
				.map(({ project, organizationName }) => [
					project.name,
					organizationName
				])
				.sort()
		).toEqual(expected)
	})
})
