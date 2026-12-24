// @vitest-environment jsdom
/**
 * What each role may do to each other one, read off the menu, and that the
 * drawers post what the page's action expects and keep a refusal in view.
 */
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PeopleSection, type OrganizationPerson } from './people-section'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { ListedInvitation } from '../../lib/domain/invitation/invitation-state'
import type { ComponentProps } from 'react'

vi.mock('../upgrade/limit-notice', () => ({
	LimitNotice: ({ title }: { title: string }) => <p>{title}</p>
}))
const { toast } = vi.hoisted(() => ({
	toast: { success: vi.fn(), error: vi.fn() }
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const person = (name: string, role: MembershipRole): OrganizationPerson => ({
	membership: { id: `membership-${name}`, role },
	user: { id: `id-${name}`, name, email: `${name.toLowerCase()}@test.example` }
})

const named = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		id: `project-${index}`,
		name: `P${index + 1}`
	}))

const TEAM = [
	person('Olga', 'owner'),
	person('Adam', 'admin'),
	person('Mia', 'member')
]

function show({
	as,
	members = TEAM,
	canManageRoles = as !== 'member',
	canAssignRoles = true,
	answer = { success: true, message: 'Done.' },
	afterAnswer = members,
	...rest
}: {
	as: MembershipRole
	members?: typeof TEAM
	canManageRoles?: boolean
	canAssignRoles?: boolean
	answer?: object | Promise<object>
	afterAnswer?: typeof TEAM
} & Partial<
	Pick<
		ComponentProps<typeof PeopleSection>,
		'invitations' | 'sendsInvitations' | 'organizationName' | 'canInvite'
	>
>) {
	const onConfirm = vi.fn()
	const posted: Record<string, string>[] = []
	const viewer = members.find(({ membership }) => membership.role === as)
	const Page = () => (
		<PeopleSection
			members={useLoaderData<typeof TEAM>()}
			viewer={{ id: viewer?.user.id ?? '', role: as }}
			organizationName="Nordform"
			canInvite={as !== 'member'}
			canManageRoles={canManageRoles}
			canAssignRoles={canAssignRoles}
			onConfirm={onConfirm}
			{...rest}
		/>
	)
	const routes = [
		{
			id: 'page',
			path: '/',
			loader: () => afterAnswer,
			action: async ({ request }: { request: Request }) => {
				posted.push(
					Object.fromEntries(await request.formData()) as Record<string, string>
				)
				return answer
			},
			element: <Page />
		}
	]
	const hydrationData = { loaderData: { page: members } }
	render(
		<RouterProvider router={createMemoryRouter(routes, { hydrationData })} />
	)
	return { onConfirm, posted }
}

function menuOf(name: string): string[] {
	const trigger = screen.queryByRole('button', { name: `Actions for ${name}` })
	if (!trigger) return []
	fireEvent.keyDown(trigger, { key: 'Enter' })
	const items = screen
		.getAllByRole('menuitem')
		.map((item) => item.textContent ?? '')
	fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
	return items
}

const choose = (name: string, item: string) => {
	fireEvent.keyDown(
		screen.getByRole('button', { name: `Actions for ${name}` }),
		{ key: 'Enter' }
	)
	fireEvent.click(screen.getByRole('menuitem', { name: item }))
}

const press = (
	name: string,
	scope: Pick<typeof screen, 'getByRole'> = screen
) =>
	act(async () => {
		fireEvent.click(scope.getByRole('button', { name }))
	})

