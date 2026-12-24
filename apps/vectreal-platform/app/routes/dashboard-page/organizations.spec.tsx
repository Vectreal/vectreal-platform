// @vitest-environment jsdom
/**
 * The organizations list says each thing once: the name, the size with the
 * plan, and the role of the person looking.
 */
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it, vi } from 'vitest'

vi.mock('../../db/client', () => ({ getDbClient: () => ({}) }))

import OrganizationsPage, { shouldRevalidate } from './organizations'

const organization = (
	name: string,
	role: string,
	members: number,
	projects: number,
	plan: string
) => ({
	organization: { id: `id-of-${name}`, name },
	membership: { role, joinedAt: new Date('2026-01-01') },
	size: { members, projects, plan }
})

async function openList(organizations: unknown[]) {
	render(
		<RouterProvider
			router={createMemoryRouter(
				[
					{
						path: '/dashboard/organizations',
						loader: () => ({ organizations }),
						HydrateFallback: () => null,
						Component: OrganizationsPage
					}
				],
				{ initialEntries: ['/dashboard/organizations'] }
			)}
		/>
	)
	return within(await screen.findByRole('list')).getAllByRole('listitem')
}

it('gives each organization one row that leads to it', async () => {
	const [nordform, acme] = await openList([
		organization('Acme', 'member', 1, 0, 'free'),
		organization('Nordform', 'owner', 4, 3, 'business')
	])

	// Yours first, whatever order they came in.
	expect(nordform.textContent).toBe(
		'Nordform4 members • 3 projects • Team planowner'
	)
	expect(acme.textContent).toBe('Acme1 member • Free planmember')
	expect(
		within(nordform).getByRole('link', { name: /Nordform/ })
	).toHaveProperty('pathname', '/dashboard/organizations/id-of-Nordform')
})

it('shows no id', async () => {
	await openList([organization('Acme', 'owner', 1, 1, 'free')])
	expect(screen.queryByText(/id-of/)).toBeNull()
})

it('reloads on the way back to the list, not on the way into one', () => {
	const goingTo = (pathname: string) =>
		shouldRevalidate({
			nextUrl: new URL(pathname, 'https://app.test')
		} as Parameters<typeof shouldRevalidate>[0])

	expect(goingTo('/dashboard/organizations')).toBe(true)
	expect(goingTo('/dashboard/organizations/id-of-Acme')).toBe(false)
})
