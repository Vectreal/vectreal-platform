// @vitest-environment jsdom
/**
 * A save the server refuses says so. Both project drawers read only
 * `fieldErrors`, so a refusal without a field looked like a button that does
 * nothing.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import {
	createMemoryRouter,
	Outlet,
	RouterProvider,
	useActionData,
	useLoaderData
} from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
	toastError,
	reportServerError,
	createProject,
	getProject,
	getUserOrganizations,
	resolveProjectMembership,
	updateProject
} = vi.hoisted(() => ({
	toastError: vi.fn(),
	reportServerError: vi.fn(),
	createProject: vi.fn(),
	getProject: vi.fn(),
	getUserOrganizations: vi.fn(),
	resolveProjectMembership: vi.fn(),
	updateProject: vi.fn()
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
vi.mock('../../../lib/domain/dashboard/dashboard-permissions.server', () => ({
	resolveProjectMembership
}))
vi.mock('../../../lib/domain/user/user-repository.server', () => ({
	getUserOrganizations
}))
vi.mock('../../../lib/domain/project/project-repository.server', () => ({
	createProject,
	getProject,
	getUserProjects: vi.fn(),
	updateProject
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
import { DashboardPermissionError } from '../../../lib/domain/dashboard/dashboard-operations'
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

const ProjectsEdit = ProjectsEditPage as unknown as ComponentType<
	Record<string, unknown>
>

const DRAWERS = [
	{
		name: 'edit',
		path: '/dashboard/projects/project-1/edit',
		Page: ProjectsEdit,
		loaderData: {
			project: { id: 'project-1', name: 'Shop', organizationId: 'org-1' },
			organizations,
			canChooseSites: true,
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

async function create(access?: string) {
	const body = new FormData()
	body.set('name', 'Storefront')
	body.set('organizationId', 'org-1')
	if (access) body.set('access', access)
	const answer = (await createAction({
		request: new Request('https://vectreal.com/', { method: 'POST', body })
	} as never)) as unknown as { data: unknown }
	return answer.data
}

it.each([
	{ canChooseSites: true, shown: true },
	// A server of the release before sends nothing, and reads a missing list as
	// no sites at all.
	{ canChooseSites: undefined, shown: true },
	{ canChooseSites: false, shown: false }
])(
	'the edit drawer has the sites: $shown, for $canChooseSites',
	async ({ canChooseSites, shown }) => {
		const [{ path, loaderData }] = DRAWERS
		const element = (
			<ProjectsEdit loaderData={{ ...loaderData, canChooseSites }} />
		)
		const router = createMemoryRouter([{ path: '*', element }], {
			initialEntries: [path]
		})
		await act(async () => {
			render(<RouterProvider router={router} />)
		})

		expect(screen.queryAllByText('Only show on my sites')).toHaveLength(
			shown ? 1 : 0
		)
	}
)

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

		it('says that a save failed', async () => {
			await answer({ error: 'Failed to update project' })

			expect(toastError).toHaveBeenCalledWith('Failed to update project')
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
		expect(screen.getByRole('status').textContent).toContain(
			'Projects limit reached'
		)
		expect(toastError).not.toHaveBeenCalled()
	})
})

describe('who can open a new project', () => {
	it.each(['organization', 'private'])(
		'is created as chosen: %s',
		async (access) => {
			createProject.mockReset().mockRejectedValue(new Error('far enough'))
			await create(access)
			expect(createProject.mock.calls[0]).toContain(access)
		}
	)

	it.each([
		[true, 'private'],
		[false, null]
	])('is asked with sharing on: %s', async (canShare, posted) => {
		const element = (
			<NewPage
				loaderData={{
					organizations,
					projectCreationCapabilities: { 'org-1': { canCreateProject: true } },
					projectLimitNotices: {},
					canShare
				}}
			/>
		)
		const router = createMemoryRouter([{ path: '*', element }], {
			initialEntries: ['/dashboard/projects/new']
		})
		await act(async () => {
			render(<RouterProvider router={router} />)
		})
		const choice = screen.queryByRole('button', {
			name: /Only people you choose/
		})
		expect(choice !== null).toBe(canShare)
		if (choice) fireEvent.click(choice)
		const form = screen
			.getByRole('button', { name: /Create Project/ })
			.closest('form') as HTMLFormElement
		expect(new FormData(form).get('access')).toBe(posted)
	})
})

it('keeps any other failure to create a project to the report', async () => {
	const failure = new Error('Failed query: insert into "projects"')
	createProject.mockRejectedValue(failure)

	expect(await create()).toEqual({ error: 'Failed to create project' })
	expect(reportServerError).toHaveBeenCalledWith(failure, expect.anything())
})

describe('a refused edit takes the place of the project', () => {
	const as = (role: string) => [
		{ organization: { id: 'org-1' }, membership: { role } }
	]
	const pageLoader = vi.fn(() => null)
	const open = async () => {
		pageLoader.mockClear()
		getProject.mockResolvedValue({ id: 'project-1', organizationId: 'org-1' })
		const router = createMemoryRouter(
			[
				{
					path: '/dashboard/projects/:projectId',
					HydrateFallback: () => null,
					loader: () => pageLoader(),
					ErrorBoundary: DashboardErrorBoundary,
					element: (
						<>
							Add your first scene
							<Outlet />
						</>
					),
					children: [
						{
							path: 'edit',
							...(editRoute as object),
							Component: () => (
								<ProjectsEdit
									loaderData={useLoaderData()}
									actionData={useActionData()}
								/>
							)
						}
					]
				}
			],
			{ initialEntries: ['/dashboard/projects/project-1/edit'] }
		)
		await act(async () => {
			render(<RouterProvider router={router} />)
		})
		return router
	}
	const roleIs = (role: string) => {
		getUserOrganizations.mockResolvedValue(as(role))
		resolveProjectMembership.mockResolvedValue({ role, isResourceOwner: false })
	}
	const expectOnlyTheRefusal = async () => {
		await screen.findByText(
			/Only organization owners and admins, and the member who created it, can edit this project\./
		)
		expect(screen.queryByText('Add your first scene')).toBeNull()
		expect(toastError).not.toHaveBeenCalled()
	}

	it('when a member opens it', async () => {
		roleIs('member')
		await open()

		await expectOnlyTheRefusal()
	})

	it('when the role is lost before saving', async () => {
		roleIs('admin')
		const router = await open()
		await screen.findByText('Add your first scene')

		roleIs('member')
		updateProject.mockRejectedValue(
			new DashboardPermissionError('project:update', 'member')
		)
		const formData = new FormData()
		formData.set('name', 'Storefront')
		await act(() =>
			router.navigate('/dashboard/projects/project-1/edit', {
				formMethod: 'post',
				formData
			})
		)

		await expectOnlyTheRefusal()
		// The page too, or it would go on offering to edit.
		expect(pageLoader).toHaveBeenCalledTimes(2)
	})
})
