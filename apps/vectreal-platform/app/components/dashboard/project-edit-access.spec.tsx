// @vitest-environment jsdom
/**
 * The menus that offer "Edit project" do so only to people whose role may save:
 * on a project's card, in the table, and on the project's own page. The page is
 * driven from its real loader, because its menu sits in the header, three hops
 * away from the role.
 */
import { flexRender } from '@tanstack/react-table'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { loader } from '../../routes/dashboard-page/projects/project'
import { DashboardHeader } from './dashboard-header'
import { ProjectCard } from './project-card'
import { createProjectColumns, type ProjectRow } from './table-columns'

import type { ReactNode } from 'react'

const PROJECT_ID = '11111111-1111-1111-1111-111111111111'
const role = vi.hoisted(() => ({ current: 'member' }))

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
vi.mock('../../lib/domain/user/user-repository.server', () => ({
	getUserOrganizations: async () => [
		{ organization: { id: 'org-1' }, membership: { role: role.current } }
	]
}))

// Radix measures with a ResizeObserver, which jsdom does not have.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const counts = { published: 1, draft: 0, archived: 0 }

function card(canUpdate: boolean): ReactNode {
	return (
		<ProjectCard
			project={{
				id: 'project-1',
				name: 'Shop',
				organizationName: 'Acme',
				counts,
				updatedAt: null
			}}
			canUpdate={canUpdate}
		/>
	)
}

function tableRow(canUpdate: boolean): ReactNode {
	const original: ProjectRow = {
		id: 'project-1',
		name: 'Shop',
		organizationName: 'Acme',
		canDelete: false,
		canUpdate,
		sceneCount: 1,
		counts,
		updatedAt: null
	}
	const actions = createProjectColumns().find(({ id }) => id === 'actions')
	return flexRender(actions?.cell, { row: { original } } as never)
}

function openMenu() {
	const trigger = screen.queryByRole('button', { name: /actions/i })
	if (trigger) {
		fireEvent.keyDown(trigger, { key: 'Enter' })
	}
	return screen.queryByRole('menuitem', { name: /edit project/i })
}

describe.each([
	{ place: 'card', content: card },
	{ place: 'table', content: tableRow }
])('the menu on the $place', ({ content }) => {
	const show = (canUpdate: boolean) =>
		render(
			<RouterProvider
				router={createMemoryRouter([
					{ path: '*', element: content(canUpdate) }
				])}
			/>
		)

	it('offers to edit with the right to', () => {
		show(true)
		expect(openMenu()).not.toBeNull()
	})

	it('does not without it', () => {
		show(false)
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
})
