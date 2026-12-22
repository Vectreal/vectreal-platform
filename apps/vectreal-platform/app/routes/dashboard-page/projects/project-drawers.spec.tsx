// @vitest-environment jsdom
/**
 * A save the server refuses says so. Both project drawers read only
 * `fieldErrors`, so a refusal without a field looked like a button that does
 * nothing.
 */
import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
	toastError,
	reportServerError,
	createProject,
	getProject,
	getUserOrganizations
} = vi.hoisted(() => ({
	toastError: vi.fn(),
	reportServerError: vi.fn(),
	createProject: vi.fn(),
	getProject: vi.fn(),
	getUserOrganizations: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { error: toastError } }))
vi.mock('../../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../../../lib/http/csrf.server', () => ({
	ensureValidCsrfFormData: vi.fn()
}))
vi.mock('../../../lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: async () => ({ user: { id: 'user-1' } }),
	loadAuthenticatedSession: async () => ({ user: { id: 'user-1' } })
}))
vi.mock('../../../lib/domain/user/user-repository.server', () => ({
	getUserOrganizations
}))
vi.mock('../../../lib/domain/project/project-repository.server', () => ({
	createProject,
	getProject,
	getUserProjects: vi.fn(),
	updateProject: vi.fn()
}))
vi.mock('../../../lib/observability/report-server-error.server', () => ({
	reportServerError
}))
vi.mock('../../../lib/observability/use-error-report', () => ({
	useErrorReport: () => undefined
}))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))

import { DashboardErrorBoundary } from '../../../components/errors'
import { QuotaExceededError } from '../../../lib/domain/billing/quota-exceeded-error'
import * as editRoute from './projects-edit'
import ProjectsEditPage from './projects-edit'
import ProjectsNewPage, { action as createAction } from './projects-new'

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

const NewPage = ProjectsNewPage as unknown as ComponentType<
	Record<string, unknown>
>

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
		Page: NewPage,
		loaderData: {
			organizations,
			projectCreationCapabilities: {},
			projectLimitNotices: {}
		}
	}
]

beforeEach(() => {
	toastError.mockReset()
	reportServerError.mockReset()
})

async function create() {
	const body = new FormData()
	body.set('name', 'Storefront')
	body.set('organizationId', 'org-1')
	const answer = (await createAction({
		request: new Request('https://vectreal.com/', { method: 'POST', body })
	} as never)) as unknown as { data: unknown }
	return answer.data
}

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

describe('a project limit reached since the page loaded', () => {
	it('is marked by the action, not worded by it', async () => {
		createProject.mockRejectedValue(
			new QuotaExceededError({
				limitKey: 'projects_total',
				limit: 1,
				currentValue: 1,
				plan: 'free',
				upgradeTo: 'pro',
				message: 'Project limit reached'
			} as never)
		)
		expect(await create()).toMatchObject({ limitReached: true })
	})

	it.each([
		['the only organization', false],
		['one of two organizations', true]
	])('is drawn once for %s, without a toast', async (_name, elsewhere) => {
		const capability = {
			canCreateProject: false,
			quotaExceeded: true
		}
		const router = createMemoryRouter(
			[
				{
					path: '*',
					element: (
						<NewPage
							loaderData={{
								organizations,
								projectCreationCapabilities: {
									'org-1': capability,
									...(elsewhere && {
										'org-2': { canCreateProject: true, quotaExceeded: false }
									})
								},
								projectLimitNotices: {
									'org-1': {
										title: 'Projects limit reached',
										body: 'Free includes 1 project.',
										upgrade: null,
										limitKey: 'projects_total',
										plan: 'free'
									}
								}
							}}
							actionData={{
								error: 'Project limit reached',
								limitReached: true
							}}
						/>
					)
				}
			],
			{ initialEntries: ['/dashboard/projects/new'] }
		)
		await act(async () => {
			render(<RouterProvider router={router} />)
		})

		expect(screen.getAllByText('Projects limit reached')).toHaveLength(1)
		expect(toastError).not.toHaveBeenCalled()
	})
})

it('keeps any other failure to create a project to the report', async () => {
	const failure = new Error('Failed query: insert into "projects"')
	createProject.mockRejectedValue(failure)

	expect(await create()).toEqual({ error: 'Failed to create project' })
	expect(reportServerError).toHaveBeenCalledWith(failure, expect.anything())
})

it('puts a refused edit in place of the project, not below it', async () => {
	getProject.mockResolvedValue({ id: 'project-1', organizationId: 'org-1' })
	getUserOrganizations.mockResolvedValue([
		{ organization: { id: 'org-1' }, membership: { role: 'member' } }
	])
	const router = createMemoryRouter(
		[
			{
				path: '/dashboard/projects/:projectId',
				HydrateFallback: () => null,
				ErrorBoundary: DashboardErrorBoundary,
				element: (
					<>
						Add your first scene
						<Outlet />
					</>
				),
				children: [
					{ path: 'edit', ...(editRoute as object), Component: () => null }
				]
			}
		],
		{ initialEntries: ['/dashboard/projects/project-1/edit'] }
	)
	render(<RouterProvider router={router} />)

	await screen.findByText(
		'Only organization owners and admins can edit this project.'
	)
	expect(screen.queryByText('Add your first scene')).toBeNull()
})
