/**
 * The dashboard layout's loader reports the person's own organization and its
 * plan, whichever they joined first and whichever holds the first project in
 * the sidebar. The sidebar's plan label and the analytics group read these.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
	findDefaultOrganizationId,
	getOrCreateDefaultOrganization,
	getOrgSubscription,
	getPersonalName,
	getUserOrganizations,
	setUpUser
} = vi.hoisted(() => ({
	findDefaultOrganizationId: vi.fn(),
	getOrCreateDefaultOrganization: vi.fn(),
	getOrgSubscription: vi.fn(),
	getPersonalName: vi.fn(),
	getUserOrganizations: vi.fn(),
	setUpUser: vi.fn()
}))

vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	setUpUser,
	loadAuthenticatedSession: vi.fn(async () => ({
		user: {
			id: 'user-1',
			email: 'person@example.test',
			user_metadata: { full_name: 'From the provider' }
		}
	}))
}))
vi.mock('../app/lib/domain/billing/entitlement-service.server', () => ({
	getOrgSubscription
}))
vi.mock('../app/lib/domain/project/project-repository.server', () => ({
	getSidebarProjects: vi.fn(async () => [
		{ id: 'project-1', name: 'Atrium', organizationName: 'Joined first' }
	])
}))
vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	findDefaultOrganizationId,
	getOrCreateDefaultOrganization,
	getPersonalName,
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

	it('names the person as stored, and else as their sign-in does', async () => {
		findDefaultOrganizationId.mockResolvedValue('own')

		getPersonalName.mockResolvedValueOnce('Lena Hoff')
		expect(await load()).toMatchObject({
			data: { actor: { name: 'Lena Hoff' } }
		})

		getPersonalName.mockResolvedValueOnce(null)
		expect(await load()).toMatchObject({
			data: { actor: { name: 'From the provider' } }
		})
	})

	it('creates one for a member who owns none yet', async () => {
		findDefaultOrganizationId.mockResolvedValue(null)
		getOrCreateDefaultOrganization.mockResolvedValue({ id: 'own' })

		expect(await load()).toMatchObject({
			data: { organizationId: 'own', plan: 'pro' }
		})
	})

	it('sends someone without any organization to onboarding', async () => {
		findDefaultOrganizationId.mockResolvedValue(null)
		getUserOrganizations.mockResolvedValue([])

		const response = await load()

		expect(response).toBeInstanceOf(Response)
		expect((response as Response).headers.get('Location')).toBe('/onboarding')
	})

	it('sends someone who cannot have a profile to the sign-in instead', async () => {
		findDefaultOrganizationId.mockResolvedValue(null)
		getUserOrganizations.mockResolvedValue([])
		const toSignIn = Response.redirect('http://localhost/sign-in', 302)
		setUpUser.mockRejectedValue(toSignIn)

		await expect(load()).rejects.toBe(toSignIn)
		// With the user it has: the route beside it may have ended the session.
		expect(setUpUser).toHaveBeenLastCalledWith(
			expect.any(Request),
			expect.objectContaining({ id: 'user-1' })
		)
	})
})
