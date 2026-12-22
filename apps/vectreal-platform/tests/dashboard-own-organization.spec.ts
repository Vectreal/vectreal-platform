/**
 * The sidebar's plan label and the analytics group speak about the person's
 * own organization, whichever they joined first and whichever holds the first
 * project in the sidebar.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findDefaultOrganizationId, getOrgSubscription, getUserOrganizations } =
	vi.hoisted(() => ({
		findDefaultOrganizationId: vi.fn(),
		getOrgSubscription: vi.fn(),
		getUserOrganizations: vi.fn()
	}))

vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedSession: vi.fn(async () => ({
		user: { id: 'user-1', email: 'person@example.test', user_metadata: {} }
	}))
}))
vi.mock('../app/lib/domain/billing/entitlement-service.server', () => ({
	getOrgSubscription
}))
vi.mock('../app/lib/domain/project/project-repository.server', () => ({
	getSidebarProjects: vi.fn(async () => [
		{ id: 'project-1', name: 'Atrium', organizationId: 'joined-first' }
	])
}))
vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	findDefaultOrganizationId,
	getUserOrganizations
}))

import { loader } from '../app/routes/layouts/dashboard-layout'

const load = () =>
	loader({
		request: new Request('http://localhost/dashboard')
	} as unknown as Parameters<typeof loader>[0])

describe('dashboard layout loader', () => {
	beforeEach(() => {
		getUserOrganizations.mockResolvedValue([
			{ organization: { id: 'joined-first' }, membership: { role: 'member' } },
			{ organization: { id: 'own' }, membership: { role: 'owner' } }
		])
		getOrgSubscription.mockImplementation(async (id: string) => ({
			plan: id === 'own' ? 'pro' : 'enterprise'
		}))
	})

	it("reports the person's own organization and its plan", async () => {
		findDefaultOrganizationId.mockResolvedValue('own')

		expect(await load()).toMatchObject({
			data: { organizationId: 'own', plan: 'pro' }
		})
	})

	it('reports no organization for a member who owns none yet', async () => {
		findDefaultOrganizationId.mockResolvedValue(null)

		expect(await load()).toMatchObject({
			data: { organizationId: null, plan: 'free' }
		})
	})

	it('sends someone without any organization to onboarding', async () => {
		findDefaultOrganizationId.mockResolvedValue(null)
		getUserOrganizations.mockResolvedValue([])

		const response = await load()

		expect(response).toBeInstanceOf(Response)
		expect((response as Response).headers.get('Location')).toBe('/onboarding')
	})
})
