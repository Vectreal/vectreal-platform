import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { useDashboardTableState } from '../../hooks/use-dashboard-table-state'
import { ProjectsBrowser, type StatusFilter } from './projects-browser'

import type { Meta, StoryObj } from '@storybook/react-vite'

const meta = {
	title: 'Dashboard/Projects browser',
	parameters: { layout: 'padded' }
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const items = [
	{ name: 'Lounge chairs', organizationName: 'Nordform', published: 2 },
	{ name: 'Spring catalog', organizationName: 'Nordform', published: 0 },
	{
		name: "Lena's project",
		organizationName: "Lena's organization",
		published: 0
	}
].map(({ published, ...item }, index) => ({
	...item,
	id: `project-${index}`,
	organizationId: item.organizationName,
	canDelete: true,
	canUpdate: true,
	canChoosePeople: true,
	isPrivate: false,
	sceneCount: published + index,
	counts: { published, draft: index, archived: 0 },
	thumbnailUrl: null,
	thumbnailPlaceholder: null,
	updatedAt: published + index > 0 ? new Date('2026-12-01') : null
}))

const organizations = [
	...new Set(items.map((item) => item.organizationName))
].map((name) => ({ id: name, name }))

function Browser() {
	const tableState = useDashboardTableState({ namespace: 'story' })
	const [organization, setOrganization] = useState('all')
	const [status, setStatus] = useState<StatusFilter>('all')
	return (
		<ProjectsBrowser
			items={items}
			organizations={organizations}
			tableState={tableState}
			organizationFilter={organization}
			onOrganizationFilterChange={setOrganization}
			statusFilter={status}
			onStatusFilterChange={setStatus}
			onDelete={() => {}}
			onRename={() => {}}
		/>
	)
}

function InRouter() {
	const [router] = useState(() =>
		createMemoryRouter([{ path: '*', element: <Browser /> }])
	)
	return <RouterProvider router={router} />
}

/** Someone in two organizations, so both filters show. */
export const TwoOrganizations: Story = { render: () => <InRouter /> }
