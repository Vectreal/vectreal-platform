/**
 * Ending an organization, in two steps: its Stripe subscriptions stop, then its
 * rows go, and none goes unless Stripe confirmed.
 *
 * Runs against a real Postgres, for the cascade and the locks, and a Stripe
 * that lives in this file: no network, and no key.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { and, eq, inArray, sql } from 'drizzle-orm'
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
		search: vi.fn(),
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
type Billing =
	typeof import('../../app/lib/domain/billing/stripe-subscription-sync.server')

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
	let billing: Billing

	const ana = randomUUID()
	const ben = randomUUID()
	const people = [ana, ben]
	const organizationIds: string[] = []
	const atStripe = new Map<string, FakeSubscription>()
	const customers = new Set<string>()

	/** An organization of Ana's, with whatever it has at Stripe. */
	async function organization(
		subscriptions: Partial<FakeSubscription>[] = [],
		{
			stored = 0,
			customer = `cus_${randomUUID()}`
		}: { stored?: number | null; customer?: string } = {}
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
			customers.add(customer)
			await db.insert(schema.orgSubscriptions).values({
				organizationId: id,
				plan: 'business',
				billingState: 'active',
				stripeCustomerId: customer,
				stripeSubscriptionId: stored === null ? null : subscriptionIds[stored]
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

	/** Both steps, as a caller with nothing of its own to check runs them. */
	async function end(ids: string[]): Promise<string[]> {
		await billing.cancelOrganizationSubscriptions(ids)
		return deleteRows(ids)
	}

	const deleteRows = (ids: string[]) =>
		db.transaction((tx) => ending.deleteOrganizationRows(tx, ids))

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
		billing =
			await import('../../app/lib/domain/billing/stripe-subscription-sync.server')
		await db
			.insert(schema.users)
			.values(
				people.map((id) => ({ id, email: `${id}@ending.test`, name: 'Person' }))
			)
	})

	beforeEach(() => {
		atStripe.clear()
		customers.clear()
		reported.mockReset()
		stripe.configured = true
		stripe.subscriptions.retrieve.mockReset().mockImplementation(async (id) => {
			const subscription = atStripe.get(id)
			if (!subscription) throw missing()
			return { ...subscription }
		})
		// Stripe leaves canceled ones out, and refuses a customer it never had.
		stripe.subscriptions.list.mockReset().mockImplementation(async function* ({
			customer
		}) {
			if (!customers.has(customer)) throw missing()
			for (const subscription of [...atStripe.values()]) {
				if (
					subscription.customer === customer &&
					subscription.status !== 'canceled'
				) {
					yield { ...subscription }
				}
			}
		})
		// Search returns every status, canceled included.
		stripe.subscriptions.search
			.mockReset()
			.mockImplementation(async function* ({ query }: { query: string }) {
				const label = /^metadata\['organization_id'\]:'(.+)'$/.exec(query)?.[1]
				for (const subscription of [...atStripe.values()]) {
					if (label && subscription.metadata.organization_id === label) {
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

		it('cancels one left behind on a second customer', async () => {
			const { id, subscriptionIds } = await organization([
				{},
				{ customer: 'cus_from_a_second_checkout' }
			])

			await remove(ana, id)

			expect(canceled().sort()).toEqual([...subscriptionIds].sort())
			expect(await left([id])).toEqual([])
		})

		it.each([
			['says the plan is gone', [{}], /^A subscription was already canceled/],
			['mentions no plan', [], /^We could not delete this organization/]
		])(
			'%s when the delete itself fails, and reports it',
			async (_name, subscriptions, wording) => {
				const { id } = await organization(subscriptions)
				// The delete fails on a row that still names the organization.
				await db.execute(
					sql`create table ending_blocker (id uuid references organizations (id))`
				)
				try {
					await db.execute(sql`insert into ending_blocker values (${id})`)

					const answer = await remove(ana, id)

					expect(answer.status).toBe(500)
					expect(answer.error).toMatch(wording)
					expect(canceled()).toHaveLength(subscriptions.length)
					expect(await left([id])).toEqual([id])
					expect(reported).toHaveBeenCalledOnce()
				} finally {
					await db.execute(sql`drop table ending_blocker`)
				}
			}
		)

		it('deletes nothing when Stripe fails, says so, and reports it', async () => {
			const { id } = await organization([{}])
			stripe.subscriptions.cancel.mockRejectedValue(new Error('Stripe is down'))

			const answer = await remove(ana, id)

			expect(answer.status).toBe(502)
			expect(answer.error).toMatch(/^We could not confirm.*nothing was deleted/)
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

		it('keeps a project added while Stripe answers, and says what was canceled', async () => {
			const { id } = await organization([{}])
			const cancel = stripe.subscriptions.cancel.getMockImplementation()!
			stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
				await db
					.insert(schema.projects)
					.values({ organizationId: id, name: 'Just added' })
				return cancel(subscriptionId)
			})

			const answer = await remove(ana, id)

			expect(answer.error).toMatch(/^A subscription was already canceled/)
			expect(reported).toHaveBeenCalledOnce()
			expect(await left([id])).toEqual([id])

			// Asked again, it names the reason, and has nothing left to cancel.
			expect(await remove(ana, id)).toMatchObject({
				status: 409,
				error: expect.stringMatching(/delete all projects/i)
			})
			expect(canceled()).toHaveLength(1)
		})

		it('keeps a project that is just being added', async () => {
			const { id } = await organization()

			let deletion: ReturnType<typeof remove> | undefined
			await db.transaction(async (tx) => {
				await tx
					.insert(schema.projects)
					.values({ organizationId: id, name: 'Being added' })
				deletion = remove(ana, id)
				await new Promise((resolve) => setTimeout(resolve, 300))
			})

			expect((await deletion)?.status).toBe(409)
			expect(await left([id])).toEqual([id])
		})

		it.each([
			['a running subscription', {}, true],
			['one that has ended', { billingState: 'canceled' as const }, false],
			['a free organization', null, false]
		])('knows whether deleting cancels: %s', async (_name, row, expected) => {
			const { id } = await organization(row ? [{}] : [])
			if (row) {
				await db
					.update(schema.orgSubscriptions)
					.set({ billingState: 'active', ...row })
					.where(eq(schema.orgSubscriptions.organizationId, id))
			}
			signedInAs.userId = ana
			const answer = (await page.loader({
				request: new Request('https://app.test/dashboard/organizations'),
				params: { organizationId: id }
			} as never)) as unknown as { data: { hasPaidSubscription: boolean } }

			expect(answer.data.hasPaidSubscription).toBe(expected)
		})

		it('refuses an admin', async () => {
			const { id } = await organization([{}])
			await join(id, { [ben]: 'admin' })

			expect((await remove(ben, id)).status).toBe(403)
			expect(canceled()).toEqual([])
			expect(await left([id])).toEqual([id])
		})

		it('refuses an owner who hands over at the same moment', async () => {
			const { id } = await organization()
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
			expect(await left([id])).toEqual([id])
		})
	})

	it('ends while a member approves an agent for it, approval included', async () => {
		const { upsertAgentGrant } =
			await import('../../app/lib/domain/agent/agent-grant-repository.server')
		const { id } = await organization([{}])
		const cancel = stripe.subscriptions.cancel.getMockImplementation()!
		stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
			await upsertAgentGrant({
				userId: ana,
				organizationId: id,
				oauthClientId: randomUUID(),
				scopes: ['projects:read']
			})
			return cancel(subscriptionId)
		})

		await end([id])

		expect(await left([id])).toEqual([])
		expect(
			await db
				.select()
				.from(schema.agentGrants)
				.where(eq(schema.agentGrants.organizationId, id))
		).toEqual([])
	})

	it('refuses an approval that waits for the delete, and still deletes', async () => {
		const { upsertAgentGrant } =
			await import('../../app/lib/domain/agent/agent-grant-repository.server')
		const { id } = await organization()
		let approval: Promise<string> | undefined

		await db.transaction(async (tx) => {
			await ending.lockOrganizations(tx, [id], 'update')
			approval = upsertAgentGrant({
				userId: ana,
				organizationId: id,
				oauthClientId: randomUUID(),
				scopes: ['projects:read']
			}).then(
				() => 'approved',
				() => 'refused'
			)
			// Past Postgres' own deadlock check, so the delete would be the one stopped.
			await new Promise((resolve) => setTimeout(resolve, 1500))
			await ending.deleteOrganizationRows(tx, [id])
		})

		expect(await approval).toBe('refused')
		expect(await left([id])).toEqual([])
	})

	describe('the rows', () => {
		it('stay for a subscription that is just being stored', async () => {
			const { id } = await organization([{}])
			await billing.cancelOrganizationSubscriptions([id])

			let deletion: Promise<unknown> | undefined
			await db.transaction(async (tx) => {
				await tx
					.update(schema.orgSubscriptions)
					.set({
						stripeSubscriptionId: `sub_${randomUUID()}`,
						billingState: 'active'
					})
					.where(eq(schema.orgSubscriptions.organizationId, id))
				deletion = deleteRows([id]).catch((error: unknown) => error)
				await new Promise((resolve) => setTimeout(resolve, 300))
			})

			expect(await deletion).toBeInstanceOf(
				billing.SubscriptionNotCanceledError
			)
			expect(await left([id])).toEqual([id])
		})

		it('stay while nothing has confirmed the subscription', async () => {
			const { id } = await organization([{}])

			await expect(deleteRows([id])).rejects.toThrow(/nothing was deleted/i)
			expect(reported).toHaveBeenCalledOnce()
			expect(await left([id])).toEqual([id])
		})

		it('stay for a subscription started after the others were canceled', async () => {
			const { id } = await organization([{}])
			await billing.cancelOrganizationSubscriptions([id])
			await db
				.update(schema.orgSubscriptions)
				.set({
					stripeSubscriptionId: `sub_${randomUUID()}`,
					billingState: 'active'
				})
				.where(eq(schema.orgSubscriptions.organizationId, id))

			await expect(deleteRows([id])).rejects.toThrow(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
		})

		it('stay for one started while the others were being canceled', async () => {
			const { id } = await organization([{}])
			const cancel = stripe.subscriptions.cancel.getMockImplementation()!
			stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
				await db
					.update(schema.orgSubscriptions)
					.set({ stripeSubscriptionId: `sub_${randomUUID()}` })
					.where(eq(schema.orgSubscriptions.organizationId, id))
				return cancel(subscriptionId)
			})

			await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
		})
	})

	describe('what counts as confirmed', () => {
		it('not a customer Stripe does not know', async () => {
			const { id } = await organization([{ status: 'canceled' }])
			customers.clear()

			await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
		})

		it('a subscription on the customer that was never stored, once canceled', async () => {
			const { id, subscriptionIds } = await organization([{ metadata: {} }], {
				stored: null
			})

			await end([id])

			expect(canceled()).toEqual(subscriptionIds)
			expect(await left([id])).toEqual([])
		})

		it.each(['canceled', 'incomplete_expired'] as const)(
			'a subscription Stripe already reports as %s',
			async (status) => {
				const { id } = await organization([{ status }])

				await end([id])

				expect(canceled()).toEqual([])
				expect(await left([id])).toEqual([])
			}
		)

		it('not a subscription Stripe does not know', async () => {
			const { id } = await organization([{}])
			atStripe.clear()

			await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
			expect(await left([id])).toEqual([id])
		})

		it('a cancellation that went through although its answer was lost', async () => {
			const { id, subscriptionIds } = await organization([{}])
			stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
				atStripe.get(subscriptionId)!.status = 'canceled'
				throw new Error('socket hang up')
			})

			// Counted as canceled here: nobody else did it.
			expect(await billing.cancelOrganizationSubscriptions([id])).toEqual(
				subscriptionIds
			)
			await deleteRows([id])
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
			// The row every organization starts with.
			await db.insert(schema.orgSubscriptions).values({ organizationId: id })

			await end([id])

			expect(canceled()).toEqual([])
			expect(await left([id])).toEqual([])
		})

		it('a first checkout that is paid and has not reached us, once canceled', async () => {
			const { id } = await organization()
			atStripe.set('sub_unsynced', {
				id: 'sub_unsynced',
				customer: 'cus_unsynced',
				status: 'active',
				metadata: { organization_id: id }
			})

			await end([id])

			expect(canceled()).toEqual(['sub_unsynced'])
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

		it('names what it canceled before one failed, and a retry finishes the rest', async () => {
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

			const failure = await billing
				.cancelOrganizationSubscriptions(ids)
				.catch((error: unknown) => error)

			const [done, failed] = canceled()
			expect(failure).toBeInstanceOf(billing.SubscriptionNotCanceledError)
			expect(failure).toMatchObject({
				canceledIds: [done],
				message: expect.stringMatching(
					/^A subscription was already canceled.*nothing was deleted/
				)
			})
			await expect(deleteRows(ids)).rejects.toThrow(/nothing was deleted/i)

			expect(await billing.cancelOrganizationSubscriptions(ids)).toEqual([
				failed
			])
			await deleteRows(ids)
			expect(await left(ids)).toEqual([])
		})

		it('cancels one found on a customer they share once', async () => {
			const first = await organization([{ metadata: {} }])
			const second = await organization([{}], { customer: first.customer })

			const ids = await billing.cancelOrganizationSubscriptions([
				first.id,
				second.id
			])

			expect(ids.sort()).toEqual(
				[...first.subscriptionIds, ...second.subscriptionIds].sort()
			)
			await deleteRows([first.id, second.id])
		})

		it('does nothing for none', async () => {
			expect(await end([])).toEqual([])
		})
	})

	it('neither cancels nor forgets a subscription labeled for another', async () => {
		const { id } = await organization([
			{ metadata: { organization_id: randomUUID() } }
		])

		await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
		expect(canceled()).toEqual([])
		expect(reported).toHaveBeenCalledOnce()
		expect(await left([id])).toEqual([id])
	})

	it('gives Stripe 10 seconds a call', async () => {
		const { id, customer } = await organization([{}])

		await end([id])

		const limits = { timeout: 10_000, maxNetworkRetries: 1 }
		const { retrieve, list, search, cancel } = stripe.subscriptions
		expect(retrieve.mock.calls.map((call) => call[2])).toEqual([limits])
		// Retried by the SDK, its own cancellation would look like someone else's.
		expect(cancel.mock.calls.map((call) => call[2])).toEqual([
			{ ...limits, maxNetworkRetries: 0 }
		])
		expect(list.mock.calls).toEqual([[{ customer, limit: 100 }, limits]])
		expect(search.mock.calls.map((call) => call[1])).toEqual([limits])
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

	it('leaves an unlabeled subscription alone that another organization stored', async () => {
		const other = await organization([{ metadata: {} }])
		const { id, subscriptionIds } = await organization([{}], {
			customer: other.customer
		})

		await end([id])

		expect(canceled()).toEqual(subscriptionIds)
	})

	it('cancels one labeled for it, whoever else stored it', async () => {
		const { id, subscriptionIds } = await organization([{}])
		const other = await organization([{ metadata: {} }])
		await db
			.update(schema.orgSubscriptions)
			.set({ stripeSubscriptionId: subscriptionIds[0] })
			.where(eq(schema.orgSubscriptions.organizationId, other.id))

		await end([id])

		expect(canceled()).toEqual(subscriptionIds)
	})

	it('cancels nothing when two organizations stored one without a label', async () => {
		const { id, subscriptionIds } = await organization([
			{ metadata: {} },
			// Its own beyond doubt, and still not touched.
			{}
		])
		const other = await organization([{ metadata: {} }])
		await db
			.update(schema.orgSubscriptions)
			.set({ stripeSubscriptionId: subscriptionIds[0] })
			.where(eq(schema.orgSubscriptions.organizationId, other.id))

		await expect(end([id])).rejects.toThrow(/nothing was deleted/i)
		expect(canceled()).toEqual([])
		expect(await left([id])).toEqual([id])
	})

	it.each(['before', 'after'])(
		'says it is gone, not half done, when someone else deletes it just %s the cancellation',
		async (moment) => {
			const { id } = await organization([{}])
			const cancel = stripe.subscriptions.cancel.getMockImplementation()!
			let first = true
			stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
				if (!first) return cancel(subscriptionId)
				first = false
				const early = moment === 'after' && (await cancel(subscriptionId))
				expect((await remove(ana, id)).status).toBe(302)
				return early || cancel(subscriptionId)
			})

			expect((await remove(ana, id)).status).toBe(404)
			expect(reported).not.toHaveBeenCalled()
		}
	)

	describe('with projects', () => {
		async function project(organizationId: string) {
			const [{ id: projectId }] = await db
				.insert(schema.projects)
				.values({ organizationId, name: 'Project' })
				.returning()
			const folderId = randomUUID()
			await db
				.insert(schema.folders)
				.values({ id: folderId, projectId, name: 'Scene Assets' })
			return { projectId, folderId }
		}

		const file = (folderId: string) => ({
			id: randomUUID(),
			folderId,
			name: 'model.glb',
			type: 'model' as const,
			filePath: `scenes/${randomUUID()}/model.glb`,
			ownerId: ana
		})

		const pause = (ms: number) =>
			new Promise((resolve) => setTimeout(resolve, ms))

		it('ends them with it and names their files, only its own', async () => {
			const { id } = await organization()
			const other = await organization()
			const mine = file((await project(id)).folderId)
			const theirs = file((await project(other.id)).folderId)
			await db.insert(schema.assets).values([mine, theirs])

			expect(await end([id])).toEqual([mine.filePath])
			expect(
				await db
					.select()
					.from(schema.projects)
					.where(eq(schema.projects.organizationId, id))
			).toEqual([])
			expect(await left([other.id])).toEqual([other.id])
		})

		it('names a file that is just being recorded', async () => {
			const { id } = await organization()
			const { folderId } = await project(id)
			const late = file(folderId)

			let ended: Promise<string[]> | undefined
			await db.transaction(async (tx) => {
				await tx.insert(schema.assets).values(late)
				ended = end([id])
				await pause(300)
			})

			expect(await ended).toEqual([late.filePath])
		})

		it('names the files of a project added while it waits for a save', async () => {
			const { id } = await organization()
			const { folderId } = await project(id)
			const recorded = file(folderId)

			let ended: Promise<string[]> | undefined
			let late: Promise<{ filePath: string } | undefined> | undefined
			await db.transaction(async (tx) => {
				await tx.insert(schema.assets).values(recorded)
				ended = end([id])
				await pause(300)
				late = (async () => {
					const added = file((await project(id)).folderId)
					await db.insert(schema.assets).values(added)
					return added
				})().catch(() => undefined)
				await pause(300)
			})

			const added = await late
			expect((await ended)?.sort()).toEqual(
				[recorded, ...(added ? [added] : [])]
					.map(({ filePath }) => filePath)
					.sort()
			)
			expect(await left([id])).toEqual([])
		})

		it('lets ordinary work finish while Stripe answers', async () => {
			const { id } = await organization([{}])
			const cancel = stripe.subscriptions.cancel.getMockImplementation()!
			let work: 'done' | 'waiting' | undefined
			stripe.subscriptions.cancel.mockImplementation(async (subscriptionId) => {
				work = await Promise.race([
					project(id).then(() => 'done' as const),
					pause(1000).then(() => 'waiting' as const)
				])
				return cancel(subscriptionId)
			})

			await end([id])

			expect(work).toBe('done')
			expect(await left([id])).toEqual([])
		})

		it('still ends when a running save and the delete wait for each other', async () => {
			const { id } = await organization()
			const { projectId } = await project(id)
			const sceneId = randomUUID()
			await db
				.insert(schema.scenes)
				.values({ id: sceneId, projectId, folderId: null, name: 'Scene' })

			let ended: Promise<string[]> | undefined
			const save = db.transaction(async (tx) => {
				await tx
					.update(schema.scenes)
					.set({ name: 'Saving' })
					.where(eq(schema.scenes.id, sceneId))
				ended = end([id])
				await pause(300)
				// What every agent write ends with: a row naming the organization.
				await tx
					.select({ id: schema.organizations.id })
					.from(schema.organizations)
					.where(eq(schema.organizations.id, id))
					.for('key share')
			})

			await expect(save).resolves.toBeUndefined()
			await expect(ended).resolves.toEqual([])
			expect(await left([id])).toEqual([])
		})
	})
})
