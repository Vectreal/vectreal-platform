/**
 * Invitations against real tables: who may send one, who may accept it, what
 * it takes along, and what happens when two steps meet.
 */
import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import type { InvitationEmailProps } from '../../app/lib/email/templates/invitation-email'
import type { User } from '@supabase/supabase-js'

const { sendInvitationEmail, reportServerError } = vi.hoisted(() => ({
	sendInvitationEmail: vi.fn<(props: InvitationEmailProps) => Promise<void>>(),
	reportServerError: vi.fn()
}))
vi.mock('../../app/lib/email/invitation-email-sender.server', () => ({
	sendInvitationEmail
}))
vi.mock('../../app/lib/observability/report-server-error.server', () => ({
	reportServerError
}))

const PEOPLE = ['owner', 'admin', 'member', 'guest', 'stranger'] as const
type Person = (typeof PEOPLE)[number]

async function load() {
	return {
		schema: await import('../../app/db/schema'),
		db: (await import('../../app/db/client')).getDbClient(),
		sending:
			await import('../../app/lib/domain/invitation/send-invitation.server'),
		answering:
			await import('../../app/lib/domain/invitation/answer-invitation.server'),
		inProjects:
			await import('../../app/lib/domain/invitation/project-invitations.server'),
		rows: await import('../../app/lib/domain/invitation/invitation-rows.server'),
		organizations:
			await import('../../app/lib/domain/organization/organization-repository.server')
	}
}

let app: Awaited<ReturnType<typeof load>>
const ids = Object.fromEntries(
	PEOPLE.map((name) => [name, randomUUID()])
) as Record<Person, string>
const emailOf = (person: Person) => `${person}-${ids[person]}@invite.test`
const user = (person: Person, changes: Partial<User> = {}) =>
	({
		id: ids[person],
		email: emailOf(person),
		email_confirmed_at: '2026-01-01T00:00:00Z',
		...changes
	}) as User

let organizationId: string
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const ago = (time: number) => new Date(Date.now() - time)

const invite = (
	email = emailOf('guest'),
	{
		by = 'owner',
		role = 'member',
		organizationName
	}: {
		by?: Person
		role?: 'member' | 'admin'
		organizationName?: string
	} = {}
) =>
	app.sending.inviteToOrganization({
		organizationId,
		actorUserId: ids[by],
		email,
		role,
		organizationName,
		appUrl: 'https://vectreal.test'
	})

const invitations = () =>
	app.db
		.select()
		.from(app.schema.organizationInvitations)
		.where(
			eq(app.schema.organizationInvitations.organizationId, organizationId)
		)

const change = (
	id: string,
	values: Partial<typeof app.schema.organizationInvitations.$inferInsert>
) =>
	app.db
		.update(app.schema.organizationInvitations)
		.set(values)
		.where(eq(app.schema.organizationInvitations.id, id))

const roleOf = async (person: Person) =>
	(
		await app.db
			.select({ role: app.schema.organizationMemberships.role })
			.from(app.schema.organizationMemberships)
			.where(eq(app.schema.organizationMemberships.userId, ids[person]))
	).map(({ role }) => role)

/** Invites the guest and gives back the invitation. */
async function invited(role: 'member' | 'admin' = 'member') {
	await invite(emailOf('guest'), { role })
	return (await invitations())[0]
}

/** An invitation to projects, as inviting from a project writes it. */
async function invitedToProjects(names: string[]) {
	const { id } = await invited()
	const projects = await app.db
		.insert(app.schema.projects)
		.values(names.map((name) => ({ organizationId, name })))
		.returning()
	await change(id, { role: 'external' })
	await app.db.insert(app.schema.organizationInvitationProjects).values(
		projects.map((project) => ({
			invitationId: id,
			organizationId,
			projectId: project.id
		}))
	)
	return { id, projectIds: projects.map((project) => project.id) }
}

const limitSeats = (limitValue: number) =>
	app.db
		.insert(app.schema.orgLimitOverrides)
		.values({
			organizationId,
			limitKey: 'org_seats',
			limitValue: BigInt(limitValue)
		})
		.onConflictDoUpdate({
			target: [
				app.schema.orgLimitOverrides.organizationId,
				app.schema.orgLimitOverrides.limitKey
			],
			set: { limitValue: BigInt(limitValue) }
		})

const cleanUp = () =>
	app.db
		.delete(app.schema.organizations)
		.where(inArray(app.schema.organizations.ownerId, Object.values(ids)))