describe('the menu on a person', () => {
	const ALL = ['Change role', 'Make owner', 'Remove']

	it.each<[MembershipRole, string, string[]]>([
		// The only owner cannot step down, so there is nothing to offer.
		['owner', 'Olga', []],
		['owner', 'Adam', ALL],
		['owner', 'Mia', ALL],
		['admin', 'Olga', []],
		['admin', 'Adam', []],
		['admin', 'Mia', ['Change role', 'Remove']],
		['member', 'Olga', []],
		['member', 'Adam', []],
		['member', 'Mia', []]
	])('as %s, on %s: %j', (as, name, items) => {
		show({ as })
		expect(menuOf(name)).toEqual(items)
	})

	it('lets one of two owners change their own role', () => {
		show({ as: 'owner', members: [...TEAM, person('Oskar', 'owner')] })
		expect(menuOf('Olga')).toEqual(['Change role'])
		expect(menuOf('Oskar')).toEqual(['Change role', 'Remove'])
	})

	it('still hands over and removes where roles cannot be managed', () => {
		show({ as: 'owner', canManageRoles: false })
		expect(menuOf('Mia')).toEqual(['Make owner', 'Remove'])
	})

	it('asks before removing or handing over', () => {
		const { onConfirm } = show({ as: 'owner' })
		choose('Mia', 'Remove')
		choose('Adam', 'Make owner')
		expect(onConfirm.mock.calls.map(([action]) => action.fields)).toEqual([
			{ intent: 'remove-member', targetUserId: 'id-Mia' },
			{ intent: 'make-owner', targetUserId: 'id-Adam' }
		])
	})
})

describe('the drawers', () => {
	it('invites with the chosen role, then closes', async () => {
		const { posted } = show({ as: 'owner' })
		await press('Invite')
		fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), {
			target: { value: 'nina@test.example' }
		})
		await press('Admin')
		await press('Invite', within(screen.getByRole('dialog')))
		expect(posted).toEqual([
			{
				intent: 'invite-member',
				email: 'nina@test.example',
				role: 'admin',
				csrf: 'token'
			}
		])
		expect(screen.queryByRole('textbox', { name: 'Email' })).toBeNull()
	})

	it('keeps a refusal and what was typed', async () => {
		show({ as: 'owner', answer: { error: 'No account for this address.' } })
		await press('Invite')
		fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), {
			target: { value: 'nina@test.example' }
		})
		await press('Invite', within(screen.getByRole('dialog')))
		expect(screen.getByRole('alert').textContent).toContain('No account')
		expect(screen.getByRole('textbox', { name: 'Email' })).toHaveProperty(
			'value',
			'nina@test.example'
		)
	})

	it('changes a role, and offers owner to owners only', async () => {
		const { posted } = show({ as: 'admin' })
		choose('Mia', 'Change role')
		expect(screen.queryByRole('button', { name: /^Owner/ })).toBeNull()
		await press('Admin')
		await press('Save')
		expect(posted).toEqual([
			{
				intent: 'update-role',
				targetUserId: 'id-Mia',
				role: 'admin',
				csrf: 'token'
			}
		])
	})

	it('hands the focus to Invite when the menu went with the old role', async () => {
		show({
			as: 'admin',
			afterAnswer: [TEAM[0], TEAM[1], person('Mia', 'admin')]
		})
		choose('Mia', 'Change role')
		await press('Admin')
		await press('Save')
		expect(menuOf('Mia')).toEqual([])
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole('button', { name: 'Invite' })
			)
		)
	})

	it('offers owner to an owner', async () => {
		show({ as: 'owner' })
		choose('Mia', 'Change role')
		expect(screen.getByRole('button', { name: /^Owner/ })).toBeTruthy()
	})

	it('offers no role where the plan has none', async () => {
		show({ as: 'owner', canAssignRoles: false })
		await press('Invite')
		expect(screen.queryByRole('button', { name: /^Admin/ })).toBeNull()
	})

	it.each([
		[
			'a wrong address',
			{
				error: 'Validation failed',
				fieldErrors: { email: 'Enter a valid email.' }
			},
			'Enter a valid email.'
		],
		[
			'a full organization',
			{ error: 'Seat limit', notice: { title: 'No seats left' } },
			'No seats left'
		]
	])('says so for %s', async (_case, answer, text) => {
		show({ as: 'owner', answer })
		await press('Invite')
		await press('Invite', within(screen.getByRole('dialog')))
		expect(screen.getByText(text)).toBeTruthy()
	})

	it('stays open until the answer is there, and opens fresh after', async () => {
		let refuse = (_answer: object) => {}
		const answer = new Promise<object>((resolve) => (refuse = resolve))
		show({ as: 'owner', answer })
		await press('Invite')
		await press('Invite', within(screen.getByRole('dialog')))

		await press('Close')
		expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty(
			'disabled',
			true
		)
		await act(async () => refuse({ error: 'No account for this address.' }))
		expect(screen.getByRole('alert').textContent).toContain('No account')

		await press('Cancel')
		await press('Invite')
		expect(screen.queryByRole('alert')).toBeNull()
	})
})

