import { readFileSync } from 'node:fs'

import {
	canPerformDashboardOperation,
	DASHBOARD_OPERATION_ROLES,
	deleteOperationFor,
	describeDashboardOperationDenial,
	moveOperationFor,
	renameOperationFor,
	rolesFor,
	type DashboardOperation,
	type MembershipRole
} from './dashboard-operations'

const ROLES: MembershipRole[] = ['owner', 'admin', 'member', 'external']

/**
 * The expected matrix, written out longhand rather than derived from the table
 * under test. A test that recomputes the implementation proves nothing; this
 * one fails if a rule is loosened by accident.
 */
const EXPECTED: Record<DashboardOperation, MembershipRole[]> = {
	'project:open-any': ['owner', 'admin'],
	'project:open-shared': ['owner', 'admin', 'member'],
	'project:read': ['owner', 'admin', 'member', 'external'],
	'project:create': ['owner', 'admin', 'member'],
	'project:update': ['owner', 'admin'],
	'project-embed-domains:update': ['owner', 'admin'],
	'project:delete': ['owner'],
	'project-member:manage': ['owner', 'admin'],
	'scene-folder:create': ['owner', 'admin', 'member', 'external'],
	'scene-folder:update': ['owner', 'admin'],
	'scene-folder:move': ['owner', 'admin', 'member', 'external'],
	'scene-folder:delete': ['owner', 'admin'],
	'scene:read': ['owner', 'admin', 'member', 'external'],
	'scene:create': ['owner', 'admin', 'member', 'external'],
	'scene:publish': ['owner', 'admin', 'member', 'external'],
	'scene:unpublish': ['owner', 'admin', 'member', 'external'],
	'scene:update': ['owner', 'admin', 'member', 'external'],
	'scene:move': ['owner', 'admin', 'member', 'external'],
	'scene:delete': ['owner', 'admin'],
	'organization:update': ['owner', 'admin'],
	'organization:delete': ['owner'],
	'organization:hand-over': ['owner'],
	'organization-member:read': ['owner', 'admin', 'member'],
	'organization-member:invite': ['owner', 'admin'],
	'organization-member:update': ['owner', 'admin'],
	'organization-member:remove': ['owner', 'admin'],
	'api-key:create': ['owner', 'admin'],
	'api-key:read': ['owner', 'admin'],
	'api-key:update': ['owner', 'admin'],
	'api-key:revoke': ['owner', 'admin'],
	'api-key:rotate': ['owner', 'admin'],
	'billing:manage': ['owner', 'admin']
}

