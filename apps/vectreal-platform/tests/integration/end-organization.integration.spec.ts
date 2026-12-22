/**
 * Ending an organization: its Stripe subscriptions stop first, and nothing is
 * deleted unless Stripe confirms.
 *
 * Runs against a real Postgres, for the cascade and the locks, and a Stripe
 * that lives in this file: no network, and no key.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { and, eq, inArray } from 'drizzle-orm'
import Stripe from 'stripe'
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

interface FakeSubscription {
	id: string
	customer: string
	status: Stripe.Subscription.Status
	metadata: Record<string, string>
}

const signedInAs = vi.hoisted(() => ({ userId: '' }))
const reported = vi.hoisted(() => vi.fn())
const stripe = vi.hoisted(() => ({
	configured: true,
	subscriptions: {
		retrieve: vi.fn(),
		list: vi.fn(),
		cancel: vi.fn()
	}
}))

vi.mock('../../app/lib/stripe.server', () => ({
	getStripeClient: () => {
		if (!stripe.configured) throw new Error('STRIPE_SECRET_KEY must be set')
		return stripe
	}
}))
vi.mock('../../app/lib/observability/report-server-error.server', () => ({
	reportServerError: reported
}))
vi.mock('../../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: async () => ({ user: { id: signedInAs.userId } })
}))
vi.mock('../../app/lib/http/csrf.server', () => ({
	ensureValidCsrfFormData: async () => null
}))

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type Page =
	typeof import('../../app/routes/dashboard-page/organizations.$organizationId')
type EndOrganization =
	typeof import('../../app/lib/domain/organization/end-organization.server')

const missing = () =>
	new Stripe.errors.StripeInvalidRequestError({
		type: 'invalid_request_error',
		code: 'resource_missing',
		message: 'No such subscription'
	} as never)

describe('ending an organization', () => {
	let schema: Schema
	let db: Db
	let page: Page
	let ending: EndOrganization

	const ana = randomUUID()
	const ben = randomUUID()
	const people = [ana, ben]
	const organizationIds: string[] = []
	const atStripe = new Map<string, FakeSubscription>()

	/** An organization of Ana's, with whatever it has at Stripe. */
	async function organization(
		subscriptions: Partial<FakeSubscription>[] = [],
		{ stored = 0, customer = `cus_${randomUUID()}` } = {}
	): Promise<{ id: string; subscriptionIds: string[]; customer: string }> {
		const id = randomUUID()
		organizationIds.push(id)
		await db
			.insert(schema.organizations)
			.values({ id, name: `ending-${id}`, ownerId: ana })
		await join(id, { [ana]: 'owner' })

		const subscriptionIds = subscriptions.map((given) => {
			const subscription: FakeSubscription = {
				id: `sub_${randomUUID()}`,
				customer,
				status: 'active',
				metadata: { organization_id: id },
				...given
			}
			atStripe.set(subscription.id, subscription)
			return subscription.id
		})
		if (subscriptionIds.length > 0) {
			await db.insert(schema.orgSubscriptions).values({
				organizationId: id,
				plan: 'business',
				billingState: 'active',
				stripeCustomerId: customer,
				stripeSubscriptionId: subscriptionIds[stored]
			})
		}
		return { id, subscriptionIds, customer }
	}

	const join = (
		organizationId: string,
		members: Record<string, MembershipRole>
	) =>
		db.insert(schema.organizationMemberships).values(
			Object.entries(members).map(([userId, role]) => ({
				userId,
				organizationId,
				role
			}))
		)

	async function remove(
		userId: string,
		organizationId: string
	): Promise<{ status: number; error?: string; location?: string | null }> {
		signedInAs.userId = userId
		const body = new FormData()
		body.set('intent', 'delete-organization')
		const result = (await page.action({
			request: new Request('https://app.test/dashboard/organizations', {
				method: 'POST',
				body
			}),
			params: { organizationId },
			context: {}
		} as never)) as
			Response | { data: { error?: string }; init: ResponseInit | null }
		return result instanceof Response
			? { status: result.status, location: result.headers.get('location') }
			: { status: result.init?.status ?? 200, error: result.data.error }
	}

	const end = (ids: string[]) =>
		db.transaction((tx) => ending.endOrganizations(tx, ids))

	const left = async (ids: string[]) =>
		(
			await db
				.select({ id: schema.organizations.id })
				.from(schema.organizations)
				.where(inArray(schema.organizations.id, ids))
		).map(({ id }) => id)

	const canceled = () =>
		stripe.subscriptions.cancel.mock.calls.map(([id]) => id)

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		page =
			await import('../../app/routes/dashboard-page/organizations.$organizationId')
		ending =
			await import('../../app/lib/domain/organization/end-organization.server')
		await db
			.insert(schema.users)
			.values(
				people.map((id) => ({ id, email: `${id}@ending.test`, name: 'Person' }))
			)
	})

	beforeEach(() => {
		atStripe.clear()
		reported.mockReset()
		stripe.configured = true
		stripe.subscriptions.retrieve.mockReset().mockImplementation(async (id) => {
			const subscription = atStripe.get(id)
			if (!subscription) throw missing()
			return { ...subscription }
		})
		// Stripe leaves canceled subscriptions out unless they are asked for.
		stripe.subscriptions.list.mockReset().mockImplementation(async function* ({
			customer
		}) {
			for (const subscription of [...atStripe.values()]) {
				if (
					subscription.customer === customer &&
					subscription.status !== 'canceled'
				) {
					yield { ...subscription }
				}
			}
		})
		stripe.subscriptions.cancel.mockReset().mockImplementation(async (id) => {
			const subscription = atStripe.get(id)
			if (!subscription || subscription.status === 'canceled') throw missing()
			subscription.status = 'canceled'
			return { ...subscription }
		})
	})

	afterAll(async () => {
		if (!db) return
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.id, organizationIds))
		await db.delete(schema.users).where(inArray(schema.users.id, people))
	})

	describe('from the organization page', () => {
		it('cancels the subscription, then deletes', async () => {
			const { id, subscriptionIds } = await organization([{}])

			const answer = await remove(ana, id)

			// Off the page: what it showed no longer exists.
			expect(answer).toEqual({
				status: 302,
				location: '/dashboard/organizations'
			})
			expect(canceled()).toEqual(subscriptionIds)
			expect(await left([id])).toEqual([])
		})

		it('cancels one left behind on the same customer too', async () => {
			const { id, subscriptionIds } = await organization([
				{},
				{ status: 'past_due', metadata: {} }
			])

			await remove(ana, id)

			expect(canceled().sort()).toEqual([...subscriptionIds].sort())
			expect(await left([id])).toEqual([])
		})

		it('deletes nothing when Stripe fails, says so, and reports it', async () => {
			const { id } = await organization([{}])
			stripe.subscriptions.cancel.mockRejectedValue(new Error('Stripe is down'))

			const answer = await remove(ana, id)

			expect(answer.status).toBe(502)
			expect(answer.error).toMatch(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
			expect(
				await db
					.select()
					.from(schema.orgSubscriptions)
					.where(eq(schema.orgSubscriptions.organizationId, id))
			).toHaveLength(1)
			expect(reported).toHaveBeenCalledOnce()
		})

		it('refuses while projects are left, before it touches Stripe', async () => {
			const { id } = await organization([{}])
			await db
				.insert(schema.projects)
				.values({ organizationId: id, name: 'Still here' })

			const answer = await remove(ana, id)

			expect(answer.status).toBe(409)
			expect(canceled()).toEqual([])
			expect(await left([id])).toEqual([id])
		})

		it('refuses an admin', async () => {
			const { id } = await organization([{}])
			await join(id, { [ben]: 'admin' })

			expect((await remove(ben, id)).status).toBe(403)
			expect(canceled()).toEqual([])
			expect(await left([id])).toEqual([id])
		})

		it('refuses an owner who hands over at the same moment', async () => {
			const { id } = await organization([{}])
			await join(id, { [ben]: 'member' })

			let deletion: ReturnType<typeof remove> | undefined
			await db.transaction(async (tx) => {
				await ending.lockOrganizations(tx, [id])
				for (const [userId, role] of [
					[ben, 'owner'],
					[ana, 'member']
				] as const) {
					await tx
						.update(schema.organizationMemberships)
						.set({ role })
						.where(
							and(
								eq(schema.organizationMemberships.organizationId, id),
								eq(schema.organizationMemberships.userId, userId)
							)
						)
				}
				deletion = remove(ana, id)
				await new Promise((resolve) => setTimeout(resolve, 300))
			})

			expect((await deletion)?.status).toBe(403)
			expect(canceled()).toEqual([])
			expect(await left([id])).toEqual([id])
		})
	})

	it('ends while a member approves an agent for it', async () => {
		const { upsertAgentGrant, AgentGrantOrganizationError } =
			await import('../../app/lib/domain/agent/agent-grant-repository.server')
		const { id } = await organization([{}])
		const cancel = stripe.subscriptions.cancel.getMockImplementation()!
		let approval: Promise<unknown> | undefined
		stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
			approval = upsertAgentGrant({
				userId: ana,
				organizationId: id,
				oauthClientId: randomUUID(),
				scopes: ['projects:read']
			}).catch((error: unknown) => error)
			await new Promise((resolve) => setTimeout(resolve, 300))
			return cancel(subscriptionId)
		})

		await end([id])

		expect(await left([id])).toEqual([])
		expect(await approval).toBeInstanceOf(AgentGrantOrganizationError)
	})

	describe('what counts as confirmed', () => {
		it.each(['canceled', 'incomplete_expired'] as const)(
			'a subscription Stripe already reports as %s',
			async (status) => {
				const { id } = await organization([{ status }])

				await end([id])

				expect(canceled()).toEqual([])
				expect(await left([id])).toEqual([])
			}
		)

		it('a subscription Stripe does not have', async () => {
			const { id } = await organization([{}])
			atStripe.clear()

			await end([id])

			expect(await left([id])).toEqual([])
		})

		it('a cancellation that went through although its answer was lost', async () => {
			const { id, subscriptionIds } = await organization([{}])
			stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
				atStripe.get(subscriptionId)!.status = 'canceled'
				throw new Error('socket hang up')
			})

			await end([id])

			expect(canceled()).toEqual(subscriptionIds)
			expect(await left([id])).toEqual([])
		})

		it('not an answer that leaves the subscription running', async () => {
			const { id } = await organization([{}])
			stripe.subscriptions.cancel.mockImplementation(
				async (subscriptionId) => ({ ...atStripe.get(subscriptionId) })
			)

			await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
		})

		it('not a missing Stripe key, when there is a subscription', async () => {
			const { id } = await organization([{}])
			stripe.configured = false

			await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
		})

		it('nothing at all, for an organization that never subscribed', async () => {
			const { id } = await organization()
			stripe.configured = false

			await end([id])

			expect(await left([id])).toEqual([])
		})
	})

	describe('several at once', () => {
		it('cancels none when one cannot be read', async () => {
			const first = await organization([{}])
			const second = await organization([{}])
			const ids = [first.id, second.id]
			stripe.subscriptions.retrieve.mockImplementation(async (id) => {
				if (id === second.subscriptionIds[0]) throw new Error('timeout')
				return { ...atStripe.get(id) }
			})
			stripe.subscriptions.list.mockImplementation(async function* () {})

			await expect(end(ids)).rejects.toThrow(/nothing was deleted/i)
			expect(canceled()).toEqual([])
			expect((await left(ids)).sort()).toEqual([...ids].sort())
		})

		it('finishes on a retry, skipping what is already canceled', async () => {
			const first = await organization([{}])
			const second = await organization([{}])
			const ids = [first.id, second.id]
			const cancel = stripe.subscriptions.cancel.getMockImplementation()!
			let calls = 0
			stripe.subscriptions.cancel.mockImplementation(async (id) => {
				calls += 1
				if (calls === 2) throw new Error('timeout')
				return cancel(id)
			})

			await expect(end(ids)).rejects.toThrow(/nothing was deleted/i)
			expect((await left(ids)).sort()).toEqual([...ids].sort())
			const [done, failed] = canceled()
			stripe.subscriptions.cancel.mockClear()

			await end(ids)

			expect(canceled()).toEqual([failed])
			expect(canceled()).not.toContain(done)
			expect(await left(ids)).toEqual([])
		})

		it('does nothing for none', async () => {
			expect(await end([])).toEqual([])
		})
	})

	it("leaves another organization's subscription on a shared customer alone", async () => {
		const other = await organization([{}])
		const { id, subscriptionIds } = await organization([{}], {
			customer: other.customer
		})

		await end([id])

		expect(canceled()).toEqual(subscriptionIds)
		expect(await left([other.id])).toEqual([other.id])
	})

	it('ends projects with it and names their files, only its own', async () => {
		const withFile = async (organizationId: string) => {
			const [project] = await db
				.insert(schema.projects)
				.values({ organizationId, name: 'Project' })
				.returning()
			const [folder] = await db
				.insert(schema.folders)
				.values({
					id: randomUUID(),
					projectId: project.id,
					name: 'Scene Assets'
				})
				.returning()
			const filePath = `scenes/${randomUUID()}/model.glb`
			await db.insert(schema.assets).values({
				id: randomUUID(),
				folderId: folder.id,
				name: 'model.glb',
				type: 'model',
				filePath,
				ownerId: ana
			})
			return filePath
		}
		const { id } = await organization()
		const other = await organization()
		const filePath = await withFile(id)
		await withFile(other.id)

		expect(await end([id])).toEqual([filePath])
		expect(
			await db
				.select()
				.from(schema.projects)
				.where(eq(schema.projects.organizationId, id))
		).toEqual([])
		expect(await left([other.id])).toEqual([other.id])
	})
})
