// @vitest-environment jsdom
/**
 * The delete dialog says that a paid plan ends with the organization, and says
 * it only when there is one to end.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it, vi } from 'vitest'

vi.mock('../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token',
	AuthenticityTokenInput: () => null
}))

import OrganizationDetailPage from './organizations.$organizationId'

import type { ComponentType } from 'react'

const Page = OrganizationDetailPage as unknown as ComponentType<{
	loaderData: unknown
}>

const LINE = 'Its paid subscription is canceled immediately'

function openDialog(hasPaidSubscription: boolean) {
	const loaderData = {
		user: { id: 'user-1' },
		organization: { id: 'org-1', name: 'Acme' },
		membership: { role: 'owner' },
		members: [],
		entitlements: { orgMultiMember: true, orgRoles: true },
		seatNotice: null,
		hasPaidSubscription,
		isReadOnlyBillingState: false
	}
	render(
		<RouterProvider
			router={createMemoryRouter([
				{ path: '*', element: <Page loaderData={loaderData} /> }
			])}
		/>
	)
	fireEvent.click(screen.getByRole('button', { name: 'Delete organization' }))
	screen.getByText('Every member loses access immediately')
}

it('says that the paid subscription ends', () => {
	openDialog(true)
	expect(screen.queryByText(LINE)).not.toBeNull()
})

it('does not mention one that is not there', () => {
	openDialog(false)
	expect(screen.queryByText(LINE)).toBeNull()
})