beforeAll(async () => {
	app = await load()
	await app.db.insert(app.schema.users).values(
		PEOPLE.map((name) => ({
			id: ids[name],
			name: `Name of ${name}`,
			email: emailOf(name)
		}))
	)
}, 60_000)

beforeEach(async () => {
	vi.stubEnv('PROJECT_SHARING_ENABLED', 'true')
	sendInvitationEmail.mockReset().mockResolvedValue()
	reportServerError.mockReset()
	await cleanUp()
	organizationId = randomUUID()
	const { db, schema } = app
	await db
		.insert(schema.organizations)
		.values({ id: organizationId, name: 'Nordform', ownerId: ids.owner })
	await db.insert(schema.organizationMemberships).values(
		(['owner', 'admin', 'member'] as const).map((role) => ({
			organizationId,
			userId: ids[role],
			role
		}))
	)
	await db
		.insert(schema.orgSubscriptions)
		.values({ organizationId, plan: 'business', billingState: 'active' })
})

afterAll(async () => {
	vi.unstubAllEnvs()
	await cleanUp()
	await app.db
		.delete(app.schema.users)
		.where(inArray(app.schema.users.id, Object.values(ids)))
})

describe('inviting', () => {
	it('answers the same for an address with and without an account', async () => {
		const known = await invite(emailOf('guest'))
		const unknown = await invite('nobody@invite.test')

		expect(known).toEqual(unknown)
		expect(await roleOf('guest')).toEqual([])
		expect(sendInvitationEmail).toHaveBeenCalledTimes(2)
	})

	it('sends who invites, to what, and a link to the page', async () => {
		const { id, expiresAt } = await invited('admin')

		expect(sendInvitationEmail).toHaveBeenCalledWith({
			offer: {
				inviter: 'Name of owner',
				organization: 'Nordform',
				role: 'admin'
			},
			inviterEmail: emailOf('owner'),
			recipient: emailOf('guest'),
			invitationUrl: `https://vectreal.test/invite/${id}`,
			expiresAt
		})
		expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 6.9 * DAY)
	})

	it.each(['member', 'stranger'] as const)('refuses a %s', async (by) => {
		await expect(invite(emailOf('guest'), { by })).rejects.toThrow()
		expect(await invitations()).toEqual([])
	})

	it('says when somebody is in the organization already', async () => {
		await expect(invite(emailOf('admin').toUpperCase())).rejects.toThrow(
			'already in the organization'
		)
	})

	it('renews the invitation an address has, whatever its spelling', async () => {
		const { id } = await invited()
		await change(id, { lastSentAt: ago(2 * DAY), expiresAt: ago(DAY) })
		await invite(` ${emailOf('guest').toUpperCase()} `, {
			by: 'admin',
			role: 'admin'
		})

		const [renewed, ...others] = await invitations()
		expect(others).toEqual([])
		expect(renewed).toMatchObject({
			id,
			role: 'admin',
			invitedBy: ids.admin,
			sentCount: 2
		})
		expect(renewed.expiresAt.getTime()).toBeGreaterThan(Date.now())
	})

	it('keeps the invitation when its email fails, and says so', async () => {
		sendInvitationEmail.mockRejectedValue(new Error('mail is down'))

		expect(await invite()).toEqual({ emailSent: false })
		expect(await invitations()).toMatchObject([{ emailFailed: true }])
		expect(reportServerError).toHaveBeenCalled()
	})

	it('does nothing while the switch is off', async () => {
		vi.stubEnv('PROJECT_SHARING_ENABLED', '')
		await expect(invite()).rejects.toThrow("can't invite people right now")
		expect(await invitations()).toEqual([])
	})

	describe('and somebody invited is added directly', () => {
		const add = (person: Person) => {
			vi.stubEnv('PROJECT_SHARING_ENABLED', '')
			return app.organizations.inviteOrganizationMember(
				organizationId,
				ids.owner,
				ids[person],
				'member'
			)
		}

		it('takes the seat their invitation held, and settles it', async () => {
			await limitSeats(4)
			const { id } = await invited()
			await expect(add('stranger')).rejects.toThrow('Seat limit')
			await add('guest')

			expect(await roleOf('guest')).toEqual(['member'])
			expect(await app.sending.listInvitations(organizationId)).toEqual([])
			expect(
				await app.answering.viewInvitation(id, user('guest'))
			).toMatchObject({ kind: 'joined' })
			vi.stubEnv('PROJECT_SHARING_ENABLED', 'true')
			await change(id, { lastSentAt: ago(2 * MINUTE) })
			await expect(
				app.sending.resendInvitation({
					organizationId,
					actorUserId: ids.owner,
					invitationId: id,
					appUrl: 'https://vectreal.test'
				})
			).rejects.toThrow('already answered')
		})

		it('lists them once, also when they had declined', async () => {
			const { id } = await invited()
			await app.answering.declineInvitation(id, user('guest'))
			expect(await app.sending.listInvitations(organizationId)).toHaveLength(1)
			await add('guest')
			expect(await app.sending.listInvitations(organizationId)).toEqual([])
		})

		it('waits for somebody taking the last seat, then refuses', async () => {
			await limitSeats(4)
			const { lockOrganizations } =
				await import('../../app/lib/domain/organization/end-organization.server')
			let added: Promise<unknown> | undefined

			await app.db.transaction(async (tx) => {
				await lockOrganizations(tx, [organizationId])
				await tx.insert(app.schema.organizationMemberships).values({
					organizationId,
					userId: ids.guest,
					role: 'member'
				})
				added = add('stranger').catch((error: Error) => error.message)
				await Promise.race([
					added,
					new Promise((done) => setTimeout(done, 1500))
				])
			})

			expect(await added).toContain('Seat limit')
			expect(await roleOf('stranger')).toEqual([])
		})
	})

	it('counts open invitations as seats, not expired ones', async () => {
		await limitSeats(4)
		const { id } = await invited()
		await expect(invite('second@invite.test')).rejects.toThrow('Seat limit')

		await change(id, { expiresAt: ago(1) })
		await invite('second@invite.test')
		expect(await invitations()).toHaveLength(2)
	})

	it('waits for a removal in progress, then refuses the removed', async () => {
		const { db, schema } = app
		const { lockOrganizations } =
			await import('../../app/lib/domain/organization/end-organization.server')
		let sent: Promise<unknown> | undefined

		await db.transaction(async (tx) => {
			await lockOrganizations(tx, [organizationId])
			await tx
				.delete(schema.organizationMemberships)
				.where(eq(schema.organizationMemberships.userId, ids.admin))
			sent = invite(emailOf('guest'), { by: 'admin' }).catch(
				(error: Error) => error.message
			)
			// Long enough to get through, if nothing held it.
			await Promise.race([sent, new Promise((done) => setTimeout(done, 1500))])
		})

		expect(await sent).toContain('not found')
		expect(await invitations()).toEqual([])
	})
})

