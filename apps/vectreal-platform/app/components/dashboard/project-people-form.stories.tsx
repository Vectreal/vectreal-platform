import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'

import { ProjectPeopleForm } from './project-people-form'

import type { Meta, StoryObj } from '@storybook/react-vite'

const meta = {
	title: 'Dashboard/Project people',
	component: ProjectPeopleForm,
	decorators: [
		(Story) => {
			const [router] = useState(() =>
				createMemoryRouter([
					{
						path: '*',
						element: (
							<AuthenticityTokenProvider token="story">
								<div className="max-w-form-drawer">
									<Story />
								</div>
							</AuthenticityTokenProvider>
						)
					}
				])
			)
			return <RouterProvider router={router} />
		}
	]
} satisfies Meta<typeof ProjectPeopleForm>

export default meta
type Story = StoryObj<typeof meta>

const invitation = {
	role: 'external',
	state: 'open',
	emailFailed: false,
	expiresAt: new Date('2026-12-29T12:00:00Z')
} as const

/** Somebody from outside on it, and two who have not answered yet. */
export const Invited: Story = {
	args: {
		project: { id: 'chairs', name: 'Lounge chairs', access: 'private' },
		organization: { name: 'Nordform' },
		viewer: { id: 'lena', role: 'owner' },
		canShare: true,
		canInvite: true,
		alwaysOpen: [
			{
				id: 'lena',
				name: 'Lena Hoff',
				email: 'lena@nordform.example',
				role: 'owner'
			},
			{
				id: 'jonas',
				name: 'Jonas Weber',
				email: 'jonas@nordform.example',
				role: 'admin'
			}
		],
		people: [
			{
				id: 'kranz',
				name: 'Kranz',
				email: 'kranz@studiokranz.example',
				role: 'external',
				isAdded: true,
				isCreator: false
			},
			{
				id: 'aylin',
				name: 'Aylin Demir',
				email: 'aylin@nordform.example',
				role: 'member',
				isAdded: false,
				isCreator: false
			}
		],
		invitations: [
			{ ...invitation, id: '1', email: 'nina@studio.example' },
			{
				...invitation,
				id: '2',
				email: 'tom@freelance.example',
				emailFailed: true
			}
		],
		returnTo: '/',
		onCancel: () => {}
	}
}
