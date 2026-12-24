import { Building } from 'lucide-react'
import { useMemo } from 'react'
import { data, Outlet, useLoaderData, useLocation } from 'react-router'

import {
	DetailPanelSection,
	EmptyState,
	RowList,
	RowListItem
} from '../../components/layout-components'
import { DASHBOARD_ROUTES } from '../../constants/dashboard'
import { loadAuthenticatedSession } from '../../lib/domain/auth/auth-loader.server'
import { getOrgSubscription } from '../../lib/domain/billing/entitlement-service.server'
import { getOrganizationCountsForUser } from '../../lib/domain/organization/organization-repository.server'
import { describeOrganizationSize } from '../../lib/domain/organization/organization-summary'
import { getUserOrganizations } from '../../lib/domain/user/user-repository.server'
import { Route } from './+types/organizations'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { ShouldRevalidateFunction } from 'react-router'

export async function loader({ request }: Route.LoaderArgs) {
	const { user } = await loadAuthenticatedSession(request)

	const [memberships, counts] = await Promise.all([
		getUserOrganizations(user.id),
		getOrganizationCountsForUser(user.id)
	])
	const organizations = await Promise.all(
		memberships.map(async ({ organization, membership }) => {
			const { plan } = await getOrgSubscription(organization.id)
			const { members = 0, projects = 0 } = counts.get(organization.id) ?? {}
			return { organization, membership, size: { members, projects, plan } }
		})
	)

	return data({ organizations })
}

/**
 * Prevent revalidation on navigation - data comes from parent layout
 */
export const shouldRevalidate: ShouldRevalidateFunction = ({
	defaultShouldRevalidate: _defaultShouldRevalidate,
	formMethod
}) => {
	// Only revalidate on form submissions
	if (formMethod && formMethod !== 'GET') {
		return true
	}

	// Otherwise don't revalidate - data is cached
	return false
}

export { DashboardErrorBoundary as ErrorBoundary } from '../../components/errors'

/** The ones you run come first. */
const ROLE_ORDER: readonly MembershipRole[] = ['owner', 'admin', 'member']

const OrganizationsPage = () => {
	const location = useLocation()
	const { organizations } = useLoaderData<typeof loader>()
	const isOrganizationsRootRoute = /^\/dashboard\/organizations\/?$/.test(
		location.pathname
	)

	const sortedOrganizations = useMemo(
		() =>
			[...organizations].sort(
				(a, b) =>
					ROLE_ORDER.indexOf(a.membership.role) -
					ROLE_ORDER.indexOf(b.membership.role)
			),
		[organizations]
	)

	if (!isOrganizationsRootRoute) {
		return <Outlet />
	}

	return (
		<div className="space-y-8 py-6">
			{/*
			  Rows, and nothing counted above them. A card per organization said the
			  role three times and showed the raw id, for a list that holds one or two
			  entries for nearly everybody.
			*/}
			{organizations.length === 0 ? (
				<EmptyState
					icon={Building}
					title="Your organizations show up here"
					description="You are not a member of any organization yet. An invitation from an owner or admin adds you to theirs."
				/>
			) : (
				<DetailPanelSection surface="raised" className="py-2">
					<RowList>
						{sortedOrganizations.map(({ organization, membership, size }) => (
							<RowListItem
								key={organization.id}
								to={DASHBOARD_ROUTES.ORGANIZATION_DETAIL(organization.id)}
								state={{
									name: organization.name,
									description: 'Organization details'
								}}
								title={organization.name}
								detail={describeOrganizationSize(size)}
								aside={<span className="capitalize">{membership.role}</span>}
							/>
						))}
					</RowList>
				</DetailPanelSection>
			)}
		</div>
	)
}

export default OrganizationsPage
