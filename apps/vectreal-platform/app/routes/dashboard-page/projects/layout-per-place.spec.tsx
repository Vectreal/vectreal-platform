// @vitest-environment jsdom
/** A project's page and a folder's page each ask for the layout of their own. */
import { fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it, vi } from 'vitest'

import FolderPage from './folder'
import ProjectPage from './project'
import ProjectsPage from './projects'

import type { ComponentType } from 'react'

vi.mock('../../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))

const project = { id: 'project-1', name: 'Lounge chairs' }
const scenes = [
	{ id: 'scene-1', name: 'Oslo', projectId: project.id, updatedAt: new Date() }
]

function show(page: unknown, loaderData: object, path = '/') {
	const Page = page as ComponentType<{ loaderData: unknown }>
	return render(
		<RouterProvider
			router={createMemoryRouter(
				[{ path: '*', element: <Page loaderData={loaderData} /> }],
				{ initialEntries: [path] }
			)}
		/>
	)
}
const showFolder = (id: string) =>
	show(FolderPage, { project, folder: { id }, subfolders: [], scenes })
const isList = () => screen.queryByRole('table') !== null

it('switching one folder leaves its neighbor and its project alone', () => {
	const folder = showFolder('folder-1')
	fireEvent.click(screen.getByRole('radio', { name: 'Table view' }))
	expect(isList()).toBe(true)
	folder.unmount()

	const neighbor = showFolder('folder-2')
	expect(isList()).toBe(false)
	neighbor.unmount()

	const itsProject = show(
		ProjectPage,
		{ project, folders: [], scenes },
		'/dashboard/projects/project-1'
	)
	expect(isList()).toBe(false)
	itsProject.unmount()

	showFolder('folder-1')
	expect(isList()).toBe(true)
})

it('the projects list draws neither layout on the server either', () => {
	const Page = ProjectsPage as unknown as ComponentType<{ loaderData: unknown }>
	const html = renderToString(
		<RouterProvider
			router={createMemoryRouter([
				{
					path: '*',
					element: (
						<Page
							loaderData={{
								organizations: [],
								projects: [{ project, organizationId: 'org-1' }],
								scenes: [],
								projectCreationCapabilities: {}
							}}
						/>
					)
				}
			])}
		/>
	)
	expect(html).toContain('Search projects...')
	expect(html).not.toContain(project.name)
})
