import { useEffect, useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { useCollectionView } from '../../hooks/use-collection-view'
import { ContentListing } from './content-listing'

import type { CollectionView } from '../../hooks/use-collection-view'
import type { Meta, StoryObj } from '@storybook/react-vite'

const meta = {
	title: 'Dashboard/Content listing',
	parameters: { layout: 'padded' }
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const updatedAt = new Date('2026-12-01')

const folders = [
	{ name: 'Fabrics', childCount: 6 },
	{ name: 'Outdoor', childCount: 0 }
].map((folder) => ({
	...folder,
	id: `folder-${folder.name}`,
	description: null,
	updatedAt
}))

const scenes = [
	{ name: 'Oslo', status: 'published' as const, description: 'Oak legs' },
	{ name: 'Bergen', status: 'draft' as const, description: null },
	{
		name: 'Tromsø lounge chair with the high back and the long name',
		status: 'archived' as const,
		description: null
	}
].map((scene) => ({
	...scene,
	id: `scene-${scene.name}`,
	projectId: 'project',
	folderId: null,
	thumbnailUrl: null,
	thumbnailPlaceholder: null,
	updatedAt
}))

function Listing({ view }: { view: CollectionView }) {
	const place = `story-${view}`
	const [, setView] = useCollectionView(place)
	useEffect(() => setView(view), [setView, view])
	return (
		<ContentListing
			folders={folders}
			scenes={scenes}
			projectId="project"
			projectName="Lounge chairs"
			namespace={place}
			place={place}
		/>
	)
}

function InRouter({ view }: { view: CollectionView }) {
	const [router] = useState(() =>
		createMemoryRouter([{ path: '*', element: <Listing view={view} /> }])
	)
	return <RouterProvider router={router} />
}

/** How every place opens. */
export const Cards: Story = { render: () => <InRouter view="grid" /> }

/** A phone keeps the name and the state. */
export const List: Story = { render: () => <InRouter view="table" /> }
