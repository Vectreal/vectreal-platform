// @vitest-environment jsdom
/** Below the people: who can rename, leave and delete the organization. */
import { act, render, screen } from '@testing-library/react'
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

const renamed = { id: 'org-1', name: 'Nordform' }
/** Loads the page's data again, with the organization renamed. */
let reload: () => Promise<void>

/** The page for the first of `roles`, in an organization of all of them. */
function show(
	roles: MembershipRole[],
	{
		projectsTotal = 0,
		isReadOnlyBillingState = false,
		hasMembers = true,
		billing = { plan: 'pro' }
	}: {
		projectsTotal?: number
		isReadOnlyBillingState?: boolean
		hasMembers?: boolean
		billing?: { plan: string } | null
	} = {}
) {
	const members = roles.map((role, index) => ({
		membership: { id: `membership-${index}`, role },
		user: { id: `user-${index}`, name: `Person ${index}`, email: 'a@b.test' }
	}))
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

it.each([
	['a member', 'member', { plan: 'free' }, 1],
	// The loader sends them no entitlements either, whatever the plan has.
	['an external person', 'external', null, 0]
] as const)(
	'tells %s about the plan only if they may read it',
	(_, role, billing, shown) => {
		show([role, 'owner'], { hasMembers: false, billing })
		expect(screen.queryAllByText(/not available on this plan/)).toHaveLength(
			shown
		)
	}
)