describe('somebody external', () => {
	const emil = person('Emil', 'external')
	const members = [...TEAM, emil]
	beforeEach(() => vi.clearAllMocks())

	it.each(['owner', 'admin'] as const)(
		'is not one step from running it, and an %s can remove them',
		(as) => {
			show({ as, members })
			expect(menuOf('Emil')).toEqual(['Make member', 'Remove'])
		}
	)

	it('has no menu for a member, and only goes where roles cannot be managed', () => {
		show({ as: 'member', members })
		expect(menuOf('Emil')).toEqual([])
		cleanup()
		show({ as: 'owner', members, canManageRoles: false })
		expect(menuOf('Emil')).toEqual(['Remove'])
	})

	it('is listed apart, with their projects', () => {
		const projects = ['Chairs', 'Tables'].map((name) => ({ id: name, name }))
		show({ as: 'owner', members: [...TEAM, { ...emil, projects }] })
		const [team, external] = screen.getAllByRole('list')
		expect(external.textContent).toContain('Chairs and Tables')
		expect(external.textContent).toContain('Emil')
		expect(team.textContent).not.toContain('Emil')
		expect(external.textContent).not.toContain('Mia')
	})

	it('has no list of its own while there is nobody', () => {
		show({ as: 'owner' })
		expect(screen.queryByText('External')).toBeNull()
	})

	it('becomes a member with one press, and keeps the focus', async () => {
		const { posted } = show({
			as: 'owner',
			members,
			afterAnswer: [...TEAM, person('Emil', 'member')]
		})
		choose('Emil', 'Make member')
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted).toEqual([
			{
				intent: 'update-role',
				targetUserId: 'id-Emil',
				role: 'member',
				csrf: 'token'
			}
		])
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole('button', { name: 'Actions for Emil' })
			)
		)
		expect(screen.queryByText('External')).toBeNull()
	})

	it('stays external when that is refused, and the owner reads why', async () => {
		show({ as: 'owner', members, answer: { error: 'Billing is read-only.' } })
		choose('Emil', 'Make member')
		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith('Billing is read-only.')
		)
		expect(toast.success).not.toHaveBeenCalled()
		expect(screen.getByText('External')).toBeTruthy()
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Actions for Emil' })
		)
	})

	it('has a row that stays short with many projects', () => {
		show({
			as: 'owner',
			members: [...TEAM, { ...emil, projects: named(6) }]
		})
		expect(screen.getByText('P1, P2, and 4 more')).toBeTruthy()
	})
})

describe('private projects opened only by role', () => {
	const chairs = [{ id: 'chairs', name: 'Chairs' }]
	const [olga, adam, mia] = TEAM

	it('are named before an admin becomes a member', async () => {
		show({
			as: 'owner',
			members: [olga, { ...adam, openedByRole: chairs }, mia]
		})
		choose('Adam', 'Change role')
		await press('Member')
		expect(
			screen.getByText(/Loses access to the private project Chairs\./)
		).toBeTruthy()
	})

	it('are counted from the fourth on', async () => {
		const many = { openedByRole: named(6) }
		const { onConfirm } = show({
			as: 'owner',
			members: [{ ...olga, ...many }, { ...adam, ...many }, mia]
		})
		choose('Mia', 'Make owner')
		expect(onConfirm.mock.calls[0][0].plan.consequences).toContain(
			'You lose access to the private projects P1, P2, and 4 more, until they add you'
		)
		choose('Adam', 'Change role')
		await press('Member')
		expect(
			screen.getByText(
				/Loses access to the private projects P1, P2, and 4 more\./
			)
		).toBeTruthy()
	})

	it('are named before the owner hands over', () => {
		const { onConfirm } = show({
			as: 'owner',
			members: [{ ...olga, openedByRole: chairs }, adam, mia]
		})
		choose('Mia', 'Make owner')
		expect(onConfirm.mock.calls[0][0].plan.consequences).toContain(
			'You lose access to the private project Chairs, until they add you'
		)
	})
})

