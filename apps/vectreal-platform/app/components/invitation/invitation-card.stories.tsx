import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'

import { LogoPage } from '../layout-components/logo-page'
import { InvitationCard } from './invitation-card'

import type { InvitationView } from '../../lib/domain/invitation/invitation-copy'
import type { Meta, StoryObj } from '@storybook/react-vite'

const Page = ({ view }: { view: InvitationView }) => {
	const [router] = useState(() =>
		createMemoryRouter([
			{
				path: '*',
				element: (
					<AuthenticityTokenProvider token="story">
						<LogoPage>
							<InvitationCard view={view} path="/invite/1" />
						</LogoPage>
					</AuthenticityTokenProvider>
				)
			}
		])
	)
	return <RouterProvider router={router} />
}

const meta = {
	title: 'Invitation/Page',
	component: Page
} satisfies Meta<typeof Page>

export default meta
type Story = StoryObj<typeof meta>

const nordform = { inviter: 'Lena Hoff', organization: 'Nordform' }

export const SignedOut: Story = { args: { view: { kind: 'signed-out' } } }

export const ToProjects: Story = {
	args: {
		view: {
			kind: 'offer',
			canJoin: true,
			email: 'kranz@studiokranz.example',
			offer: {
				...nordform,
				role: 'external',
				projects: ['Lounge chairs', 'Spring catalog']
			}
		}
	}
}

export const AsMember: Story = {
	args: {
		view: {
			kind: 'offer',
			canJoin: true,
			email: 'mika@nordform.example',
			offer: { ...nordform, role: 'member' }
		}
	}
}

/** Nothing here is as short as in the other stories, on a phone too. */
export const LongNames: Story = {
	args: {
		view: {
			kind: 'offer',
			canJoin: true,
			email: 'aylin.demir-from-the-showroom-in-hamburg@nordform.example',
			offer: {
				inviter: 'aylin.demir-from-the-showroom-in-hamburg@nordform.example',
				organization:
					'Nordform Furniture Manufacturing and Showroom Company Hamburg',
				role: 'admin'
			}
		}
	}
}

export const CannotJoinNow: Story = {
	args: {
		view: {
			kind: 'offer',
			canJoin: false,
			email: 'mika@nordform.example',
			offer: { ...nordform, role: 'member' }
		}
	}
}

export const OtherAddress: Story = {
	args: {
		view: { kind: 'other-address', email: 'kranz.private@mail.example' }
	}
}

export const NotValid: Story = { args: { view: { kind: 'not-valid' } } }
