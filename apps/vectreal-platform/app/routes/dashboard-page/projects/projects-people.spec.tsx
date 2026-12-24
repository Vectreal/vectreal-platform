// @vitest-environment jsdom
/**
 * The page about who can open a project: what its action passes on and how it
 * answers a refusal, and that the project stays in view behind the drawer. Who
 * may change what is `project-people.integration.spec.ts`.
 */
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DashboardPermissionError } from '../../../lib/domain/dashboard/dashboard-operations'
import ProjectPage from './project'
import { action, loader } from './projects-people'

import type { ComponentType } from 'react'

const {
	changeProjectPeople,
	getProjectPeople,
	ensureValidCsrfFormData,
	reportServerError,
	sendInvitations,
	ProjectPeopleError
} = vi.hoisted(() => ({
	changeProjectPeople: vi.fn(),
	getProjectPeople: vi.fn(),
	ensureValidCsrfFormData: vi.fn(),
	reportServerError: vi.fn(),
	sendInvitations: vi.fn(),
	ProjectPeopleError: class extends Error {}
}))

vi.mock('../../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../../../lib/http/csrf.server', () => ({ ensureValidCsrfFormData }))
vi.mock('../../../lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: async () => ({ user: { id: 'user-1' } }),
	loadAuthenticatedSession: async () => ({ user: { id: 'user-1' } })
}))
vi.mock('../../../lib/domain/project/project-people.server', () => ({
	changeProjectPeople,
	getProjectPeople,
	offersProjectPeople: vi.fn(),
	ProjectPeopleError
}))
vi.mock('../../../lib/domain/invitation/send-invitation.server', () => ({
	sendInvitations
}))
vi.mock('../../../lib/observability/report-server-error.server', () => ({
	reportServerError
}))
vi.mock('../../../components/dashboard', () => ({
	ContentListing: () => <p>The scenes of the project</p>
}))

const PERSON = '44444444-4444-4444-8444-444444444444'
const params = { projectId: 'project-1' }

async function submit(fields: Array<[string, string]>) {
	const body = new FormData()
	for (const [key, value] of fields) body.append(key, value)
	return (await action({
		request: new Request('https://vectreal.com/', { method: 'POST', body }),
		params
	} as never)) as unknown as Response & { data: { error: string } }
}

beforeEach(() => {
	changeProjectPeople.mockReset().mockResolvedValue([])
	sendInvitations.mockReset().mockResolvedValue({ failed: 0 })
	getProjectPeople.mockReset()
	ensureValidCsrfFormData.mockReset().mockResolvedValue(null)
	reportServerError.mockReset()
})

describe('the action', () => {
	it('passes on what changed and goes back to where it was opened', async () => {
		const answer = await submit([
			['access', 'private'],
			['add', PERSON],
			['invite', 'nina@studio.example'],
			['withdraw', PERSON],
			['returnTo', '/dashboard/projects?view=table']
		])
		expect(changeProjectPeople).toHaveBeenCalledWith('project-1', 'user-1', {
			access: 'private',
			add: [PERSON],
			remove: [],
			invite: ['nina@studio.example'],
			withdraw: [PERSON]
		})
		expect(answer.headers.get('Location')).toBe(
			'/dashboard/projects?view=table'
		)
	})

	it('sends what was saved, and says so when an email fails', async () => {
		changeProjectPeople.mockResolvedValue(['one', 'two'])
		sendInvitations.mockResolvedValue({ failed: 1 })
		const { data } = await submit([['invite', 'nina@studio.example']])
		expect(sendInvitations).toHaveBeenCalledWith(
			['one', 'two'],
			expect.stringMatching(/^https?:/)
		)
		expect(data.error).toMatch(/^Saved, but 1 invitation email could not/)
	})

	it('changes nothing for a form from another site', async () => {
		const refusal = new Response(null, { status: 403 })
		ensureValidCsrfFormData.mockResolvedValue(refusal)
		expect(await submit([['access', 'private']])).toBe(refusal)
		expect(changeProjectPeople).not.toHaveBeenCalled()
	})

	it.each([
		[['access', 'everybody']],
		[['add', 'not an id']],
		[['invite', 'info@müller.de']]
	] as Array<[[string, string]]>)('refuses %j', async (field) => {
		const { data } = await submit([field])
		expect(data.error).toBe('That was not a valid choice.')
		expect(changeProjectPeople).not.toHaveBeenCalled()
	})

	it('shows a refusal, and keeps what went wrong inside to the log', async () => {
		changeProjectPeople.mockRejectedValueOnce(
			new ProjectPeopleError('This is not available yet.')
		)
		expect((await submit([['access', 'private']])).data.error).toBe(
			'This is not available yet.'
		)
		expect(reportServerError).not.toHaveBeenCalled()

		changeProjectPeople.mockRejectedValueOnce(new Error('relation missing'))
		expect((await submit([['access', 'private']])).data.error).toBe(
			'Failed to change who can open this project'
		)
		expect(reportServerError).toHaveBeenCalledOnce()
	})
})

describe('the loader', () => {
	const status = async () => {
		try {
			await loader({
				request: new Request('https://vectreal.com/'),
				params
			} as never)
			return 200
		} catch (thrown) {
			return (thrown as Response).status
		}
	}

	it('finds nothing for a project that is not theirs, and refuses by role', async () => {
		getProjectPeople.mockResolvedValueOnce(null)
		expect(await status()).toBe(404)
		getProjectPeople.mockRejectedValueOnce(
			new DashboardPermissionError('project-member:manage', 'member')
		)
		expect(await status()).toBe(403)
	})
})

it.each([
	['people', true],
	['edit', true],
	['some-scene', false]
])('the project shows behind /%s: %s', async (segment, shown) => {
	const Page = ProjectPage as unknown as ComponentType<{ loaderData: unknown }>
	render(
		<RouterProvider
			router={createMemoryRouter(
				[
					{
						path: '/dashboard/projects/:projectId',
						element: (
							<Page
								loaderData={{
									project: { id: 'project-1', name: 'Shop' },
									folders: [],
									scenes: []
								}}
							/>
						),
						children: [{ path: '*', element: <p>What is on top</p> }]
					}
				],
				{ initialEntries: [`/dashboard/projects/project-1/${segment}`] }
			)}
		/>
	)
	expect(await screen.findByText('What is on top')).toBeTruthy()
	expect(screen.queryByText('The scenes of the project') !== null).toBe(shown)
})
