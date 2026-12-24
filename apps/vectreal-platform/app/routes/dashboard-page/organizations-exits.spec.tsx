// @vitest-environment jsdom
/** Below the people: who can rename, leave and delete the organization. */
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router'
import { expect, it, vi } from 'vitest'

import OrganizationDetailPage from './organizations.$organizationId'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { ComponentType } from 'react'

vi.mock('../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token',
	AuthenticityTokenInput: () => null
}))

const Page = OrganizationDetailPage as unknown as ComponentType<{
	loaderData: unknown
}>

interface ShownMember {
	membership: { id: string; role: MembershipRole }
	user: { id: string; name: string | null; email: string | null }
	projects?: Array<{ id: string; name: string }>
	openedByRole?: Array<{ id: string; name: string }>
}

const renamed = { id: 'org-1', name: 'Nordform' }
/** Loads the page's data again, with the organization renamed. */
let reload: () => Promise<void>
/** What the page sent last. */
let posted: Record<string, unknown> | undefined

/** The page for the first of `roles`, in an organization of all of them. */
function show(
	roles: MembershipRole[],
	{
		projectsTotal = 0,
		isReadOnlyBillingState = false,
		hasMembers = true,
		billing = { plan: 'pro' },
		changeMembers = (members) => members
	}: {
		projectsTotal?: number
		isReadOnlyBillingState?: boolean
		hasMembers?: boolean
		billing?: { plan: string } | null
		changeMembers?: (members: ShownMember[]) => ShownMember[]
	} = {}
) {
	const everybody = roles.map((role, index): ShownMember => ({
		membership: { id: `membership-${index}`, role },
		user: { id: `user-${index}`, name: `Person ${index}`, email: 'a@b.test' },
		projects: [],
		openedByRole: []
	}))
	const members = changeMembers(everybody)
	const loaderData = {
		user: { id: 'user-0' },
		organization: { id: 'org-1', name: 'Acme' },
		membership: { role: roles[0] },
		members,
		invitations: [],
		sendsInvitations: false,
		projectsTotal,
		billing,
		entitlements: { orgMultiMember: hasMembers, orgRoles: hasMembers },
		seatNotice: null,
		hasPaidSubscription: false,
		isReadOnlyBillingState
	}
	const Routed = () => <Page loaderData={useLoaderData()} />
	const router = createMemoryRouter(
		[
			{
				id: 'page',
				path: '*',
				loader: () => ({ ...loaderData, organization: renamed }),
				action: async ({ request }) => {
					posted = Object.fromEntries(await request.formData())
					return { success: true }
				},
				element: <Routed />
			}
		],
		{ hydrationData: { loaderData: { page: loaderData } } }
	)
	render(<RouterProvider router={router} />)
	reload = () => router.revalidate()
	const state = (name: string) => {
		const button = screen.queryByRole('button', { name })
		if (!button) return 'absent'
		return button.hasAttribute('disabled') ? 'off' : 'on'
	}
	const field = screen.queryByRole('textbox', { name: 'Name' })
	return {
		invite: state('Invite'),
		name: field ? (field.hasAttribute('disabled') ? 'off' : 'on') : 'absent',
		leave: state('Leave organization'),
		delete: state('Delete organization')
	}
}

it.each<[string, MembershipRole[], ReturnType<typeof show>]>([
	[
		'alone',
		['owner'],
		{ invite: 'on', name: 'on', leave: 'absent', delete: 'on' }
	],
	[
		'the only owner',
		['owner', 'member'],
		{ invite: 'on', name: 'on', leave: 'off', delete: 'on' }
	],
	[
		'one of two owners',
		['owner', 'owner'],
		{ invite: 'on', name: 'on', leave: 'on', delete: 'on' }
	],
	[
		'an admin',
		['admin', 'owner'],
		{ invite: 'on', name: 'on', leave: 'on', delete: 'absent' }
	],
	[
		'a member',
		['member', 'owner'],
		{ invite: 'absent', name: 'absent', leave: 'on', delete: 'absent' }
	]
])('%s', (_who, roles, expected) => {
	expect(show(roles)).toEqual(expected)
})

it('takes a name that was given elsewhere on the page', async () => {
	show(['owner'])
	await act(() => reload())
	expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty(
		'value',
		'Nordform'
	)
	expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
})

it('cannot be deleted while it holds projects', () => {
	expect(show(['owner'], { projectsTotal: 1 }).delete).toBe('off')
})

it('while billing is read-only, only leaving is left', () => {
	expect(show(['owner', 'owner'], { isReadOnlyBillingState: true })).toEqual({
		invite: 'absent',
		name: 'off',
		leave: 'on',
		delete: 'off'
	})
})

it('tells a member that the plan has no team members', () => {
	show(['member', 'owner'], { hasMembers: false, billing: { plan: 'free' } })
	expect(screen.queryAllByText(/not available on this plan/)).toHaveLength(1)
})

it('shows an external person their projects, and no people', () => {
	expect(show(['external', 'owner'], { billing: null })).toEqual({
		invite: 'absent',
		name: 'absent',
		leave: 'on',
		delete: 'absent'
	})
	expect(screen.getByText('No projects shared with you yet')).toBeTruthy()
	expect(screen.queryByText('People')).toBeNull()
})

it('links their projects, and never names them as the owner to ask', () => {
	show(['external', 'owner'], {
		billing: null,
		changeMembers: ([viewer, owner]) => [
			{ ...viewer, projects: [{ id: 'chairs', name: 'Lounge chairs' }] },
			{ ...owner, user: { ...owner.user, name: null, email: null } }
		]
	})
	expect(
		screen.getByRole('link', { name: /Lounge chairs/ }).getAttribute('href')
	).toBe('/dashboard/projects/chairs')
	expect(
		screen.getByText(/Questions about access go to the owner\./)
	).toBeTruthy()
	expect(screen.queryByText(/Person 0/)).toBeNull()
})

it('still lets them leave on an answer of the release before', () => {
	const { leave } = show(['external', 'owner'], {
		billing: null,
		changeMembers: (members) =>
			members.map(({ membership, user }) => ({ membership, user }))
	})
	expect(leave).toBe('on')
})

it('takes an external person out once they confirm', async () => {
	posted = undefined
	show(['external', 'owner'], { billing: null })
	fireEvent.click(screen.getByRole('button', { name: 'Leave organization' }))
	const dialog = await screen.findByRole('dialog')
	expect(posted).toBeUndefined()
	fireEvent.click(
		within(dialog).getByRole('button', { name: 'Leave organization' })
	)
	await waitFor(() =>
		expect(posted).toMatchObject({ intent: 'leave-organization' })
	)
})
