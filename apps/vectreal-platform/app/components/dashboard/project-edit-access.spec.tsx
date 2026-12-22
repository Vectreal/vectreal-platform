// @vitest-environment jsdom
/**
 * "Edit project" is offered in three places, and only to people whose role may
 * save: the card menu, the table menu and the project page's own menu.
 */
import { flexRender } from '@tanstack/react-table'
import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { ACTION_VARIANT } from '../../types/dashboard'
import { DashboardActions } from './dashboard-actions'
import { ProjectCard } from './project-card'
import { createProjectColumns, type ProjectRow } from './table-columns'

import type { ReactNode } from 'react'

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

function projectPage(canEditProject: boolean): ReactNode {
	return (
		<DashboardActions
			variant={ACTION_VARIANT.PROJECT_DETAIL}
			canEditProject={canEditProject}
		/>
	)
}

function editItemIn(content: ReactNode) {
	const router = createMemoryRouter(
		[{ path: '/dashboard/projects/:projectId', element: content }],
		{ initialEntries: ['/dashboard/projects/project-1'] }
	)
	render(<RouterProvider router={router} />)
	const trigger = screen.queryByRole('button', { name: /actions/i })
	if (trigger) {
		fireEvent.keyDown(trigger, { key: 'Enter' })
	}
	return screen.queryByRole('menuitem', { name: /edit project/i })
}

describe.each([
	{ place: 'card', content: card },
	{ place: 'table', content: tableRow },
	{ place: 'project page', content: projectPage }
])('the menu on the $place', ({ content }) => {
	it('offers to edit with the right to', () => {
		expect(editItemIn(content(true))).not.toBeNull()
	})

	it('does not without it', () => {
		expect(editItemIn(content(false))).toBeNull()
	})
})
