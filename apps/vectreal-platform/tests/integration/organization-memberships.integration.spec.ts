/**
 * Who belongs to an organization, driven through the organization page's own
 * action against a real Postgres.
 *
 * Two promises: an organization always keeps an owner, also when two owners
 * act at the same moment, and removing someone, leaving and handing over
 * never depend on the plan or on an unpaid bill. Everything else on the page
 * keeps its plan check, and nobody learns the plan or whether an email has an
 * account before the page knows they may ask.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { and, eq, inArray } from 'drizzle-orm'
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import type { MembershipRole } from '../../app/lib/domain/dashboard/dashboard-operations'

const signedInAs = vi.hoisted(() => ({ userId: '' }))

vi.mock('../../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: async () => ({ user: { id: signedInAs.userId } }),
	loadAuthenticatedSession: async () => ({ user: { id: signedInAs.userId } })
}))
vi.mock('../../app/lib/http/csrf.server', () => ({
	ensureValidCsrfFormData: async () => null
}))

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type Page =
	typeof import('../../app/routes/dashboard-page/organizations.$organizationId')
type List = typeof import('../../app/routes/dashboard-page/organizations')
type EndOrganization =
	typeof import('../../app/lib/domain/organization/end-organization.server')
type Repository =
	typeof import('../../app/lib/domain/organization/organization-repository.server')
type Grants =
	typeof import('../../app/lib/domain/agent/agent-grant-repository.server')

interface Answer {
	status: number
	error?: string
	location?: string | null
}

describe('organization memberships', () => {
	let schema: Schema
	let db: Db
	let page: Page
	let list: List
	let grants: Grants
	let repository: Repository
	let ending: EndOrganization

	const ana = randomUUID()
	const ben = randomUUID()
	const cleo = randomUUID()
	const stranger = randomUUID()
	const people = [ana, ben, cleo, stranger]
	const organizationIds: string[] = []

	let organizationId: string

	/** Posts the page's form as `userId` and reads the answer. */
	async function post(
		userId: string,
		fields: Record<string, string>,
		organization = organizationId
	): Promise<Answer> {
		signedInAs.userId = userId
		const body = new FormData()
		for (const [name, value] of Object.entries(fields)) {
			body.set(name, value)
		}
		const request = new Request('https://app.test/dashboard/organizations', {
			method: 'POST',
			body
		})

		try {
			const result = (await page.action({
				request,
				params: { organizationId: organization },
				context: {}
			} as never)) as
				Response | { data: { error?: string }; init: ResponseInit | null }
			return result instanceof Response
				? { status: result.status, location: result.headers.get('location') }
				: { status: result.init?.status ?? 200, error: result.data.error }
		} catch (thrown) {
			if (thrown instanceof Response) {
				return { status: thrown.status }
			}
			throw thrown
		}
	}

	async function roles(): Promise<Record<string, MembershipRole>> {
		const rows = await db
			.select({
				userId: schema.organizationMemberships.userId,
				role: schema.organizationMemberships.role
			})
			.from(schema.organizationMemberships)
			.where(eq(schema.organizationMemberships.organizationId, organizationId))
		return Object.fromEntries(rows.map(({ userId, role }) => [userId, role]))
	}

	const join = (members: Record<string, MembershipRole>) =>
		db.insert(schema.organizationMemberships).values(
			Object.entries(members).map(([userId, role]) => ({
				userId,
				organizationId,
				role
			}))
		)

	const subscribe = (
		plan: 'free' | 'pro' | 'business',
		billingState: 'none' | 'active' | 'unpaid'
	) =>
		db
			.insert(schema.orgSubscriptions)
			.values({ organizationId, plan, billingState })

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		page =
			await import('../../app/routes/dashboard-page/organizations.$organizationId')
		list = await import('../../app/routes/dashboard-page/organizations')
		ending =
			await import('../../app/lib/domain/organization/end-organization.server')
		repository =
			await import('../../app/lib/domain/organization/organization-repository.server')
		grants =
			await import('../../app/lib/domain/agent/agent-grant-repository.server')

		await db.insert(schema.users).values(
			people.map((id) => ({
				id,
				email: `${id}@memberships.test`,
				name: id.slice(0, 8)
			}))
		)
	})

	beforeEach(async () => {
		organizationId = randomUUID()
		organizationIds.push(organizationId)
		await db.insert(schema.organizations).values({
			id: organizationId,
			name: `memberships-${organizationId}`,
			ownerId: ana
		})
	})

	afterAll(async () => {
		if (!db) return
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.id, organizationIds))
		await db.delete(schema.users).where(inArray(schema.users.id, people))
	})

	it('lists the organizations the reader is in, each with its own size', async () => {
		await subscribe('business', 'active')
		await join({ [ana]: 'owner', [ben]: 'admin', [cleo]: 'member' })
		// A second one she is in, and a third she is not.
		const own = randomUUID()
		const foreign = randomUUID()
		organizationIds.push(own, foreign)
		await db.insert(schema.organizations).values([
			{ id: own, name: `memberships-${own}`, ownerId: cleo },
			{ id: foreign, name: `memberships-${foreign}`, ownerId: ana }
		])
		await db.insert(schema.organizationMemberships).values([
			{ userId: cleo, organizationId: own, role: 'owner' },
			{ userId: ana, organizationId: foreign, role: 'owner' }
		])
		await db.insert(schema.projects).values([
			{ organizationId, name: 'One' },
			{ organizationId, name: 'Two' },
			{ organizationId: foreign, name: 'Foreign' }
		])

		const listFor = async (userId: string) => {
			signedInAs.userId = userId
			const { data } = await list.loader({
				request: new Request('https://app.test/dashboard/organizations')
			} as never)
			return Object.fromEntries(
				data.organizations.map(({ organization, membership, size }) => [
					organization.id,
					{ role: membership.role, ...size }
				])
			)
		}

		// Three people and two projects, not their product.
		expect(await listFor(cleo)).toEqual({
			[organizationId]: {
				role: 'member',
				members: 3,
				projects: 2,
				plan: 'business'
			},
			[own]: { role: 'owner', members: 1, projects: 0, plan: 'free' }
		})
		expect(await listFor(stranger)).toEqual({})
	})

	describe('an organization always keeps an owner', () => {
		it('refuses to demote the only owner', async () => {
			await subscribe('business', 'active')
			await join({ [ana]: 'owner', [ben]: 'admin' })

			const answer = await post(ana, {
				intent: 'update-role',
				targetUserId: ana,
				role: 'member'
			})

			expect(answer.status).toBe(409)
			expect(await roles()).toEqual({ [ana]: 'owner', [ben]: 'admin' })
		})

		it('lets one of two owners step down', async () => {
			await subscribe('business', 'active')
			await join({ [ana]: 'owner', [ben]: 'owner' })

			const answer = await post(ana, {
				intent: 'update-role',
				targetUserId: ana,
				role: 'member'
			})

			expect(answer.status).toBe(200)
			expect(await roles()).toEqual({ [ana]: 'member', [ben]: 'owner' })
		})

		it('refuses to let the only owner leave', async () => {
			await join({ [ana]: 'owner', [ben]: 'member' })

			const answer = await post(ana, { intent: 'leave-organization' })

			expect(answer.status).toBe(409)
			expect(await roles()).toEqual({ [ana]: 'owner', [ben]: 'member' })
		})

		it.each([
			['leaving', { intent: 'leave-organization' }],
			[
				'stepping down',
				{ intent: 'update-role', targetUserId: ben, role: 'member' }
			],
			['removing themselves', { intent: 'remove-member', targetUserId: ben }]
		])(
			'refuses the second of two owners %s while the first is on the way out',
			async (_name, fields) => {
				await subscribe('business', 'active')
				await join({ [ana]: 'owner', [ben]: 'owner' })

				/*
				  Ana's departure, stopped between its delete and its commit: the
				  window in which Ben still counts two owners.
				*/
				let second: Promise<Answer> | undefined
				await db.transaction(async (tx) => {
					await ending.lockOrganizations(tx, [organizationId])
					await tx
						.delete(schema.organizationMemberships)
						.where(
							and(
								eq(schema.organizationMemberships.userId, ana),
								eq(
									schema.organizationMemberships.organizationId,
									organizationId
								)
							)
						)
					second = post(ben, fields)
					await new Promise((resolve) => setTimeout(resolve, 300))
				})

				expect((await second)?.status).toBe(409)
				expect(await roles()).toEqual({ [ben]: 'owner' })
			}
		)
	})

	describe.each([
		['on Free', 'free', 'none'],
		['with an unpaid bill', 'business', 'unpaid']
	] as const)('%s', (_name, plan, billingState) => {
		beforeEach(async () => {
			await subscribe(plan, billingState)
			await join({ [ana]: 'owner', [ben]: 'admin', [cleo]: 'member' })
		})

		it('an owner can remove someone', async () => {
			const answer = await post(ana, {
				intent: 'remove-member',
				targetUserId: ben
			})

			expect(answer.status).toBe(200)
			expect(await roles()).toEqual({ [ana]: 'owner', [cleo]: 'member' })
		})

		it('a member can leave', async () => {
			const answer = await post(cleo, { intent: 'leave-organization' })

			// Off the page they can no longer see, which would answer 404.
			expect(answer).toEqual({
				status: 302,
				location: '/dashboard/organizations'
			})
			expect(await roles()).toEqual({ [ana]: 'owner', [ben]: 'admin' })
		})

		it('an owner can hand over, and becomes a member in the same step', async () => {
			const answer = await post(ana, {
				intent: 'make-owner',
				targetUserId: cleo
			})

			expect(answer.status).toBe(200)
			expect(await roles()).toEqual({
				[ana]: 'member',
				[ben]: 'admin',
				[cleo]: 'owner'
			})
		})

		it('other role changes stay refused', async () => {
			const answer = await post(ana, {
				intent: 'update-role',
				targetUserId: cleo,
				role: 'owner'
			})

			expect(answer.status).toBe(403)
			expect((await roles())[cleo]).toBe('member')
		})
	})

	describe('who may hand over or remove', () => {
		beforeEach(async () => {
			await subscribe('business', 'active')
			await join({ [ana]: 'owner', [ben]: 'admin', [cleo]: 'member' })
		})

		it.each([
			['an admin hands over', () => ben, 'make-owner', () => cleo, 403],
			['a member hands over', () => cleo, 'make-owner', () => ben, 403],
			['a member removes', () => cleo, 'remove-member', () => ben, 403],
			[
				'an admin removes the owner',
				() => ben,
				'remove-member',
				() => ana,
				403
			],
			[
				'an owner hands over to a stranger',
				() => ana,
				'make-owner',
				() => stranger,
				404
			],
			[
				'an owner hands over to themselves',
				() => ana,
				'make-owner',
				() => ana,
				409
			]
		] as const)(
			'refuses when %s',
			async (_name, actor, intent, target, status) => {
				const answer = await post(actor(), { intent, targetUserId: target() })

				expect(answer.status).toBe(status)
				expect(await roles()).toEqual({
					[ana]: 'owner',
					[ben]: 'admin',
					[cleo]: 'member'
				})
			}
		)
	})

	describe('who may change a role', () => {
		beforeEach(async () => {
			await subscribe('business', 'active')
			await join({ [ana]: 'owner', [ben]: 'admin', [cleo]: 'member' })
		})

		it.each([
			['promote a member to owner', () => cleo, 'owner'],
			['make themselves the owner', () => ben, 'owner'],
			['demote the owner', () => ana, 'member'],
			['change an admin', () => ben, 'member']
		] as const)('an admin cannot %s', async (_name, target, role) => {
			const answer = await post(ben, {
				intent: 'update-role',
				targetUserId: target(),
				role
			})

			expect(answer.status).toBe(403)
			expect(await roles()).toEqual({
				[ana]: 'owner',
				[ben]: 'admin',
				[cleo]: 'member'
			})
		})

		it('an admin can promote a member to admin', async () => {
			const answer = await post(ben, {
				intent: 'update-role',
				targetUserId: cleo,
				role: 'admin'
			})

			expect(answer.status).toBe(200)
			expect((await roles())[cleo]).toBe('admin')
		})
	})

	/*
	  The page asks first, from a read made before the lock. These skip it, for
	  the check that decides: the role held once the lock is.
	*/
	it.each([
		['hand over', { type: 'hand-over', userId: ben }],
		['remove a member', { type: 'remove', userId: stranger }],
		['change a member', { type: 'set-role', userId: stranger, role: 'admin' }]
	] as const)(
		'the repository itself refuses a member who tries to %s',
		async (_name, change) => {
			const before = {
				[ana]: 'owner',
				[ben]: 'admin',
				[cleo]: 'member',
				[stranger]: 'member'
			} as const
			await join(before)

			await expect(
				repository.changeOrganizationMembership(organizationId, cleo, change)
			).rejects.toThrow('Your role is member.')
			expect(await roles()).toEqual(before)
		}
	)

	describe('answers nothing before it knows who asks', () => {
		const invite = (email: string) => ({
			intent: 'invite-member',
			email,
			role: 'member'
		})

		it.each([
			['on a paid plan', 'business', 'active'],
			['on Free', 'free', 'none'],
			['with an unpaid bill', 'business', 'unpaid']
		] as const)('to someone outside, %s', async (_name, plan, billingState) => {
			await subscribe(plan, billingState)
			await join({ [ana]: 'owner' })

			for (const email of [
				`${ben}@memberships.test`,
				'nobody@memberships.test'
			]) {
				expect(await post(stranger, invite(email))).toEqual({ status: 404 })
			}
			expect(await post(stranger, invite('x'), randomUUID())).toEqual({
				status: 404
			})
		})

		it('to a plain member', async () => {
			await subscribe('business', 'unpaid')
			await join({ [ana]: 'owner', [cleo]: 'member' })
			const unpaid = await post(cleo, invite(`${ben}@memberships.test`))

			await db
				.update(schema.orgSubscriptions)
				.set({ billingState: 'active' })
				.where(eq(schema.orgSubscriptions.organizationId, organizationId))
			const known = await post(cleo, invite(`${ben}@memberships.test`))
			const unknown = await post(cleo, invite('nobody@memberships.test'))

			expect(unpaid.status).toBe(403)
			expect(known).toEqual(unpaid)
			expect(unknown).toEqual(unpaid)
		})
	})

	describe("a person's agent approvals end with their membership", () => {
		const clientId = randomUUID()
		const approve = (organization = organizationId, client = clientId) =>
			grants.upsertAgentGrant({
				userId: cleo,
				organizationId: organization,
				oauthClientId: client,
				scopes: ['projects:read']
			})

		beforeEach(async () => {
			await subscribe('business', 'active')
			await join({ [ana]: 'owner', [cleo]: 'member' })
			await approve()
		})

		it.each([
			['removed', () => ana, { intent: 'remove-member', targetUserId: cleo }],
			['gone', () => cleo, { intent: 'leave-organization' }]
		] as const)(
			'an old approval stays refused for someone %s and added back',
			async (_name, actor, fields) => {
				expect(
					await grants.findAgentGrantForMember(cleo, clientId)
				).not.toBeNull()

				await post(actor(), fields)
				await post(ana, {
					intent: 'invite-member',
					email: `${cleo}@memberships.test`,
					role: 'member'
				})

				expect((await roles())[cleo]).toBe('member')
				expect(await grants.findAgentGrantForMember(cleo, clientId)).toBeNull()
			}
		)

		it('refuses an approval while the person is being removed', async () => {
			const lateClientId = randomUUID()
			let approval: Promise<unknown> | undefined
			await db.transaction(async (tx) => {
				await ending.lockOrganizations(tx, [organizationId])
				await tx
					.delete(schema.organizationMemberships)
					.where(
						and(
							eq(schema.organizationMemberships.userId, cleo),
							eq(schema.organizationMemberships.organizationId, organizationId)
						)
					)
				approval = approve(organizationId, lateClientId).catch(
					(error: unknown) => error
				)
				await new Promise((resolve) => setTimeout(resolve, 300))
			})

			expect(await approval).toBeInstanceOf(grants.AgentGrantOrganizationError)
		})

		it("keeps everyone else's approvals in the organization", async () => {
			await grants.upsertAgentGrant({
				userId: ana,
				organizationId,
				oauthClientId: clientId,
				scopes: ['projects:read']
			})

			await post(ana, { intent: 'remove-member', targetUserId: cleo })

			expect(await grants.findAgentGrantForMember(ana, clientId)).not.toBeNull()
		})

		it('keeps their approvals in other organizations', async () => {
			const otherOrganizationId = randomUUID()
			const otherClientId = randomUUID()
			organizationIds.push(otherOrganizationId)
			await db
				.insert(schema.organizations)
				.values({ id: otherOrganizationId, name: 'other', ownerId: cleo })
			await db.insert(schema.organizationMemberships).values({
				userId: cleo,
				organizationId: otherOrganizationId,
				role: 'owner'
			})
			await approve(otherOrganizationId, otherClientId)

			await post(ana, { intent: 'remove-member', targetUserId: cleo })

			expect(
				await grants.findAgentGrantForMember(cleo, otherClientId)
			).not.toBeNull()
		})

		it('removes an approval still being recorded', async () => {
			const lateClientId = randomUUID()
			let removal: Promise<Answer> | undefined
			await db.transaction(async (tx) => {
				// `upsertAgentGrant`, stopped between its membership check and commit.
				await tx
					.select({ id: schema.organizationMemberships.id })
					.from(schema.organizationMemberships)
					.where(
						and(
							eq(schema.organizationMemberships.userId, cleo),
							eq(schema.organizationMemberships.organizationId, organizationId)
						)
					)
					.for('key share')
				removal = post(ana, { intent: 'remove-member', targetUserId: cleo })
				await new Promise((resolve) => setTimeout(resolve, 300))
				await tx.insert(schema.agentGrants).values({
					userId: cleo,
					organizationId,
					oauthClientId: lateClientId,
					scopes: ['projects:read']
				})
			})

			expect((await removal)?.status).toBe(200)
			expect(
				await db
					.select()
					.from(schema.agentGrants)
					.where(eq(schema.agentGrants.oauthClientId, lateClientId))
			).toEqual([])
		})
	})
})