describe('the limits on emails', () => {
	it('waits a minute between two to one address', async () => {
		const { id } = await invited()
		await expect(invite()).rejects.toThrow('Wait a minute')

		await change(id, { lastSentAt: ago(2 * MINUTE) })
		await invite()
		expect(sendInvitationEmail).toHaveBeenCalledTimes(2)
	})

	it('sends five to an address, also when withdrawn in between', async () => {
		const { id } = await invited()
		await change(id, { sentCount: 4, lastSentAt: ago(2 * MINUTE) })
		await app.sending.withdrawInvitation({
			organizationId,
			actorUserId: ids.owner,
			invitationId: id
		})
		await invite()
		const next = (await invitations()).find((row) => row.id !== id)
		await change(next?.id ?? '', { lastSentAt: ago(2 * MINUTE) })

		await expect(invite()).rejects.toThrow('got 5 invitation emails')
	})

	it('starts counting again after a week', async () => {
		const { id } = await invited()
		await change(id, { sentCount: 5, lastSentAt: ago(8 * DAY) })
		await invite()
		expect(await invitations()).toMatchObject([{ sentCount: 1 }])
	})

	it('sends fifty a day from one organization', async () => {
		const { id } = await invited()
		await change(id, { sentCount: 49 })
		await invite('fiftieth@invite.test')
		await expect(invite('one-more@invite.test')).rejects.toThrow('50')
	})
})

