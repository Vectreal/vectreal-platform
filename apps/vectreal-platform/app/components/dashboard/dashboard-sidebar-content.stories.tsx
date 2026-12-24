import { SidebarProvider } from '@shared/components/ui/sidebar'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'

import DashboardSidebarContent from './dashboard-sidebar-content'

import type { Meta, StoryObj } from '@storybook/react-vite'

const meta = {
	title: 'Dashboard/Sidebar',
	parameters: { layout: 'padded' }
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Sidebar({ organizationNames }: { organizationNames: string[] }) {
	const [router] = useState(() =>
		createMemoryRouter([
			{
				path: '*',
				element: (
					<SidebarProvider className="min-h-0">
						<div className="bg-sidebar flex w-64 flex-col">
							<DashboardSidebarContent
								actor={{
									id: 'lena',
									email: 'lena@nordform.example',
									name: 'Lena Hoff',
									avatarUrl: null
								}}
								sidebarProjects={['Chairs', 'Lamps', 'Showroom'].map(
									(name, index) => ({
										id: name,
										name,
										organizationName: organizationNames[index] ?? null
									})
								)}
								plan="business"
								internalPages={{ lab: false }}
							/>
						</div>
					</SidebarProvider>
				)
			}
		])
	)
	return <RouterProvider router={router} />
}

export const OneOrganization: Story = {
	render: () => <Sidebar organizationNames={[]} />
}

/** One name is longer than the sidebar is wide. */
export const SeveralOrganizations: Story = {
	render: () => (
		<Sidebar
			organizationNames={[
				'Nordform',
				'Studio Hoff',
				'Nordform Showrooms and Exhibitions GmbH'
			]}
		/>
	)
}
