// @vitest-environment jsdom
/** Below the people: who can rename, leave and delete the organization. */
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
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

/** The page for the first of `roles`, in an organization of all of them. */
function show(
	roles: MembershipRole[],
	{ projectsTotal = 0, isReadOnlyBillingState = false } = {}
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
		projectsTotal,
		entitlements: { orgMultiMember: true, orgRoles: true },
		seatNotice: null,
		hasPaidSubscription: false,
		isReadOnlyBillingState
	}
	render(
		<RouterProvider
			router={createMemoryRouter([
				{ path: '*', element: <Page loaderData={loaderData} /> }
			])}
		/>
	)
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