describe('answering', () => {
	it('shows the offer to the invited person', async () => {
		const { id } = await invited()

		expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
			kind: 'offer',
			canJoin: true,
			email: emailOf('guest'),
			offer: {
				inviter: 'Name of owner',
				organization: 'Nordform',
				role: 'member'
			}
		})
	})

	it('still leads there once the sender is gone', async () => {
		await invite(emailOf('guest'), { by: 'admin' })
		const [{ id }] = await invitations()
		await app.answering.joinOrganization(id, user('guest'))
		await app.organizations.changeOrganizationMembership(
			organizationId,
			ids.admin,
			{ type: 'leave' }
		)

		expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
			kind: 'joined',
			organizationId
		})
		expect(await app.answering.viewInvitation(id, user('stranger'))).toEqual({
			kind: 'not-valid'
		})
	})

	it('adds them once, and the link then leads to the organization', async () => {
		const { id } = await invited('admin')
		const join = () => app.answering.joinOrganization(id, user('guest'))

		expect(await Promise.all([join(), join()])).toContainEqual({
			organizationId
		})
		expect(await roleOf('guest')).toEqual(['admin'])
		expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
			kind: 'joined',
			organizationId
		})
	})

	it.each([
		['another account', user('stranger')],
		['an unconfirmed address', user('guest', { email_confirmed_at: undefined })]
	])('refuses %s, without naming the invited address', async (_, other) => {
		const { id } = await invited()

		expect(await app.answering.viewInvitation(id, other)).toEqual({
			kind: 'other-address',
			email: other.email
		})
		expect(await app.answering.joinOrganization(id, other)).toBeNull()
		await app.answering.declineInvitation(id, other)
		expect(await roleOf('guest')).toEqual([])
		expect(await invitations()).toMatchObject([
			{ acceptedAt: null, declinedAt: null }
		])
	})

	it.each(['withdrawnAt', 'declinedAt', 'expiresAt'] as const)(
		'lets nobody in once %s has passed',
		async (date) => {
			const { id } = await invited()
			await change(id, { [date]: ago(1) })

			expect(await app.answering.joinOrganization(id, user('guest'))).toBeNull()
			expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
				kind: 'not-valid'
			})
			expect(await roleOf('guest')).toEqual([])
		}
	)

	it.each(['member', null] as const)(
		'lets nobody in once its sender is %s',
		async (role) => {
			await invite(emailOf('guest'), { by: 'admin' })
			const [{ id }] = await invitations()
			const { organizationMemberships } = app.schema
			const theirs = eq(organizationMemberships.userId, ids.admin)
			await (role
				? app.db.update(organizationMemberships).set({ role }).where(theirs)
				: app.db.delete(organizationMemberships).where(theirs))

			expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
				kind: 'not-valid'
			})
			expect(await app.answering.joinOrganization(id, user('guest'))).toBeNull()
			expect(await roleOf('guest')).toEqual([])
		}
	)

	it.each(['not-an-id', randomUUID()])('knows no invitation %s', async (id) => {
		expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
			kind: 'not-valid'
		})
		expect(await app.answering.joinOrganization(id, user('guest'))).toBeNull()
	})

	it.each([
		['the switch is off', () => vi.stubEnv('PROJECT_SHARING_ENABLED', '')],
		['the bill is unpaid', () => setPlan('business', 'unpaid')],
		['the plan has no team', () => setPlan('free', 'none')],
		['no seat is free', () => limitSeats(3)]
	])('waits while %s, and can still be declined', async (_, close) => {
		const { id } = await invited()
		await close()

		expect(await app.answering.joinOrganization(id, user('guest'))).toBeNull()
		expect(await app.answering.viewInvitation(id, user('guest'))).toMatchObject(
			{ kind: 'offer', canJoin: false }
		)
		expect(await roleOf('guest')).toEqual([])

		await app.answering.declineInvitation(id, user('guest'))
		expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
			kind: 'not-valid'
		})
	})

	it('gives the last seat to one of two people', async () => {
		await invite(emailOf('guest'))
		await invite(emailOf('stranger'))
		await limitSeats(4)

		await Promise.all(
			(await invitations()).map(({ id, email }) =>
				app.answering.joinOrganization(
					id,
					user(email === emailOf('guest') ? 'guest' : 'stranger')
				)
			)
		)
		const joined = [await roleOf('guest'), await roleOf('stranger')].flat()
		expect(joined).toEqual(['member'])
	})
})

const setPlan = (plan: 'free' | 'business', billingState: 'none' | 'unpaid') =>
	app.db
		.update(app.schema.orgSubscriptions)
		.set({ plan, billingState })
		.where(eq(app.schema.orgSubscriptions.organizationId, organizationId))

