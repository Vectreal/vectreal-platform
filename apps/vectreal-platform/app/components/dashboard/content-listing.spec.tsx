// @vitest-environment jsdom
/**
 * A project and its folders show the same entries as cards or as a list, and
 * each of them keeps its own choice.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { renderToString } from 'react-dom/server'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	deleteDialogAtom,
	moveDialogAtom,
	renameDialogAtom
} from '../../lib/stores/dashboard-management-store'
import { ContentListing } from './content-listing'

const status = vi.hoisted(() => ({
	isBusy: false,
	pendingIds: new Set<string>()
}))
vi.mock('../../hooks/use-dashboard-mutations', () => ({
	useDashboardMutationStatus: () => status
}))
beforeEach(() => {
	status.isBusy = false
	status.pendingIds.clear()
})

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const at = new Date('2026-12-01')
const folders = [
	{
		id: 'folder-1',
		name: 'Fabrics',
		description: null,
		childCount: 6,
		updatedAt: at
	}
]
const scenes = ['Oslo', 'Bergen'].map((name) => ({
	id: `scene-${name}`,
	name,
	description: null,
	projectId: 'project-1',
	folderId: null,
	status: 'draft' as const,
	thumbnailUrl: null,
	thumbnailPlaceholder: null,
	updatedAt: at
}))

const listing = {
	folders,
	scenes,
	projectId: 'project-1',
	projectName: 'Lounge chairs',
	namespace: 'content'
}

function open(place: string, store = createStore()) {
	return render(
		<Provider store={store}>
			<RouterProvider
				router={createMemoryRouter([
					{
						path: '*',
						element: <ContentListing {...listing} place={place} />
					}
				])}
			/>
		</Provider>
	)
}

const choose = (name: string) =>
	fireEvent.click(screen.getByRole('radio', { name }))
const names = () =>
	screen
		.getAllByRole('link')
		.map(
			(link) =>
				['Fabrics', 'Oslo', 'Bergen'].find((name) =>
					link.textContent?.includes(name)
				) ?? ''
		)

describe('content listing', () => {
	it('opens as cards, folders first, each leading to its own page', () => {
		open('project-cards')

		expect(screen.queryByRole('table')).toBeNull()
		expect(names()).toEqual(['Fabrics', 'Oslo', 'Bergen'])
		expect(screen.getByText('6 items')).toBeTruthy()
		expect(
			screen.getByRole('link', { name: /Fabrics/ }).getAttribute('href')
		).toBe('/dashboard/projects/project-1/folder/folder-1')
		expect(
			screen.getByRole('link', { name: /Oslo/ }).getAttribute('href')
		).toBe('/dashboard/projects/project-1/scene-Oslo')
	})

	it('keeps a folder a list while its project keeps cards', () => {
		const folder = open('a-folder')
		choose('Table view')
		expect(screen.getByRole('table')).toBeTruthy()
		folder.unmount()

		const project = open('its-project')
		expect(screen.queryByRole('table')).toBeNull()
		project.unmount()

		open('a-folder')
		expect(screen.getByRole('table')).toBeTruthy()
	})

	it('searches the same way in both layouts, and says when nothing is left', () => {
		open('searched')
		const search = screen.getByRole('textbox', { name: 'Search content...' })

		fireEvent.change(search, { target: { value: ' os' } })
		expect(names()).toEqual(['Oslo'])
		choose('Table view')
		expect(names()).toEqual(['Oslo'])

		fireEvent.change(search, { target: { value: 'nothing' } })
		fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
		expect(names()).toEqual(['Fabrics', 'Oslo', 'Bergen'])
	})

	const openMenu = (name: string) =>
		fireEvent.keyDown(
			screen.getByRole('button', { name: `Actions for ${name}` }),
			{ key: 'Enter' }
		)

	it.each([
		['Rename', renameDialogAtom, { item: { id: 'scene-Oslo' }, name: 'Oslo' }],
		['Move to...', moveDialogAtom, { items: [{ id: 'scene-Oslo' }] }],
		['Delete', deleteDialogAtom, { items: [{ id: 'scene-Oslo' }] }]
	])('opens the dialog for %s from a card', (label, atom, expected) => {
		const store = createStore()
		open('menus', store)
		openMenu('Oslo')
		fireEvent.click(screen.getByRole('menuitem', { name: label }))
		expect(store.get(atom as typeof renameDialogAtom)).toMatchObject({
			open: true,
			...expected
		})
	})

	it('offers a folder the same, and nothing while a change is running', () => {
		status.isBusy = true
		open('busy')
		openMenu('Fabrics')
		const items = screen.getAllByRole('menuitem')
		expect(items.map((item) => item.textContent)).toEqual([
			'Rename',
			'Move to...',
			'Delete'
		])
		expect(
			items.every((item) => item.getAttribute('aria-disabled') === 'true')
		).toBe(true)
	})

	it('marks the entries a running change belongs to', () => {
		status.pendingIds.add('folder-1').add('scene-Oslo')
		open('pending')
		expect(screen.getByRole('link', { name: /Fabrics/ }).textContent).toContain(
			'Updating'
		)
		expect(screen.getByRole('link', { name: /Oslo/ }).textContent).toContain(
			'Updating'
		)
		expect(
			screen.getByRole('link', { name: /Bergen/ }).textContent
		).not.toContain('Updating')
	})

	it('draws neither layout on the server, which cannot know the choice', () => {
		const html = renderToString(
			<MemoryRouter>
				<ContentListing {...listing} place="server" />
			</MemoryRouter>
		)
		expect(html).toContain('Search content...')
		expect(html).not.toContain('Oslo')
	})
})