describe('dashboard operation permissions', () => {
	it('covers every declared operation and nothing more', () => {
		expect(Object.keys(DASHBOARD_OPERATION_ROLES).sort()).toEqual(
			Object.keys(EXPECTED).sort()
		)
	})

	it('matches the expected role matrix', () => {
		for (const operation of Object.keys(EXPECTED) as DashboardOperation[]) {
			for (const role of ROLES) {
				expect(
					canPerformDashboardOperation(operation, { role }),
					`${operation} / ${role}`
				).toBe(EXPECTED[operation].includes(role))
			}
		}
	})

	it.each(['project:update', 'project-member:manage'] as const)(
		'lets the creator of a project %s only while they are a member',
		(operation) => {
			const creator = (role: MembershipRole) =>
				canPerformDashboardOperation(operation, { role, isResourceOwner: true })

			expect(creator('member')).toBe(true)
			expect(creator('external')).toBe(false)
		}
	)

	it('gives the creator of a project nothing else', () => {
		for (const operation of [
			'project:delete',
			'project-embed-domains:update',
			'project:open-any',
			'scene:delete'
		] as const) {
			expect(
				canPerformDashboardOperation(operation, {
					role: 'member',
					isResourceOwner: true
				}),
				operation
			).toBe(false)
		}
	})

	it('names the creator where they may too', () => {
		expect(describeDashboardOperationDenial('project:update', 'member')).toBe(
			'Only organization owners and admins, and the member who created it, can edit this project. Your role is member.'
		)
	})

	it('names who may do what members may', () => {
		expect(describeDashboardOperationDenial('project:create', 'external')).toBe(
			'Only members of the organization can create projects. Your role is external.'
		)
	})

	describe('the tightening this change introduces', () => {
		it('denies scene deletion to members', () => {
			expect(
				canPerformDashboardOperation('scene:delete', { role: 'member' })
			).toBe(false)
		})

		it('denies folder deletion to members who did not create the folder', () => {
			expect(
				canPerformDashboardOperation('scene-folder:delete', {
					role: 'member',
					isResourceOwner: false
				})
			).toBe(false)
		})

		it('still lets members delete a folder they created', () => {
			expect(
				canPerformDashboardOperation('scene-folder:delete', {
					role: 'member',
					isResourceOwner: true
				})
			).toBe(true)
		})

		it('does not let the creator override leak to other operations', () => {
			expect(
				canPerformDashboardOperation('scene:delete', {
					role: 'member',
					isResourceOwner: true
				})
			).toBe(false)
			expect(
				canPerformDashboardOperation('project:delete', {
					role: 'admin',
					isResourceOwner: true
				})
			).toBe(false)
		})
	})

	describe('what stays unchanged', () => {
		it('keeps project deletion owner-only, diverging from RLS on purpose', () => {
			expect(
				canPerformDashboardOperation('project:delete', { role: 'admin' })
			).toBe(false)
			expect(
				canPerformDashboardOperation('project:delete', { role: 'owner' })
			).toBe(true)
		})

		it('still lets members edit and move scenes', () => {
			expect(
				canPerformDashboardOperation('scene:update', { role: 'member' })
			).toBe(true)
			expect(
				canPerformDashboardOperation('scene:move', { role: 'member' })
			).toBe(true)
		})
	})

	describe('operation lookups', () => {
		it('maps entity types to their delete operation', () => {
			expect(deleteOperationFor('project')).toBe('project:delete')
			expect(deleteOperationFor('folder')).toBe('scene-folder:delete')
			expect(deleteOperationFor('scene')).toBe('scene:delete')
		})

		it('maps entity types to their rename operation', () => {
			expect(renameOperationFor('project')).toBe('project:update')
			expect(renameOperationFor('folder')).toBe('scene-folder:update')
			expect(renameOperationFor('scene')).toBe('scene:update')
		})

		it('maps movable entity types to their move operation', () => {
			expect(moveOperationFor('folder')).toBe('scene-folder:move')
			expect(moveOperationFor('scene')).toBe('scene:move')
		})
	})

	describe('denial copy', () => {
		it('names owners only for owner-only operations', () => {
			expect(describeDashboardOperationDenial('project:delete', 'admin')).toBe(
				'Only organization owners can delete this project. Your role is admin.'
			)
		})

		it('names owners and admins otherwise', () => {
			expect(describeDashboardOperationDenial('scene:delete', 'member')).toBe(
				'Only organization owners and admins can delete this scene. Your role is member.'
			)
		})
	})
})

/*
  The billing routes cannot be imported here: each reaches a module that calls
  `getDbClient()` at module scope. So the binding to the table is asserted
  against source, the way the checkout gate's is. Each of the three used to
  carry its own `['owner', 'admin']` list, which is the copy this replaces.
*/
describe('the billing routes', () => {
	const source = (relativePath: string) =>
		readFileSync(new URL(relativePath, import.meta.url), 'utf8')

	it.each([
		'../../../routes/api/billing/checkout.ts',
		'../../../routes/api/billing/portal.ts',
		'../../../routes/dashboard-page/billing-upgrade-success.tsx'
	])('%s asks the table rather than listing roles', (path) => {
		const route = source(path)

		/*
		  The whole gate, from the condition to the refusal: a bare `toContain`
		  on the call also passed with the `!` dropped, which admits members and
		  turns owners away.
		*/
		expect(route).toMatch(
			/if \(\s*!membership \|\|\s*!canPerformDashboardOperation\('billing:manage', \{\s*role: membership\.membership\.role\s*\}\)\s*\) \{\s*(return ApiResponse\.forbidden\(|throw redirect\('\/dashboard\/billing')/
		)
		expect(route).not.toContain("['owner', 'admin']")
	})
})

describe('rolesFor', () => {
	it("answers the table's roles for an operation", () => {
		expect(rolesFor('api-key:read')).toBe(
			DASHBOARD_OPERATION_ROLES['api-key:read']
		)
	})

	it('refuses an operation the resource owner may also perform', () => {
		// A role list would under-grant: a member who made the folder may move it.
		// @ts-expect-error - not a role-only operation
		rolesFor('scene-folder:move')
	})
})

describe('role filters outside the table', () => {
	const source = (relativePath: string) =>
		readFileSync(new URL(relativePath, import.meta.url), 'utf8')

	/** Any array literal of two or more membership roles. */
	const ROLE_LIST =
		/\[\s*'(owner|admin|member)'\s*,\s*'(owner|admin|member)'[^\]]*\]/

	it.each([
		'../auth/api-key-repository.server.ts',
		'../../../routes/dashboard-page/api-keys.tsx',
		'../../../routes/dashboard-page/api-keys-new.tsx',
		'../../../routes/dashboard-page/projects/projects-new.tsx'
	])('%s asks the table rather than listing roles', (path) => {
		expect(source(path)).not.toMatch(ROLE_LIST)
	})
})