describe('an invitation to projects', () => {
	it('adds an external person to these projects only', async () => {
		const { id, projectIds } = await invitedToProjects(['Chairs', 'Lamps'])
		await app.db
			.insert(app.schema.projects)
			.values({ organizationId, name: 'Other' })

		expect(await app.answering.viewInvitation(id, user('guest'))).toMatchObject(
			{
				offer: { role: 'external', projects: ['Chairs', 'Lamps'] }
			}
		)
		await app.answering.joinOrganization(id, user('guest'))

		expect(await roleOf('guest')).toEqual(['external'])
		const added = await app.db
			.select()
			.from(app.schema.projectMembers)
			.where(eq(app.schema.projectMembers.userId, ids.guest))
		expect(added.map(({ projectId }) => projectId).sort()).toEqual(
			projectIds.sort()
		)
	})

	it('is over when its projects are gone', async () => {
		const { id, projectIds } = await invitedToProjects(['Chairs'])
		await app.db
			.delete(app.schema.projects)
			.where(inArray(app.schema.projects.id, projectIds))

		expect(await app.answering.joinOrganization(id, user('guest'))).toBeNull()
		expect(await app.answering.viewInvitation(id, user('guest'))).toEqual({
			kind: 'not-valid'
		})
		expect(await roleOf('guest')).toEqual([])
	})

	describe('sent from a project', () => {
		let chairs: string
		let lamps: string
		beforeEach(async () => {
			const rows = await app.db
				.insert(app.schema.projects)
				.values(
					['Chairs', 'Lamps'].map((name) => ({
						organizationId,
						name,
						access: 'private' as const
					}))
				)
				.returning()
			;[chairs, lamps] = rows.map(({ id }) => id)
		})

		const inviteInto = (
			projectId: string,
			{
				email = emailOf('guest'),
				by = 'owner'
			}: { email?: string | string[]; by?: Person } = {}
		) =>
			app.db
				.transaction((tx) =>
					app.inProjects.inviteToProject(tx, {
						organizationId,
						actorUserId: ids[by],
						projectId,
						emails: [email].flat()
					})
				)
				.then((toSend) =>
					app.sending.sendInvitations(toSend, 'https://vectreal.test')
				)
		const projectsOf = async (person: Person) =>
			(
				await app.db
					.select()
					.from(app.schema.projectMembers)
					.where(eq(app.schema.projectMembers.userId, ids[person]))
			)
				.map(({ projectId }) => projectId)
				.sort()
		const waitAMinute = async () =>
			change((await invitations())[0].id, { lastSentAt: ago(2 * MINUTE) })
		const join = async () =>
			app.answering.joinOrganization((await invitations())[0].id, user('guest'))

		it('brings somebody new into this project only', async () => {
			expect(await inviteInto(chairs)).toEqual({ failed: 0 })
			expect(sendInvitationEmail).toHaveBeenCalledWith(
				expect.objectContaining({
					offer: expect.objectContaining({
						role: 'external',
						projects: ['Chairs']
					})
				})
			)
			await join()
			expect(await roleOf('guest')).toEqual(['external'])
			expect(await projectsOf('guest')).toEqual([chairs])
		})

		it('adds a member at once, who stays one, without an email', async () => {
			const email = emailOf('member').toUpperCase()
			await inviteInto(chairs, { email })
			await inviteInto(chairs, { email })

			expect(await roleOf('member')).toEqual(['member'])
			expect(await projectsOf('member')).toEqual([chairs])
			expect(sendInvitationEmail).not.toHaveBeenCalled()
		})

		it('takes all addresses or none, and each once', async () => {
			const [one, two] = ['one@invite.test', 'two@invite.test']
			await limitSeats(4)
			await expect(
				inviteInto(chairs, { email: [emailOf('member'), one, two] })
			).rejects.toThrow('Seat limit')
			expect(await invitations()).toEqual([])
			expect(await projectsOf('member')).toEqual([])
			expect(sendInvitationEmail).not.toHaveBeenCalled()

			await limitSeats(10)
			let [now, most] = [0, 0]
			sendInvitationEmail.mockImplementation(async () => {
				most = Math.max(most, ++now)
				await new Promise((done) => setTimeout(done, 20))
				now--
			})
			await inviteInto(chairs, { email: ['a@invite.test', 'b@invite.test'] })
			// Resend takes ten a second, so never all at once.
			expect([sendInvitationEmail.mock.calls.length, most]).toEqual([2, 1])

			sendInvitationEmail.mockClear()
			await inviteInto(chairs, { email: [one, ' ONE@invite.test '] })
			expect(sendInvitationEmail).toHaveBeenCalledTimes(1)
			await expect(inviteInto(chairs, { email: one })).rejects.toThrow(one)
		})

		describe('and taken back', () => {
			const takeBack = async (projectId: string, by: Person = 'owner') => {
				const [{ id }] = await invitations()
				await app.db.transaction((tx) =>
					app.inProjects.takeProjectOutOfInvitations(tx, {
						organizationId,
						projectId,
						actorUserId: ids[by],
						invitationIds: [id]
					})
				)
			}
			const listed = async (projectId: string) =>
				(await app.inProjects.listProjectInvitations(projectId)).map(
					({ email }) => email
				)

			it('lives on for the other project, then ends', async () => {
				await inviteInto(chairs)
				await waitAMinute()
				await inviteInto(lamps)
				vi.stubEnv('PROJECT_SHARING_ENABLED', '')

				await takeBack(chairs)
				expect(await listed(chairs)).toEqual([])
				expect(await listed(lamps)).toEqual([emailOf('guest')])
				expect(await invitations()).toMatchObject([{ withdrawnAt: null }])

				await takeBack(lamps)
				expect(await invitations()).toMatchObject([
					{ withdrawnAt: expect.any(Date) }
				])
			})

			it('leaves one for the organization', async () => {
				await invite()
				await waitAMinute()
				await inviteInto(chairs)
				await takeBack(chairs)
				expect(await invitations()).toMatchObject([
					{ role: 'member', withdrawnAt: null }
				])
			})

			it('says so when it was accepted meanwhile', async () => {
				await inviteInto(chairs)
				await join()
				await expect(takeBack(chairs)).rejects.toThrow('meanwhile')
				expect(await projectsOf('guest')).toEqual([chairs])
			})

			it('touches nothing for a project it never named', async () => {
				await inviteInto(chairs)
				await expect(takeBack(lamps)).rejects.toThrow('meanwhile')
				expect(await listed(chairs)).toEqual([emailOf('guest')])
			})

			it('refuses a member, whatever they made', async () => {
				await inviteInto(chairs)
				await expect(takeBack(chairs, 'member')).rejects.toThrow()
				expect(await listed(chairs)).toEqual([emailOf('guest')])
			})
		})

		it('is listed with its projects, and not sent again without any', async () => {
			await inviteInto(lamps)
			await waitAMinute()
			await inviteInto(chairs)
			await waitAMinute()
			const [listed] = await app.sending.listInvitations(organizationId)
			expect(listed).toMatchObject({
				role: 'external',
				projects: [
					{ id: chairs, name: 'Chairs' },
					{ id: lamps, name: 'Lamps' }
				]
			})

			await app.db
				.delete(app.schema.projects)
				.where(inArray(app.schema.projects.id, [chairs, lamps]))
			sendInvitationEmail.mockClear()
			await expect(
				app.sending.resendInvitation({
					organizationId,
					actorUserId: ids.owner,
					invitationId: listed.id,
					appUrl: 'https://vectreal.test'
				})
			).rejects.toThrow('are gone')
			expect(sendInvitationEmail).not.toHaveBeenCalled()
		})

		it('gathers projects in one invitation', async () => {
			await inviteInto(chairs)
			await waitAMinute()
			await inviteInto(lamps)
			expect(await invitations()).toHaveLength(1)
			await join()
			expect(await projectsOf('guest')).toEqual([chairs, lamps].sort())
		})

		it.each(['first', 'second'])(
			'keeps member and project, with the organization %s',
			async (order) => {
				if (order === 'first') await invite()
				else await inviteInto(chairs)
				await waitAMinute()
				if (order === 'first') await inviteInto(chairs)
				else await invite()

				await join()
				expect(await roleOf('guest')).toEqual(['member'])
				expect(await projectsOf('guest')).toEqual([chairs])
			}
		)

		it('brings back no role or project of an expired one', async () => {
			await invite(emailOf('guest'), { role: 'admin' })
			await waitAMinute()
			await inviteInto(lamps)
			await waitAMinute()
			await change((await invitations())[0].id, { expiresAt: ago(1) })
			await inviteInto(chairs)
			await join()
			expect(await roleOf('guest')).toEqual(['external'])
			expect(await projectsOf('guest')).toEqual([chairs])
		})

		it('sends an expired one again as it was', async () => {
			await inviteInto(chairs)
			await waitAMinute()
			const [{ id }] = await invitations()
			await change(id, { expiresAt: ago(1) })
			await app.sending.resendInvitation({
				organizationId,
				actorUserId: ids.owner,
				invitationId: id,
				appUrl: 'https://vectreal.test'
			})
			await join()
			expect(await projectsOf('guest')).toEqual([chairs])
		})

		it.each(['member', 'stranger'] as const)('refuses a %s', async (by) => {
			for (const person of ['guest', 'admin'] as const) {
				await expect(
					inviteInto(chairs, { email: emailOf(person), by })
				).rejects.toThrow()
			}
			expect(await invitations()).toEqual([])
			expect(await projectsOf('admin')).toEqual([])
		})

		it('refuses a project of another organization', async () => {
			const [other] = await app.db
				.insert(app.schema.organizations)
				.values({ name: 'Other', ownerId: ids.stranger })
				.returning()
			const [theirs] = await app.db
				.insert(app.schema.projects)
				.values({ organizationId: other.id, name: 'Theirs' })
				.returning()
			for (const person of ['guest', 'member'] as const) {
				await expect(
					inviteInto(theirs.id, { email: emailOf(person) })
				).rejects.toThrow('Project not found')
			}
			expect(await invitations()).toEqual([])
		})

		it('adds nobody while the switch is off', async () => {
			vi.stubEnv('PROJECT_SHARING_ENABLED', '')
			for (const person of ['guest', 'member'] as const) {
				await expect(
					inviteInto(chairs, { email: emailOf(person) })
				).rejects.toThrow("can't invite people right now")
			}
			expect(await projectsOf('member')).toEqual([])
		})
	})
})

