/**
 * The project edit action saves the name, the allowed embed domains and the
 * embed restriction, and nothing else: projects carry no slug, so a form
 * posted by an older client that still sends one changes nothing it names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DashboardPermissionError } from '../../../lib/domain/dashboard/dashboard-operations'
import { action, loader } from './projects-edit'

import type { Route } from './+types/projects-edit'

const {
	updateProject,
	ensureValidCsrfFormData,
	getProject,
	getUserOrganizations,
	reportServerError,
	resolveProjectMembership
} = vi.hoisted(() => ({
	getProject: vi.fn(),
	getUserOrganizations: vi.fn(),
	reportServerError: vi.fn(),
	resolveProjectMembership: vi.fn(),
	updateProject: vi.fn(),
	ensureValidCsrfFormData: vi.fn()
}))

vi.mock('../../../db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../../../lib/http/csrf.server', () => ({ ensureValidCsrfFormData }))
vi.mock('../../../lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: vi.fn(async () => ({ user: { id: 'user-1' } }))
}))
vi.mock('../../../lib/domain/project/project-repository.server', () => ({
	getProject,
	updateProject
}))
vi.mock('../../../lib/domain/dashboard/dashboard-permissions.server', () => ({
	resolveProjectMembership
}))
vi.mock('../../../lib/domain/user/user-repository.server', () => ({
	getUserOrganizations
}))
vi.mock('../../../lib/observability/report-server-error.server', () => ({
	reportServerError
}))

function submit(fields: Record<string, string>) {
	const body = new FormData()
	for (const [key, value] of Object.entries(fields)) body.set(key, value)
	const request = new Request(
		'https://vectreal.com/dashboard/projects/project-1/edit',
		{ method: 'POST', body }
	)
	return action({
		request,
		params: { projectId: 'project-1' }
	} as unknown as Route.ActionArgs)
}

beforeEach(() => {
	updateProject.mockReset().mockResolvedValue({})
	ensureValidCsrfFormData.mockReset().mockResolvedValue(null)
})

describe('project edit action', () => {
	it('leaves the sites as they are for a form that was not shown them', async () => {
		await submit({ name: 'Storefront' })

		expect(updateProject).toHaveBeenCalledWith(
			'project-1',
			{ name: 'Storefront' },
			'user-1'
		)
	})

	it('saves the name and domains, and ignores a slug an older form still sends', async () => {
		await submit({
			name: 'Storefront',
			slug: 'storefront',
			allowedEmbedDomains: 'shop.example'
		})

		expect(updateProject).toHaveBeenCalledWith(
			'project-1',
			{
				name: 'Storefront',
				allowedEmbedDomains: 'shop.example',
				embedRestricted: null
			},
			'user-1'
		)
	})

	/*
	  A page from before the switch posts no field. It means what the list
	  always meant, so the restriction is read from the list again: an empty
	  list from that page shows the embed anywhere, as it expects.
	*/
	it('reads the restriction from the list again for a form without the switch', async () => {
		await submit({ name: 'Storefront', allowedEmbedDomains: '' })

		expect(updateProject).toHaveBeenCalledWith(
			'project-1',
			{ name: 'Storefront', allowedEmbedDomains: null, embedRestricted: null },
			'user-1'
		)
	})

	it('saves the switch off past a list that no longer validates, keeping it as stored', async () => {
		await submit({
			name: 'Storefront',
			allowedEmbedDomains: 'shop_store.example.com',
			embedRestricted: 'off'
		})

		expect(updateProject).toHaveBeenCalledWith(
			'project-1',
			{ name: 'Storefront', embedRestricted: false },
			'user-1'
		)
	})

	it('still refuses a list that does not validate while the switch is on', async () => {
		const result = (await submit({
			name: 'Storefront',
			allowedEmbedDomains: 'shop_store.example.com',
			embedRestricted: 'on'
		})) as unknown as { data: { fieldErrors: Record<string, string> } }

		expect(result.data.fieldErrors.allowedEmbedDomains).toBeTruthy()
		expect(updateProject).not.toHaveBeenCalled()
	})

	it.each([
		['on', true],
		['off', false]
	])('saves the switch as %s, keeping the list', async (value, expected) => {
		await submit({
			name: 'Storefront',
			allowedEmbedDomains: 'shop.example',
			embedRestricted: value
		})

		expect(updateProject).toHaveBeenCalledWith(
			'project-1',
			{
				name: 'Storefront',
				allowedEmbedDomains: 'shop.example',
				embedRestricted: expected
			},
			'user-1'
		)
	})

	it('refuses the switch on with no site, saving nothing', async () => {
		const result = (await submit({
			name: 'Storefront',
			allowedEmbedDomains: '',
			embedRestricted: 'on'
		})) as unknown as { data: { fieldErrors: Record<string, string> } }

		expect(result.data.fieldErrors.allowedEmbedDomains).toMatch(
			/Add at least one site/
		)
		expect(updateProject).not.toHaveBeenCalled()
	})

	it('saves the switch off with no site, which shows the embed anywhere', async () => {
		await submit({
			name: 'Storefront',
			allowedEmbedDomains: '',
			embedRestricted: 'off'
		})

		expect(updateProject).toHaveBeenCalledWith(
			'project-1',
			{ name: 'Storefront', allowedEmbedDomains: null, embedRestricted: false },
			'user-1'
		)
	})
})

describe('a save the server refuses', () => {
	const save = async () =>
		(
			(await submit({ name: 'Storefront' })) as unknown as {
				data: { error: string }
			}
		).data.error

	it('leaves a lost role to the loader, which runs next', async () => {
		updateProject.mockRejectedValue(
			new DashboardPermissionError('project:update', 'member')
		)
		expect(await submit({ name: 'Storefront' })).toMatchObject({
			data: { refused: true }
		})
	})

	it('keeps any other failure to the report', async () => {
		const failure = new Error('Failed query: update "projects" set')
		updateProject.mockRejectedValue(failure)
		expect(await save()).toBe('Failed to update project')
		expect(reportServerError).toHaveBeenCalledWith(failure, expect.anything())
	})
})

describe('project edit page', () => {
	const open = (role: string, isResourceOwner = false) => {
		resolveProjectMembership.mockResolvedValue({ role, isResourceOwner })
		getProject.mockResolvedValue({ id: 'project-1', organizationId: 'org-1' })
		getUserOrganizations.mockResolvedValue([
			{ organization: { id: 'org-1' }, membership: { role } }
		])
		return loader({
			request: new Request('https://vectreal.com/'),
			params: { projectId: 'project-1' }
		} as unknown as Route.LoaderArgs)
	}

	it('refuses a member, who could not save it', async () => {
		await expect(open('member')).rejects.toMatchObject({ status: 403 })
	})

	it.each(['owner', 'admin'])('opens for an %s', async (role) => {
		await expect(open(role)).resolves.toMatchObject({
			data: { canChooseSites: true, canDelete: role === 'owner' }
		})
	})

	it('opens for the member who created it, without the sites', async () => {
		await expect(open('member', true)).resolves.toMatchObject({
			data: { canChooseSites: false, canDelete: false }
		})
	})

	it('refuses a creator who is external now', async () => {
		await expect(open('external', true)).rejects.toMatchObject({ status: 403 })
	})
})
