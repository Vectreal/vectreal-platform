// @vitest-environment jsdom
/**
 * A save the server refuses says so. Both project drawers read only
 * `fieldErrors`, so a refusal without a field, such as a missing right or a
 * reached limit, looked like a button that does nothing.
 */
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }))

vi.mock('sonner', () => ({ toast: { error: toastError } }))
vi.mock('../../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../../../lib/http/csrf.server', () => ({
	ensureValidCsrfFormData: vi.fn()
}))
vi.mock('../../../lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: vi.fn(),
	loadAuthenticatedSession: vi.fn()
}))
vi.mock('../../../lib/domain/user/user-repository.server', () => ({
	getUserOrganizations: vi.fn()
}))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))

import ProjectsEditPage from './projects-edit'
import ProjectsNewPage from './projects-new'

import type { ComponentType } from 'react'

// Radix measures with a ResizeObserver, which jsdom does not have.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const organizations = [
	{ organization: { id: 'org-1', name: 'Acme' }, membership: { role: 'owner' } }
]

const DRAWERS = [
	{
		name: 'edit',
		path: '/dashboard/projects/project-1/edit',
		Page: ProjectsEditPage as unknown as ComponentType<Record<string, unknown>>,
		loaderData: {
			project: { id: 'project-1', name: 'Shop', organizationId: 'org-1' },
			organizations,
			canDelete: true
		}
	},
	{
		name: 'new',
		path: '/dashboard/projects/new',
		Page: ProjectsNewPage as unknown as ComponentType<Record<string, unknown>>,
		loaderData: {
			organizations,
			projectCreationCapabilities: {},
			projectLimitNotices: {}
		}
	}
]

beforeEach(() => {
	toastError.mockReset()
})

describe.each(DRAWERS)(
	'the $name project drawer',
	({ path, Page, loaderData }) => {
		const answer = async (actionData: unknown) => {
			const router = createMemoryRouter(
				[
					{
						path: '*',
						element: <Page loaderData={loaderData} actionData={actionData} />
					}
				],
				{ initialEntries: [path] }
			)
			// The form validates itself after mount, off the render.
			await act(async () => {
				render(<RouterProvider router={router} />)
			})
		}

		it('says why a save was refused', async () => {
			await answer({
				error: 'Only organization owners and admins can edit this.'
			})

			expect(toastError).toHaveBeenCalledWith(
				'Only organization owners and admins can edit this.'
			)
		})

		it('leaves a mistake in a field to the field', async () => {
			await answer({
				error: 'Validation failed',
				fieldErrors: { name: 'Too short' }
			})

			expect(toastError).not.toHaveBeenCalled()
		})
	}
)