describe('taking one back', () => {
	const withdraw = (invitationId: string, by: Person) =>
		app.sending.withdrawInvitation({
			organizationId,
			actorUserId: ids[by],
			invitationId
		})

	it('works for whoever may invite, with the switch off too', async () => {
		const { id } = await invited()
		vi.stubEnv('PROJECT_SHARING_ENABLED', '')
		await expect(withdraw(id, 'member')).rejects.toThrow()
		await withdraw(id, 'admin')

		expect(await app.sending.listInvitations(organizationId)).toEqual([])
		vi.stubEnv('PROJECT_SHARING_ENABLED', 'true')
		expect(await app.answering.joinOrganization(id, user('guest'))).toBeNull()
	})

	it('reaches no invitation of another organization', async () => {
		const { id } = await invited()
		const [other] = await app.db
			.insert(app.schema.organizations)
			.values({ name: 'Other', ownerId: ids.stranger })
			.returning()
		await app.db.insert(app.schema.organizationMemberships).values({
			organizationId: other.id,
			userId: ids.stranger,
			role: 'owner'
		})
		const theirs = {
			organizationId: other.id,
			actorUserId: ids.stranger,
			invitationId: id
		}

		await expect(app.sending.withdrawInvitation(theirs)).rejects.toThrow()
		await expect(
			app.sending.resendInvitation({ ...theirs, appUrl: 'https://x.test' })
		).rejects.toThrow()
		expect(await invitations()).toMatchObject([{ withdrawnAt: null }])
	})

	it('happens to all somebody sent, and only to theirs', async () => {
		await invite('one@invite.test', { by: 'admin' })
		await invite('two@invite.test', { by: 'owner' })
		await app.db.transaction((tx) =>
			app.rows.withdrawInvitationsFrom(tx, [organizationId], ids.admin)
		)

		expect(await app.sending.listInvitations(organizationId)).toMatchObject([
			{ email: 'two@invite.test' }
		])
	})
})