describe('people who were invited', () => {
	const invitation = (
		changes: Partial<ListedInvitation> = {}
	): ListedInvitation => ({
		id: 'invitation-1',
		email: 'mika@test.example',
		role: 'member',
		state: 'open',
		emailFailed: false,
		expiresAt: new Date('2026-12-29T23:30:00Z'),
		invitedBy: 'id-Adam',
		projects: [],
		...changes
	})
	const menu = () => menuOf('the invitation of mika@test.example')

	it.each<[string, Partial<ListedInvitation>, string[]]>([
		['Invited, expires Dec 29', {}, ['Send again', 'Withdraw invitation']],
		[
			'The email could not be sent',
			{ emailFailed: true },
			['Send again', 'Withdraw invitation']
		],
		[
			'Invitation expired',
			{ state: 'expired' },
			['Send again', 'Withdraw invitation']
		],
		['Declined', { state: 'declined' }, []]
	])('says "%s"', (words, changes, items) => {
		show({
			as: 'owner',
			sendsInvitations: true,
			invitations: [invitation(changes)]
		})
		expect(screen.getByText(words)).toBeTruthy()
		expect(menu()).toEqual(items)
	})

	it('can still be withdrawn where nothing can be sent', () => {
		const { onConfirm } = show({ as: 'owner', invitations: [invitation()] })
		expect(menu()).toEqual(['Withdraw invitation'])

		choose('the invitation of mika@test.example', 'Withdraw invitation')
		expect(onConfirm.mock.calls[0][0].fields).toEqual({
			intent: 'withdraw-invitation',
			invitationId: 'invitation-1'
		})
	})

	it('puts those into projects under External, with nobody there yet', () => {
		show({
			as: 'owner',
			invitations: [
				invitation(),
				invitation({
					id: '2',
					email: 'kranz@test.example',
					role: 'external',
					projects: [
						{ id: 'a', name: 'Chairs' },
						{ id: 'b', name: 'Lamps' }
					]
				})
			]
		})
		const heading = screen.getByRole('heading', { name: 'External' })
		const comesAfter = (email: string) =>
			Boolean(
				heading.compareDocumentPosition(screen.getByText(email)) &
				Node.DOCUMENT_POSITION_FOLLOWING
			)
		expect(comesAfter('kranz@test.example')).toBe(true)
		expect(comesAfter('mika@test.example')).toBe(false)
		expect(screen.getByText('Chairs and Lamps')).toBeTruthy()
		expect(screen.queryByText('external')).toBeNull()
		expect(menuOf('the invitation of kranz@test.example')).toEqual([
			'Withdraw invitation'
		])
	})

	it('sends one again', async () => {
		const { posted } = show({
			as: 'owner',
			sendsInvitations: true,
			invitations: [invitation()]
		})
		choose('the invitation of mika@test.example', 'Send again')
		await waitFor(() =>
			expect(posted).toEqual([
				{
					intent: 'resend-invitation',
					invitationId: 'invitation-1',
					csrf: 'token'
				}
			])
		)
	})

	it('says how many go with the person who sent them', () => {
		const { onConfirm } = show({
			as: 'owner',
			invitations: [
				invitation(),
				invitation({ id: '2', email: 'b@test.example' }),
				invitation({ id: '3', email: 'c@test.example', state: 'expired' })
			]
		})
		choose('Adam', 'Remove')
		choose('Mia', 'Remove')
		const [adam, mia] = onConfirm.mock.calls.map(
			([action]) => action.plan.consequences
		)
		expect(adam).toContain('2 open invitations they sent will be withdrawn')
		expect(mia.join()).not.toContain('invitations')
	})

	it('asks for a name before anybody is invited to "My Organization"', async () => {
		const { posted } = show({
			as: 'owner',
			sendsInvitations: true,
			organizationName: 'My Organization'
		})
		await press('Invite')
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Organization name' }),
			{ target: { value: 'Nordform' } }
		)
		fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), {
			target: { value: 'mika@test.example' }
		})
		await press('Send invitation')
		expect(posted).toMatchObject([
			{ email: 'mika@test.example', organizationName: 'Nordform' }
		])
	})

	it('asks for no name where people join at once', async () => {
		show({ as: 'owner', organizationName: 'My Organization' })
		await press('Invite')
		expect(
			screen.queryByRole('textbox', { name: 'Organization name' })
		).toBeNull()
	})
})
