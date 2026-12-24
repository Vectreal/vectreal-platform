/**
 * What deleting an account takes with it, against real tables: the
 * organizations nobody else belongs to, and nothing anywhere else. The foreign
 * keys decide most of it, which is the part a mock cannot reproduce.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { and, eq, inArray, sql } from 'drizzle-orm'
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import type { User } from '@supabase/supabase-js'

const { deleteStorageObjects, reported, stripe } = vi.hoisted(() => ({
	deleteStorageObjects: vi.fn(async (_paths: string[]) => undefined),
	reported: vi.fn(),
	stripe: {
		subscriptions: {
			retrieve: vi.fn(async (id: string) => ({
				id,
				status: 'active',
				metadata: {}
			})),
			cancel: vi.fn(async (id: string) => ({
				id,
				status: 'canceled',
				metadata: {}
			})),
			// Nothing beyond the stored one.
			list: vi.fn(async function* () {}),
			search: vi.fn(async function* () {})
		}
	}
}))

vi.mock(
	'../../app/lib/domain/asset/asset-storage.server',
	async (original) => ({
		...(await original<
			typeof import('../../app/lib/domain/asset/asset-storage.server')
		>()),
		deleteStorageObjects
	})
)
vi.mock('../../app/lib/observability/report-server-error.server', () => ({
	reportServerError: reported
}))
vi.mock('../../app/lib/stripe.server', () => ({
	getStripeClient: () => stripe
}))

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type AccountDeletion =
	typeof import('../../app/lib/domain/user/account-deletion.server')
type ApiKeys =
	typeof import('../../app/lib/domain/auth/api-key-repository.server')
type PreviewAuth =
	typeof import('../../app/lib/domain/auth/preview-api-key-auth.server')
type SceneFolders =
	typeof import('../../app/lib/domain/scene/server/scene-folder-repository.server')
type UserRepository =
	typeof import('../../app/lib/domain/user/user-repository.server')
type Role = 'owner' | 'admin' | 'member'

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('deleting an account', () => {
	let schema: Schema
	let db: Db
	let accounts: AccountDeletion
	let apiKeys: ApiKeys
	let previewAuth: PreviewAuth
	let sceneFolders: SceneFolders
	let users: UserRepository

	const userIds: string[] = []
	const organizationIds: string[] = []

	const addPerson = async () => {
		const id = randomUUID()
		userIds.push(id)
		await db
			.insert(schema.users)
			.values({ id, email: `${id}@deletion.test`, name: 'Person' })
		return id
	}

	const addOrganization = async (
		ownerId: string | null,
		members: Record<string, Role>,
		name = 'Studio'
	) => {
		const id = randomUUID()
		organizationIds.push(id)
		await db.insert(schema.organizations).values({ id, name, ownerId })
		for (const [userId, role] of Object.entries(members)) {
			await db
				.insert(schema.organizationMemberships)
				.values({ userId, role, organizationId: id })
		}
		return id
	}

	/** One published scene with everything a person's id is written on. */
	const addWork = async (organizationId: string, userId: string) => {
		const [projectId, folderId, sceneFolderId, assetId, sceneId] = Array.from(
			{ length: 5 },
			() => randomUUID()
		)
		const filePath = `scenes/${sceneId}/assets/${assetId}/scene.glb`
		await db
			.insert(schema.projects)
			.values({ id: projectId, organizationId, name: 'Project' })
		await db
			.insert(schema.folders)
			.values({ id: folderId, projectId, name: 'Scene Assets' })
		await db.insert(schema.assets).values({
			id: assetId,
			folderId,
			name: 'scene.glb',
			type: 'model',
			filePath,
			ownerId: userId
		})
		await db.insert(schema.sceneFolders).values({
			id: sceneFolderId,
			projectId,
			name: 'Chairs',
			ownerId: userId
		})
		await db.insert(schema.scenes).values({
			id: sceneId,
			projectId,
			folderId: sceneFolderId,
			name: 'Chair',
			status: 'published'
		})
		await db.insert(schema.sceneSettings).values({ sceneId, createdBy: userId })
		await db.insert(schema.sceneStats).values({ sceneId, createdBy: userId })
		await db
			.insert(schema.scenePublished)
			.values({ sceneId, assetId, publishedBy: userId })
		return { projectId, sceneFolderId, assetId, sceneId, filePath }
	}

	const addKey = (organizationId: string, userId: string, projectId: string) =>
		apiKeys.createApiKey({
			userId,
			organizationId,
			name: 'Storefront',
			projectIds: [projectId]
		})

	const organization = async (id: string) =>
		(
			await db
				.select()
				.from(schema.organizations)
				.where(eq(schema.organizations.id, id))
		)[0]

	const person = async (id: string) =>
		(await db.select().from(schema.users).where(eq(schema.users.id, id)))[0]

	/** Confirms exactly what the dialog would have shown. */
	const deleteAsShown = async (userId: string) => {
		const { ends } = await accounts.planAccountDeletion(userId)
		await accounts.deleteAccountFiles(
			await accounts.deleteAccount(
				userId,
				ends.map(({ id }) => id)
			)
		)
	}

	const expectWorkIntact = async (
		work: Awaited<ReturnType<typeof addWork>>
	) => {
		const [published] = await db
			.select()
			.from(schema.scenePublished)
			.where(eq(schema.scenePublished.sceneId, work.sceneId))
		expect(published).toMatchObject({
			assetId: work.assetId,
			publishedBy: null
		})
		const [asset] = await db
			.select()
			.from(schema.assets)
			.where(eq(schema.assets.id, work.assetId))
		expect(asset).toMatchObject({ filePath: work.filePath, ownerId: null })
		const [folder] = await db
			.select()
			.from(schema.sceneFolders)
			.where(eq(schema.sceneFolders.id, work.sceneFolderId))
		expect(folder).toMatchObject({ ownerId: null })
		for (const table of [schema.sceneSettings, schema.sceneStats]) {
			const [row] = await db
				.select({ createdBy: table.createdBy })
				.from(table)
				.where(eq(table.sceneId, work.sceneId))
			expect(row).toEqual({ createdBy: null })
		}
		expect(deleteStorageObjects.mock.calls.flatMap(([paths]) => paths)).toEqual(
			[]
		)
	}

	beforeAll(async () => {
		vi.stubEnv('EMBED_TOKEN_ENCRYPTION_KEY', 'account-deletion-integration-key')
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		accounts = await import('../../app/lib/domain/user/account-deletion.server')
		apiKeys =
			await import('../../app/lib/domain/auth/api-key-repository.server')
		previewAuth =
			await import('../../app/lib/domain/auth/preview-api-key-auth.server')
		sceneFolders =
			await import('../../app/lib/domain/scene/server/scene-folder-repository.server')
		users = await import('../../app/lib/domain/user/user-repository.server')
	})

	afterAll(() => {
		vi.unstubAllEnvs()
	})

	afterEach(async () => {
		vi.clearAllMocks()
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.id, organizationIds))
		await db.delete(schema.users).where(inArray(schema.users.id, userIds))
		userIds.length = 0
		organizationIds.length = 0
	})

	it("leaves the work in someone else's organization as it was", async () => {
		const [leaver, host] = [await addPerson(), await addPerson()]
		const shared = await addOrganization(host, {
			[host]: 'owner',
			[leaver]: 'admin'
		})
		const work = await addWork(shared, leaver)
		const key = await addKey(shared, leaver, work.projectId)
		await db.insert(schema.agentAuditEvents).values({
			grantId: randomUUID(),
			oauthClientId: 'client',
			userId: leaver,
			organizationId: shared,
			operation: 'project:create',
			targetId: work.projectId
		})

		await deleteAsShown(leaver)

		expect(await person(leaver)).toBeUndefined()
		await expectWorkIntact(work)
		expect(
			await previewAuth.validatePreviewApiKey({
				request: new Request(
					`https://vectreal.test/embed?token=${key.plaintext}`
				),
				projectId: work.projectId,
				sceneId: randomUUID()
			})
		).toMatchObject({ ok: true, apiKeyId: key.apiKey.id })
		const audit = await db
			.select({ userId: schema.agentAuditEvents.userId })
			.from(schema.agentAuditEvents)
			.where(eq(schema.agentAuditEvents.organizationId, shared))
		expect(audit).toEqual([{ userId: null }])
	})

	it('keeps the key listed and manageable for the people who stay', async () => {
		const [leaver, host] = [await addPerson(), await addPerson()]
		const shared = await addOrganization(host, {
			[host]: 'owner',
			[leaver]: 'admin'
		})
		const { projectId } = await addWork(shared, leaver)
		const { apiKey } = await addKey(shared, leaver, projectId)

		await deleteAsShown(leaver)

		expect(await apiKeys.getAllUserApiKeys(host)).toEqual([
			expect.objectContaining({
				apiKey: expect.objectContaining({ id: apiKey.id }),
				creator: null
			})
		])
		await apiKeys.revokeApiKey(apiKey.id, host)
		expect((await apiKeys.getApiKeyById(apiKey.id, host))?.apiKey.active).toBe(
			false
		)
	})

	it('leaves the work of someone who had already been removed', async () => {
		const [leaver, host] = [await addPerson(), await addPerson()]
		const former = await addOrganization(host, { [host]: 'owner' })
		const work = await addWork(former, leaver)

		await deleteAsShown(leaver)

		await expectWorkIntact(work)
	})

	it('ends every organization nobody else belongs to, with its files and subscription', async () => {
		const leaver = await addPerson()
		const first = await addOrganization(leaver, { [leaver]: 'owner' })
		// Handed over once: somebody else is still its recorded owner.
		const creator = await addPerson()
		const second = await addOrganization(creator, { [leaver]: 'owner' })
		const work = [await addWork(first, leaver), await addWork(second, creator)]
		await db.insert(schema.orgSubscriptions).values([
			{
				organizationId: first,
				plan: 'pro',
				billingState: 'active',
				stripeSubscriptionId: `sub_${first}`
			},
			{
				organizationId: second,
				plan: 'pro',
				billingState: 'active',
				stripeSubscriptionId: `sub_${second}`
			}
		])

		await deleteAsShown(leaver)

		expect(await organization(first)).toBeUndefined()
		expect(await organization(second)).toBeUndefined()
		expect(await person(creator)).toBeDefined()
		expect(
			deleteStorageObjects.mock.calls.flatMap(([paths]) => paths).sort()
		).toEqual(work.map(({ filePath }) => filePath).sort())
		expect(
			stripe.subscriptions.cancel.mock.calls.map(([id]) => id).sort()
		).toEqual([`sub_${first}`, `sub_${second}`].sort())
	})

	it('passes the recorded ownership to another owner', async () => {
		const [leaver, admin, other] = [
			await addPerson(),
			await addPerson(),
			await addPerson()
		]
		const shared = await addOrganization(leaver, {
			[leaver]: 'owner',
			[admin]: 'admin',
			[other]: 'owner'
		})
		// Left or stepped down, and still the recorded owner.
		const left = await addOrganization(leaver, { [other]: 'owner' })
		const steppedDown = await addOrganization(leaver, {
			[leaver]: 'member',
			[other]: 'owner'
		})

		const plan = await accounts.planAccountDeletion(leaver)
		expect(plan).toMatchObject({ ends: [], needsOwner: [] })
		// Not the one they left: they lose nothing there.
		expect(plan.stays.map(({ id }) => id).sort()).toEqual(
			[shared, steppedDown].sort()
		)
		await deleteAsShown(leaver)

		for (const id of [shared, left, steppedDown]) {
			expect(await organization(id)).toMatchObject({ ownerId: other })
		}
		expect(stripe.subscriptions.cancel).not.toHaveBeenCalled()
	})

	it('ends an organization with no members left that still records the person', async () => {
		const leaver = await addPerson()
		const empty = await addOrganization(leaver, {}, 'Empty')

		expect(await accounts.planAccountDeletion(leaver)).toMatchObject({
			ends: [{ id: empty, name: 'Empty' }]
		})
		await deleteAsShown(leaver)

		expect(await organization(empty)).toBeUndefined()
	})

	it('empties the recorded ownership when nobody owns the organization', async () => {
		const [leaver, admin] = [await addPerson(), await addPerson()]
		const ownerless = await addOrganization(leaver, { [admin]: 'admin' })

		await deleteAsShown(leaver)

		expect(await organization(ownerless)).toMatchObject({ ownerId: null })
	})

	it('is refused while colleagues would be left without an owner', async () => {
		const [leaver, colleague] = [await addPerson(), await addPerson()]
		const team = await addOrganization(
			leaver,
			{ [leaver]: 'owner', [colleague]: 'admin' },
			'Lamps & Co'
		)
		const own = await addOrganization(leaver, { [leaver]: 'owner' })

		expect(await accounts.planAccountDeletion(leaver)).toMatchObject({
			ends: [{ id: own }],
			stays: [],
			needsOwner: [{ id: team, name: 'Lamps & Co' }]
		})
		await expect(deleteAsShown(leaver)).rejects.toThrow('Lamps & Co')

		expect(await person(leaver)).toBeDefined()
		expect(await organization(team)).toMatchObject({ ownerId: leaver })
		expect(await organization(own)).toBeDefined()
		expect(stripe.subscriptions.cancel).not.toHaveBeenCalled()
		expect(deleteStorageObjects).not.toHaveBeenCalled()
	})

	it('is refused when an organization would end that the person was not shown', async () => {
		const [leaver, colleague] = [await addPerson(), await addPerson()]
		const team = await addOrganization(leaver, {
			[leaver]: 'owner',
			[colleague]: 'owner'
		})
		const { ends } = await accounts.planAccountDeletion(leaver)
		expect(ends).toEqual([])
		await db
			.delete(schema.organizationMemberships)
			.where(eq(schema.organizationMemberships.userId, colleague))

		await expect(accounts.deleteAccount(leaver, [])).rejects.toThrow(
			/organizations changed/i
		)

		expect(await person(leaver)).toBeDefined()
		expect(await organization(team)).toBeDefined()
	})

	it('deletes nothing when Stripe does not confirm a cancellation', async () => {
		const leaver = await addPerson()
		const own = await addOrganization(leaver, { [leaver]: 'owner' })
		await db.insert(schema.orgSubscriptions).values({
			organizationId: own,
			plan: 'pro',
			billingState: 'active',
			stripeSubscriptionId: `sub_${own}`
		})
		stripe.subscriptions.cancel.mockRejectedValueOnce(new Error('Stripe down'))

		await expect(deleteAsShown(leaver)).rejects.toThrow(/nothing was deleted/i)

		expect(await person(leaver)).toBeDefined()
		expect(await organization(own)).toBeDefined()
		expect(deleteStorageObjects).not.toHaveBeenCalled()
	})

	it('keeps an invitation the person sent, without their name', async () => {
		const [leaver, host, invited] = [
			await addPerson(),
			await addPerson(),
			await addPerson()
		]
		const shared = await addOrganization(host, {
			[host]: 'owner',
			[leaver]: 'admin'
		})
		await db.insert(schema.organizationMemberships).values({
			userId: invited,
			organizationId: shared,
			role: 'member',
			invitedBy: leaver
		})

		await deleteAsShown(leaver)

		const [membership] = await db
			.select({ invitedBy: schema.organizationMemberships.invitedBy })
			.from(schema.organizationMemberships)
			.where(eq(schema.organizationMemberships.userId, invited))
		expect(membership).toEqual({ invitedBy: null })
	})

	it('finishes when a file cannot be removed, and reports it', async () => {
		const leaver = await addPerson()
		const own = await addOrganization(leaver, { [leaver]: 'owner' })
		await addWork(own, leaver)
		deleteStorageObjects.mockRejectedValueOnce(new Error('No bucket'))

		await deleteAsShown(leaver)

		expect(await person(leaver)).toBeUndefined()
		expect(reported).toHaveBeenCalledTimes(1)
	})

	it('waits for a colleague who is joining, and counts them', async () => {
		const [leaver, colleague] = [await addPerson(), await addPerson()]
		const team = await addOrganization(leaver, { [leaver]: 'owner' })
		const { ends } = await accounts.planAccountDeletion(leaver)

		let deletion: Promise<unknown> | undefined
		await db.transaction(async (tx) => {
			await tx.insert(schema.organizationMemberships).values({
				userId: colleague,
				organizationId: team,
				role: 'admin'
			})
			deletion = accounts
				.deleteAccount(
					leaver,
					ends.map(({ id }) => id)
				)
				.catch((error: unknown) => error)
			await pause(300)
		})

		expect(await deletion).toMatchObject({
			message: expect.stringContaining('changed while')
		})
		expect(await deletion).not.toMatchObject({
			message: expect.stringContaining('subscription')
		})
		expect(reported).not.toHaveBeenCalled()
		expect(await organization(team)).toBeDefined()
		expect(await person(leaver)).toBeDefined()
	})

	it('says a subscription is canceled only when one that ends has it', async () => {
		const [leaver, colleague] = [await addPerson(), await addPerson()]
		const own = await addOrganization(leaver, { [leaver]: 'owner' })
		const shared = await addOrganization(colleague, {
			[colleague]: 'owner',
			[leaver]: 'member'
		})
		const subscribe = (organizationId: string) =>
			db.insert(schema.orgSubscriptions).values({
				organizationId,
				plan: 'pro',
				billingState: 'active',
				stripeSubscriptionId: `sub_${organizationId}`
			})

		await subscribe(shared)
		expect(await accounts.planAccountDeletion(leaver)).toMatchObject({
			cancelsSubscription: false
		})

		await subscribe(own)
		expect(await accounts.planAccountDeletion(leaver)).toMatchObject({
			cancelsSubscription: true
		})
	})

	it('goes back when somebody joined while Stripe was asked', async () => {
		const [leaver, colleague] = [await addPerson(), await addPerson()]
		const team = await addOrganization(leaver, { [leaver]: 'owner' })
		const work = await addWork(team, leaver)
		await db.insert(schema.orgSubscriptions).values({
			organizationId: team,
			plan: 'pro',
			billingState: 'active',
			stripeSubscriptionId: `sub_${team}`
		})
		stripe.subscriptions.cancel.mockImplementationOnce(async (id) => {
			await db.insert(schema.organizationMemberships).values({
				userId: colleague,
				organizationId: team,
				role: 'owner'
			})
			return { id, status: 'canceled', metadata: {} }
		})

		await expect(deleteAsShown(leaver)).rejects.toThrow(
			/subscription was already canceled, but nothing was deleted/
		)

		expect(reported).toHaveBeenCalledTimes(1)
		expect(reported.mock.calls[0][1]).toEqual({
			properties: {
				userId: leaver,
				organizationIds: team,
				canceledIds: `sub_${team}`
			}
		})
		expect(await person(leaver)).toBeDefined()
		expect(await organization(team)).toMatchObject({ ownerId: leaver })
		const [asset] = await db
			.select({ ownerId: schema.assets.ownerId })
			.from(schema.assets)
			.where(eq(schema.assets.id, work.assetId))
		expect(asset).toEqual({ ownerId: leaver })
		expect(
			await db
				.select({ status: schema.scenes.status })
				.from(schema.scenes)
				.innerJoin(
					schema.scenePublished,
					eq(schema.scenePublished.sceneId, schema.scenes.id)
				)
				.where(eq(schema.scenes.id, work.sceneId))
		).toEqual([{ status: 'published' }])
		expect(deleteStorageObjects).not.toHaveBeenCalled()
	})

	it('goes back when another organization would end than the one confirmed', async () => {
		const [leaver, joining, leaving] = [
			await addPerson(),
			await addPerson(),
			await addPerson()
		]
		const confirmed = await addOrganization(leaver, { [leaver]: 'owner' })
		const shared = await addOrganization(leaving, {
			[leaving]: 'owner',
			[leaver]: 'owner'
		})
		await db.insert(schema.orgSubscriptions).values({
			organizationId: confirmed,
			plan: 'pro',
			billingState: 'active',
			stripeSubscriptionId: `sub_${confirmed}`
		})
		// Still one that ends, but not the same one.
		stripe.subscriptions.cancel.mockImplementationOnce(async (id) => {
			await db.insert(schema.organizationMemberships).values({
				userId: joining,
				organizationId: confirmed,
				role: 'owner'
			})
			await db
				.delete(schema.organizationMemberships)
				.where(
					and(
						eq(schema.organizationMemberships.organizationId, shared),
						eq(schema.organizationMemberships.userId, leaving)
					)
				)
			return { id, status: 'canceled', metadata: {} }
		})

		await expect(deleteAsShown(leaver)).rejects.toThrow(/nothing was deleted/)

		expect(await person(leaver)).toBeDefined()
		expect(await organization(confirmed)).toBeDefined()
		expect(await organization(shared)).toBeDefined()
	})

	it('waits for an organization the person is creating, and keeps it', async () => {
		const leaver = await addPerson()
		const created = randomUUID()
		organizationIds.push(created)

		let deletion: Promise<unknown> | undefined
		await db.transaction(async (tx) => {
			await tx
				.insert(schema.organizations)
				.values({ id: created, name: 'New', ownerId: leaver })
			deletion = accounts
				.deleteAccount(leaver, [created])
				.catch((error: unknown) => error)
			await pause(300)
		})

		expect(await deletion).toBeInstanceOf(accounts.AccountDeletionRefusedError)
		expect(await organization(created)).toBeDefined()
		expect(await person(leaver)).toBeDefined()
	})

	it('starts over for an organization the person is joining, which it did not hold', async () => {
		const [leaver, host] = [await addPerson(), await addPerson()]
		const joining = await addOrganization(host, { [host]: 'owner' })

		let deletion: Promise<unknown> | undefined
		await db.transaction(async (tx) => {
			await tx.insert(schema.organizationMemberships).values({
				userId: leaver,
				organizationId: joining,
				role: 'owner'
			})
			deletion = accounts
				.deleteAccount(leaver, [])
				.catch((error: unknown) => error)
			await pause(300)
		})

		expect(await deletion).toBeInstanceOf(accounts.AccountDeletionRefusedError)
		expect(await person(leaver)).toBeDefined()
	})

	it('lets only one of two owners go who delete at the same moment', async () => {
		for (let round = 0; round < 4; round++) {
			const [one, other] = [await addPerson(), await addPerson()]
			// With a member, the team would be left without an owner. Without
			// one, it would end unannounced.
			const members: Record<string, Role> =
				round % 2 === 0 ? { [await addPerson()]: 'member' } : {}
			const team = await addOrganization(one, {
				[one]: 'owner',
				[other]: 'owner',
				...members
			})

			const outcomes = await Promise.allSettled([
				accounts.deleteAccount(one, []),
				accounts.deleteAccount(other, [])
			])

			expect(outcomes.map(({ status }) => status).sort()).toEqual([
				'fulfilled',
				'rejected'
			])
			const refused = outcomes.find(({ status }) => status === 'rejected')
			expect((refused as PromiseRejectedResult).reason).toBeInstanceOf(
				accounts.AccountDeletionRefusedError
			)
			const remaining = (await person(one)) ? one : other
			expect(await organization(team)).toMatchObject({ ownerId: remaining })
		}
	})

	it('is done in both tabs when it is confirmed twice', async () => {
		const leaver = await addPerson()
		const own = await addOrganization(leaver, { [leaver]: 'owner' })
		const { filePath } = await addWork(own, leaver)
		await db.insert(schema.orgSubscriptions).values({
			organizationId: own,
			plan: 'pro',
			billingState: 'active',
			stripeSubscriptionId: `sub_${own}`
		})

		const files = await Promise.all([
			accounts.deleteAccount(leaver, [own]),
			accounts.deleteAccount(leaver, [own])
		])

		expect(files.flat()).toEqual([filePath])
		expect(await person(leaver)).toBeUndefined()
		expect(await organization(own)).toBeUndefined()
		expect(reported).not.toHaveBeenCalled()
	})

	it('reports an organization that stayed, when the other tab was first', async () => {
		const [leaver, colleague] = [await addPerson(), await addPerson()]
		const team = await addOrganization(leaver, { [leaver]: 'owner' })
		await db.insert(schema.orgSubscriptions).values({
			organizationId: team,
			plan: 'pro',
			billingState: 'active',
			stripeSubscriptionId: `sub_${team}`
		})
		stripe.subscriptions.cancel.mockImplementationOnce(async (id) => {
			await db.insert(schema.organizationMemberships).values({
				userId: colleague,
				organizationId: team,
				role: 'owner'
			})
			await accounts.deleteAccount(leaver, [])
			return { id, status: 'canceled', metadata: {} }
		})

		expect(await accounts.deleteAccount(leaver, [team])).toEqual([])

		expect(await organization(team)).toMatchObject({ ownerId: colleague })
		expect(reported).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
			properties: {
				userId: leaver,
				organizationIds: team,
				canceledIds: `sub_${team}`
			}
		})
	})

	it('removes a profile created again while the sign-in still worked', async () => {
		const leaver = await addPerson()
		const { email } = (await person(leaver))!
		const signIn = (id: string) =>
			users.initializeUserDefaults({
				id,
				email,
				user_metadata: {}
			} as unknown as User)
		await accounts.deleteAccount(leaver, [])
		const { organization: again } = await signIn(leaver)
		organizationIds.push(again.id)

		await accounts.deleteRecreatedProfile(leaver)

		expect(await person(leaver)).toBeUndefined()
		expect(await organization(again.id)).toBeUndefined()
		// The email is free for their next account.
		const next = randomUUID()
		userIds.push(next)
		const account = await signIn(next)
		organizationIds.push(account.organization.id)
		expect(account.isNewUser).toBe(true)
		expect(await accounts.deleteRecreatedProfile(leaver)).toEqual([])
	})

	/*
	  Each side holds what the other waits for. Postgres ends the first side
	  that notices, which is the deletion, unless the other change was slow to
	  arrive. Then the deletion had nothing to repeat, and this answers false.
	*/
	const deletionLosesStandoff = async (leaver: string, own: string) => {
		let deletion: Promise<string[]> | undefined
		const otherChange = db.transaction(async (tx) => {
			await tx
				.select({ id: schema.users.id })
				.from(schema.users)
				.where(eq(schema.users.id, leaver))
				.for('key share')
			deletion = accounts.deleteAccount(leaver, [own])
			// Handled below, also when the other change ends first.
			deletion.catch(() => undefined)
			/*
			  Until it holds the organization and waits for the person. Asked
			  outside this transaction, which sees no connection opened after its
			  first look.
			*/
			const [{ pid }] = await tx.execute<{ pid: number }>(
				sql`select pg_backend_pid() as pid`
			)
			await vi.waitFor(
				async () => {
					const waiting = await db.execute(
						sql`select 1 from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))`
					)
					expect(waiting).toHaveLength(1)
				},
				{ timeout: 5000 }
			)
			await tx
				.update(schema.organizations)
				.set({ name: 'Renamed' })
				.where(eq(schema.organizations.id, own))
		})
		const lost = await otherChange.then(
			() => true,
			(error: { cause?: { code?: string } }) => {
				if (error.cause?.code !== '40P01') throw error
				return false
			}
		)
		await deletion
		return lost
	}

	it('goes again when Postgres ends a standoff with another change', async () => {
		let lost = false
		for (let round = 0; round < 5 && !lost; round++) {
			const leaver = await addPerson()
			const own = await addOrganization(leaver, { [leaver]: 'owner' })

			lost = await deletionLosesStandoff(leaver, own)

			expect(await person(leaver)).toBeUndefined()
			expect(await organization(own)).toBeUndefined()
		}
		expect(lost).toBe(true)
	}, 20_000)

	it('still lets the others use a folder whose creator is gone', async () => {
		const [leaver, host] = [await addPerson(), await addPerson()]
		const shared = await addOrganization(host, {
			[host]: 'owner',
			[leaver]: 'member'
		})
		const { sceneFolderId } = await addWork(shared, leaver)

		await deleteAsShown(leaver)

		expect(
			await sceneFolders.getSceneFolder(sceneFolderId, host)
		).toMatchObject({ id: sceneFolderId })
	})
})