describe('when the sender changes', () => {
	const changeRole = (
		change: Parameters<
			typeof app.organizations.changeOrganizationMembership
		>[2],
		by: Person = 'owner'
	) =>
		app.organizations.changeOrganizationMembership(
			organizationId,
			ids[by],
			change
		)
	const open = async () =>
		(await app.sending.listInvitations(organizationId)).map(
			({ email, invitedBy }) => [email, invitedBy]
		)

	it.each([
		['are removed', () => changeRole({ type: 'remove', userId: ids.admin })],
		['leave', () => changeRole({ type: 'leave' }, 'admin')],
		[
			'may not invite anymore',
			() => changeRole({ type: 'set-role', userId: ids.admin, role: 'member' })
		]
	])('withdraws what they sent once they %s', async (_, change) => {
		await invite('one@invite.test', { by: 'admin' })
		await invite('two@invite.test', { by: 'owner' })
		await change()

		expect(await open()).toEqual([['two@invite.test', ids.owner]])
	})

	it('withdraws and still counts what somebody sent whose account is gone', async () => {
		const { deleteAccount } =
			await import('../../app/lib/domain/user/account-deletion.server')
		const { users, organizationMemberships } = app.schema
		const sender = randomUUID()
		await app.db.insert(users).values({
			id: sender,
			name: 'Gone',
			email: `gone-${sender}@invite.test`
		})
		await app.db
			.insert(organizationMemberships)
			.values({ organizationId, userId: sender, role: 'admin' })
		await app.sending.inviteToOrganization({
			organizationId,
			actorUserId: sender,
			email: emailOf('guest'),
			role: 'member',
			appUrl: 'https://vectreal.test'
		})
		await deleteAccount(sender, [])

		expect(await invitations()).toMatchObject([
			{ invitedBy: null, withdrawnAt: expect.any(Date) }
		])
		await expect(invite()).rejects.toThrow('just now')
	})

	it('keeps what an admin sent who becomes an owner', async () => {
		await invite('one@invite.test', { by: 'admin' })
		await changeRole({ type: 'set-role', userId: ids.admin, role: 'owner' })

		expect(await open()).toEqual([['one@invite.test', ids.admin]])
	})

	it('hands what an owner sent to the next one', async () => {
		const { id } = await invited()
		await changeRole({ type: 'hand-over', userId: ids.member })

		expect(await open()).toEqual([[emailOf('guest'), ids.member]])
		expect(
			await app.answering.joinOrganization(id, user('guest'))
		).not.toBeNull()
	})
})

