// @vitest-environment jsdom
/**
 * The menus that offer "Edit project" do so only to people whose role may save:
 * on a project's card, in the table, and on the project's own page. Each is
 * driven from the role, because the menu sits several hops away from it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { buildDashboardCapabilities } from '../../lib/domain/dashboard/dashboard-capabilities'
import { loader } from '../../routes/dashboard-page/projects/project'
import ProjectsPage from '../../routes/dashboard-page/projects/projects'
import { DashboardHeader } from './dashboard-header'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { ComponentType } from 'react'

const ListPage = ProjectsPage as unknown as ComponentType<{
	loaderData: unknown
}>

const PROJECT_ID = '11111111-1111-1111-1111-111111111111'
const role = vi.hoisted(() => ({ current: 'member' }))

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))
vi.mock('../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../../lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedSession: async () => ({ user: { id: 'user-1' } })
}))
vi.mock('../../lib/domain/project/project-repository.server', () => ({
	getProject: async () => ({
		id: '11111111-1111-1111-1111-111111111111',
		name: 'Shop',
		organizationId: 'org-1'
	})
}))
vi.mock('../../lib/domain/scene/server/scene-folder-repository.server', () => ({
	getRootSceneFolders: async () => [],
	getRootScenes: async () => [],
	getSceneFolderChildCounts: async () => new Map()
}))
vi.mock('../../lib/domain/project/project-people.server', () => ({
	offersProjectPeople: async () => role.current !== 'member'
}))
vi.mock('../../lib/domain/dashboard/dashboard-permissions.server', () => ({
	resolveProjectMembership: async () => ({ role: role.current })
}))

// Radix measures with a ResizeObserver, which jsdom does not have.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

function openMenu() {
	const trigger = screen.queryByRole('button', { name: /actions/i })
	if (trigger) {
		fireEvent.keyDown(trigger, { key: 'Enter' })
	}
	return screen.queryByRole('menuitem', { name: /edit project/i })
}

describe.each([
	{ place: 'card', view: 'Grid view' },
	{ place: 'table row', view: 'Table view' }
])('the menu on the $place', ({ view }) => {
	const show = (as: MembershipRole) => {
		const organizations = [
			{ organization: { id: 'org-1', name: 'Acme' }, membership: { role: as } }
		]
		const loaderData = {
			organizations,
			projects: [
				{
					project: { id: PROJECT_ID, name: 'Shop', access: 'private' },
					organizationId: 'org-1',
					canChoosePeople: as === 'owner'
				}
			],
			scenes: [],
			projectCreationCapabilities: buildDashboardCapabilities(
				organizations as never
			)
		}
		render(
			<RouterProvider
				router={createMemoryRouter(
					[{ path: '*', element: <ListPage loaderData={loaderData} /> }],
					{ initialEntries: ['/dashboard/projects'] }
				)}
			/>
		)
		fireEvent.click(screen.getByRole('radio', { name: view }))
	}

	it.each(['owner', 'admin'] as const)('offers to edit to an %s', (as) => {
		show(as)
		expect(openMenu()).not.toBeNull()
	})

	it('leads to the people of the project, where the server offers them', () => {
		show('owner')
		openMenu()
		expect(
			screen.getByRole('menuitem', { name: 'People' }).getAttribute('href')
		).toBe(`/dashboard/projects/people/${PROJECT_ID}`)
	})

	it('does not without that, and says that the project is private', () => {
		show('admin')
		expect(screen.getByText('Private')).not.toBeNull()
		openMenu()
		expect(screen.queryByRole('menuitem', { name: 'People' })).toBeNull()
	})

	it('does not to a member', () => {
		show('member')
		expect(screen.getByText('Shop')).not.toBeNull()
		expect(openMenu()).toBeNull()
	})
})

describe('the menu on the project page', () => {
	const show = async (as: string) => {
		role.current = as
		render(
			<RouterProvider
				router={createMemoryRouter(
					[
						{
							path: '/dashboard/projects/:projectId',
							HydrateFallback: () => null,
							loader: loader as never,
							Component: DashboardHeader
						}
					],
					{ initialEntries: [`/dashboard/projects/${PROJECT_ID}`] }
				)}
			/>
		)
		await screen.findByRole('heading', { name: 'Shop' })
		// The menu's button is disabled until the client has mounted.
		await act(async () => {})
	}

	it.each(['owner', 'admin'])('offers to edit to an %s', async (as) => {
		await show(as)
		expect(openMenu()).not.toBeNull()
	})

	it('does not to a member', async () => {
		await show('member')
		expect(openMenu()).toBeNull()
	})

	it('leads to the people of the project', async () => {
		await show('admin')
		openMenu()
		expect(
			screen.getByRole('menuitem', { name: 'People' }).getAttribute('href')
		).toBe(`/dashboard/projects/${PROJECT_ID}/people`)
	})
})
