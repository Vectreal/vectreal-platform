import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'

import { InviteDrawer, RoleDrawer } from './member-drawers'
import { PeopleSection } from './people-section'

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
				openerRef={{ current: null }}
				organizationName="Nordform"
				canAssignRoles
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
				openerRef={{ current: null }}
				person={aylin}
				canMakeOwner
			/>
		</InRouter>
	)
}