describe('an organization without a name', () => {
	it('sends nothing under "My Organization"', async () => {
		const { organizations } = app.schema
		const name = (value: string) =>
			app.db
				.update(organizations)
				.set({ name: value })
				.where(eq(organizations.id, organizationId))
		const { id } = await invited()
		await change(id, { lastSentAt: ago(2 * MINUTE) })
		await name('  ')
		await expect(invite('other@invite.test')).rejects.toThrow('a name')
		await name(' my organization')
		await expect(invite('other@invite.test')).rejects.toThrow('a name')
		await expect(
			app.sending.resendInvitation({
				organizationId,
				actorUserId: ids.owner,
				invitationId: id,
				appUrl: 'https://vectreal.test'
			})
		).rejects.toThrow('a name')
		expect(sendInvitationEmail).toHaveBeenCalledTimes(1)
	})

	it('takes its first name with the invitation, or not at all', async () => {
		const { organizations } = app.schema
		const here = eq(organizations.id, organizationId)
		const named = async () =>
			(await app.db.select().from(organizations).where(here))[0].name
		await app.db
			.update(organizations)
			.set({ name: 'My Organization' })
			.where(here)

		await expect(
			invite(emailOf('member'), { organizationName: 'Nordfrom' })
		).rejects.toThrow('already in')
		expect(await named()).toBe('My Organization')

		await invite(emailOf('guest'), { organizationName: 'Nordform' })
		expect(await named()).toBe('Nordform')
		expect(sendInvitationEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				offer: expect.objectContaining({ organization: 'Nordform' })
			})
		)
	})
})

describe('what is kept', () => {
	it('lists one row for somebody invited again, from anywhere', async () => {
		const [{ id: projectId }] = await app.db
			.insert(app.schema.projects)
			.values({ organizationId, name: 'Chairs' })
			.returning()
		const again = {
			organization: () => invite(),
			project: () =>
				app.db.transaction((tx) =>
					app.inProjects.inviteToProject(tx, {
						organizationId,
						projectId,
						actorUserId: ids.owner,
						emails: [emailOf('guest')]
					})
				)
		}
		const ends = [
			{ declinedAt: ago(1) },
			{ withdrawnAt: ago(1) },
			{ expiresAt: ago(1) }
		]
		for (const [from, send] of Object.entries(again)) {
			for (const end of ends) {
				await app.db
					.delete(app.schema.organizationInvitations)
					.where(
						eq(
							app.schema.organizationInvitations.organizationId,
							organizationId
						)
					)
				const { id } = await invited()
				await change(id, { ...end, lastSentAt: ago(2 * MINUTE) })
				await send()
				const listed = await app.sending.listInvitations(organizationId)
				expect(listed, from + JSON.stringify(end)).toMatchObject([
					{ email: emailOf('guest'), state: 'open' }
				])
				expect(listed).toHaveLength(1)
			}
		}
	})

	it('lists the last word on each address', async () => {
		const { id } = await invited()
		await change(id, { declinedAt: ago(1), lastSentAt: ago(2 * MINUTE) })
		expect(await app.sending.listInvitations(organizationId)).toMatchObject([
			{ id, state: 'declined' }
		])

		await invite()
		expect(await app.sending.listInvitations(organizationId)).toMatchObject([
			{ email: emailOf('guest'), state: 'open' }
		])
	})

	it('deletes what was over for thirty days, and nothing younger', async () => {
		await invite('declined@invite.test')
		await invite('expired@invite.test')
		await invite('young@invite.test')
		const [declined, expired, young] = await invitations()
		await change(declined.id, { declinedAt: ago(31 * DAY) })
		await change(expired.id, { expiresAt: ago(31 * DAY) })
		await change(young.id, { expiresAt: ago(29 * DAY) })

		await app.rows.deleteOldInvitations(app.db)
		expect((await invitations()).map(({ id }) => id)).toEqual([young.id])
	})
})
