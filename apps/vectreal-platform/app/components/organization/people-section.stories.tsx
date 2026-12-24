import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'

import { InviteDrawer, RoleDrawer } from './member-drawers'
import { PeopleSection } from './people-section'

import type { ListedInvitation } from '../../lib/domain/invitation/invitation-state'
import type { OrganizationPerson } from './people-section'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ReactNode } from 'react'

const meta = {
	title: 'Organization/People',
	parameters: { layout: 'padded' }
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const person = (
	name: string,
	email: string,
	role: OrganizationPerson['membership']['role']
): OrganizationPerson => ({
	membership: { id: email, role },
	user: { id: email, name, email }
})

const lena = person('Lena Hoff', 'lena@nordform.example', 'owner')
const aylin = person(
	'Aylin Demir',
	'aylin.demir-from-the-showroom-in-hamburg@nordform.example',
	'member'
)
const members = [
	lena,
	person('Jonas Weber', 'jonas@nordform.example', 'admin'),
	aylin
]

function InRouter({ children }: { children: ReactNode }) {
	const [router] = useState(() =>
		createMemoryRouter([
			{
				path: '*',
				element: (
					<AuthenticityTokenProvider token="story">
						{children}
					</AuthenticityTokenProvider>
				)
			}
		])
	)
	return <RouterProvider router={router} />
}

const People = ({ viewer }: { viewer: OrganizationPerson }) => (
	<InRouter>
		<PeopleSection
			members={members}
			viewer={{ id: viewer.user.id, role: viewer.membership.role }}
			organizationName="Nordform"
			canInvite={viewer === lena}
			canManageRoles={viewer === lena}
			canAssignRoles
			onConfirm={() => {}}
		/>
	</InRouter>
)

/** One address is longer than a phone is wide. */
export const AsOwner: Story = { render: () => <People viewer={lena} /> }

export const AsMember: Story = { render: () => <People viewer={aylin} /> }

export const Invite: Story = {
	render: () => (
		<InRouter>
			<InviteDrawer
				open
				onOpenChange={() => {}}
				returnFocus={() => {}}
				organizationName="Nordform"
				canAssignRoles
			/>
		</InRouter>
	)
}

const invitation = (
	email: string,
	changes: Partial<ListedInvitation> = {}
): ListedInvitation => ({
	id: email,
	email,
	role: 'member',
	state: 'open',
	emailFailed: false,
	expiresAt: new Date('2026-12-29T12:00:00Z'),
	invitedBy: lena.user.id,
	...changes
})

/** Everything that can become of an invitation, below the people. */
export const Invited: Story = {
	render: () => (
		<InRouter>
			<PeopleSection
				members={[lena]}
				viewer={{ id: lena.user.id, role: 'owner' }}
				organizationName="Nordform"
				canInvite
				canManageRoles
				canAssignRoles
				sendsInvitations
				invitations={[
					invitation('mika@nordform.example'),
					invitation('tom@freelance.example', { emailFailed: true }),
					invitation('nina@nordform.example', {
						role: 'admin',
						state: 'expired'
					}),
					invitation('someone.with-a-long-address@showroom.nordform.example', {
						state: 'declined'
					})
				]}
				onConfirm={() => {}}
			/>
		</InRouter>
	)
}

/** Asks for a name first: nobody is invited to "My Organization". */
export const InviteWithoutName: Story = {
	render: () => (
		<InRouter>
			<InviteDrawer
				open
				onOpenChange={() => {}}
				returnFocus={() => {}}
				organizationName="My Organization"
				canAssignRoles
				sendsInvitation
			/>
		</InRouter>
	)
}

export const Role: Story = {
	render: () => (
		<InRouter>
			<RoleDrawer
				open
				onOpenChange={() => {}}
				returnFocus={() => {}}
				person={aylin}
				canMakeOwner
			/>
		</InRouter>
	)
}
