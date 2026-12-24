// @vitest-environment jsdom
/**
 * The internal pages are linked only for someone their own gate lets in, so
 * nobody is sent to a page that answers 404, and they say they are internal.
 * A project names its organization only for someone in several.
 */
import { SidebarProvider } from '@shared/components/ui/sidebar'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DashboardSidebarContent from './dashboard-sidebar-content'

import type { Plan } from '../../constants/plan-config'
import type { DashboardInternalPages } from '../../lib/domain/dashboard/dashboard-types'
import type { ComponentProps } from 'react'

beforeEach(() => {
	// jsdom has no matchMedia; the sidebar's `useIsMobile` asks it.
	window.matchMedia = vi.fn().mockImplementation((query: string) => ({
		matches: false,
		media: query,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}))
})

function renderWith(
	internalPages: DashboardInternalPages,
	plan: Plan = 'free',
	sidebarProjects: ComponentProps<
		typeof DashboardSidebarContent
	>['sidebarProjects'] = []
) {
	const router = createMemoryRouter([
		{
			path: '/',
			element: (
				<SidebarProvider>
					<DashboardSidebarContent
						actor={{
							id: 'user-1',
							email: 'me@vectreal.com',
							name: 'Moritz',
							avatarUrl: null
						}}
						sidebarProjects={sidebarProjects}
						plan={plan}
						internalPages={internalPages}
					/>
				</SidebarProvider>
			)
		}
	])
	render(<RouterProvider router={router} />)
}

describe('the internal pages in the dashboard sidebar', () => {
	it('links nothing internal for someone the gate does not let in', () => {
		renderWith({ lab: false })

		expect(screen.queryByText(/\(internal\)/)).toBeNull()
	})

	it('links the page the gate lets this user open, marked internal', () => {
		renderWith({ lab: true })

		expect(
			screen.getByRole('link', { name: 'Go to Lab (internal)' })
		).toHaveAttribute('href', '/dashboard/lab/generations')
	})
})

describe('the plan in the dashboard sidebar', () => {
	it('names the plan as pricing does, not by its id', () => {
		renderWith({ lab: false }, 'business')

		expect(screen.getAllByText('Team Plan').length).toBeGreaterThan(0)
		expect(screen.queryByText('Business Plan')).toBeNull()
	})
})

it('names the organization of a project only where it is given', () => {
	renderWith({ lab: false }, 'free', [
		{ id: 'project-1', name: 'Chairs', organizationName: 'Nordform' },
		{ id: 'project-2', name: 'Lamps', organizationName: null }
	])

	expect(
		screen.getByRole('link', { name: 'Go to project Chairs in Nordform' })
			.textContent
	).toBe('ChairsNordform')
	expect(
		screen.getByRole('link', { name: 'Go to project Lamps' }).textContent
	).toBe('Lamps')
})
