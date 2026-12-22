import { Alert, AlertDescription } from '@shared/components/ui/alert'
import { Badge } from '@shared/components/ui/badge'
import { Button } from '@shared/components/ui/button'
import { Input } from '@shared/components/ui/input'
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { AlertCircle } from 'lucide-react'
import { useState } from 'react'
import { data, Form as RemixForm, redirect, useSubmit } from 'react-router'
import {
	AuthenticityTokenInput,
	useAuthenticityToken
} from 'remix-utils/csrf/react'
import { z, ZodError } from 'zod'

import {
	DestructiveAction,
	DestructiveActionButton,
	DetailPanelSection
} from '../../components/layout-components'
import { ConfirmDestructiveDialog } from '../../components/shared/confirm-destructive-dialog'
import { LimitNotice } from '../../components/upgrade/limit-notice'
import { DASHBOARD_ROUTES } from '../../constants/dashboard'
import { isBillingStateReadOnly } from '../../constants/plan-config'
import { describeLimitReached } from '../../constants/product-copy'
import { loadAuthenticatedUser } from '../../lib/domain/auth/auth-loader.server'
import {
	getOrgSubscription,
	getQuotaLimit,
	getRecommendedUpgrade,
	hasEntitlement
} from '../../lib/domain/billing/entitlement-service.server'
import { QuotaExceededError } from '../../lib/domain/billing/quota-exceeded-error'
import {
	findSubscribedOrganizations,
	SubscriptionNotCanceledError
} from '../../lib/domain/billing/stripe-subscription-sync.server'
import {
	limitNoticeFor,
	resolveUpgradeAction
} from '../../lib/domain/billing/upgrade-action.server'
import { DASHBOARD_CONFIRMATION_TOKEN } from '../../lib/domain/dashboard/dashboard-confirmation'
import {
	canPerformDashboardOperation,
	DashboardPermissionError,
	type DashboardOperation,
	type MembershipRole
} from '../../lib/domain/dashboard/dashboard-operations'
import { assertDashboardPermission } from '../../lib/domain/dashboard/dashboard-permissions.server'
import { OrganizationNotDeletedError } from '../../lib/domain/organization/end-organization.server'
import { mayManageMember } from '../../lib/domain/organization/organization-member-rules'
import {
	changeOrganizationMembership,
	deleteOrganization,
	getOrganizationDetailForUser,
	getOrganizationMembers,
	getOrganizationProjectsTotal,
	inviteOrganizationMember,
	OrganizationChangeError,
	updateOrganizationName
} from '../../lib/domain/organization/organization-repository.server'
import { getUserByEmail } from '../../lib/domain/user/user-repository.server'
import { ensureValidCsrfFormData } from '../../lib/http/csrf.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'
import { Route } from './+types/organizations.$organizationId'

import type { LimitNoticeData } from '../../lib/domain/billing/upgrade-action'
import type { DashboardConfirmationPlan } from '../../lib/domain/dashboard/dashboard-confirmation'

const updateOrganizationSchema = z.object({
	name: z
		.string()
		.min(2, 'Organization name must be at least 2 characters')
		.max(120, 'Organization name must be less than 120 characters')
})

const inviteMemberSchema = z.object({
	email: z.string().email('Enter a valid email address'),
	role: z.enum(['member', 'admin'])
})

const updateRoleSchema = z.object({
	targetUserId: z.string().uuid('Invalid member id'),
	role: z.enum(['owner', 'admin', 'member'])
})

const targetMemberSchema = z.object({
	targetUserId: z.string().uuid('Invalid member id')
})

/**
 * What each form on this page asks for, checked before the action reads the
 * plan or looks up an email, so neither is answered to someone who may not ask.
 *
 * Giving up or taking away access goes through in a read-only billing state:
 * an unpaid bill must not keep someone in who has left.
 */
const ORGANIZATION_ACTIONS = {
	'update-name': { operation: 'organization:update', whenReadOnly: false },
	'invite-member': {
		operation: 'organization-member:invite',
		whenReadOnly: false
	},
	'update-role': {
		operation: 'organization-member:update',
		whenReadOnly: false
	},
	'make-owner': { operation: 'organization:hand-over', whenReadOnly: true },
	'remove-member': {
		operation: 'organization-member:remove',
		whenReadOnly: true
	},
	'leave-organization': { operation: null, whenReadOnly: true },
	'delete-organization': {
		operation: 'organization:delete',
		whenReadOnly: false
	}
} as const satisfies Record<
	string,
	{ operation: DashboardOperation | null; whenReadOnly: boolean }
>

type OrganizationIntent = keyof typeof ORGANIZATION_ACTIONS

function isOrganizationIntent(intent: string): intent is OrganizationIntent {
	return Object.hasOwn(ORGANIZATION_ACTIONS, intent)
}

/**
 * A destructive organization action waiting on confirmation: the copy to show,
 * and the form fields to post once the user agrees.
 */
interface PendingOrganizationAction {
	plan: DashboardConfirmationPlan
	fields: Record<string, string>
}

const LEAVE_ORGANIZATION_ACTION: PendingOrganizationAction = {
	plan: {
		tier: 'acknowledge',
		title: 'Leave this organization?',
		description: 'You lose access to everything inside it.',
		consequences: [
			'Its projects, scenes and API keys stop appearing in your dashboard',
			'Rejoining requires an invitation from an owner or admin'
		],
		confirmLabel: 'Leave organization',
		token: null
	},
	fields: { intent: 'leave-organization' }
}

function removeMemberAction(
	targetUserId: string,
	displayName: string
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Remove ${displayName}?`,
			description: 'They lose access to this organization immediately.',
			consequences: [
				'Their projects and scenes stay with the organization',
				'Coming back takes a new invitation'
			],
			confirmLabel: 'Remove member',
			token: null
		},
		fields: { intent: 'remove-member', targetUserId }
	}
}

function makeOwnerAction(
	targetUserId: string,
	displayName: string
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Make ${displayName} the owner?`,
			description: 'You hand over this organization and become a member.',
			consequences: [
				'You lose what only owners and admins can do, such as managing members, billing and API keys, and deleting scenes',
				'Only an owner can make you an owner again'
			],
			confirmLabel: 'Make owner',
			token: null
		},
		fields: { intent: 'make-owner', targetUserId }
	}
}

function deleteOrganizationAction(
	organizationName: string,
	hasPaidSubscription: boolean
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'typed',
			title: `Delete organization "${organizationName}"?`,
			description: 'This removes the organization and every membership in it.',
			consequences: [
				'Every member loses access immediately',
				'API keys scoped to this organization stop working',
				...(hasPaidSubscription
					? ['Its paid subscription is canceled immediately']
					: []),
				'This cannot be undone'
			],
			confirmLabel: 'Delete organization',
			token: DASHBOARD_CONFIRMATION_TOKEN
		},
		fields: { intent: 'delete-organization' }
	}
}

function membershipVariant(
	role: MembershipRole
): 'default' | 'secondary' | 'outline' {
	if (role === 'owner') {
		return 'default'
	}
	if (role === 'admin') {
		return 'secondary'
	}
	return 'outline'
}

export async function loader({ request, params }: Route.LoaderArgs) {
	const { organizationId } = params
	if (!organizationId) {
		throw new Response('Organization ID is required', { status: 400 })
	}

	const { user } = await loadAuthenticatedUser(request)

	let detail
	try {
		detail = await getOrganizationDetailForUser(organizationId, user.id)
	} catch {
		throw new Response('Organization not found', { status: 404 })
	}

	const [
		members,
		projectsTotal,
		subscription,
		orgMultiMember,
		orgRoles,
		seats,
		subscribed
	] = await Promise.all([
		getOrganizationMembers(organizationId, user.id),
		getOrganizationProjectsTotal(organizationId, user.id),
		getOrgSubscription(organizationId),
		hasEntitlement(organizationId, 'org_multi_member'),
		hasEntitlement(organizationId, 'org_roles'),
		getQuotaLimit(organizationId, 'org_seats'),
		findSubscribedOrganizations([organizationId])
	])

	/*
	  A plan without team members is a seat limit of one, so it is said the
	  way every other reached limit is: what this plan includes, what the next
	  gives, and the one press to get it.
	*/
	const upgradeTo = getRecommendedUpgrade(seats.effectivePlan)
	// For whoever would invite: the owner and admins the page lets manage it.
	const canManageOrg = canPerformDashboardOperation('organization:update', {
		role: detail.membership.role
	})
	const seatNotice: LimitNoticeData | null =
		orgMultiMember.granted || !canManageOrg
			? null
			: {
					...describeLimitReached({
						limitKey: 'org_seats',
						limit: seats.limit,
						plan: seats.effectivePlan,
						upgradeTo
					}),
					upgrade: await resolveUpgradeAction({
						organizationId,
						actorUserId: user.id,
						upgradeTo
					}),
					limitKey: 'org_seats',
					plan: seats.effectivePlan
				}

	return data({
		user,
		organization: detail.organization,
		membership: detail.membership,
		members,
		projectsTotal,
		billing: subscription,
		hasPaidSubscription: subscribed.length > 0,
		entitlements: {
			orgMultiMember: orgMultiMember.granted,
			orgRoles: orgRoles.granted
		},
		seatNotice,
		isReadOnlyBillingState: isBillingStateReadOnly(subscription.billingState)
	})
}

export async function action({ request, params }: Route.ActionArgs) {
	const { organizationId } = params
	if (!organizationId) {
		throw new Response('Organization ID is required', { status: 400 })
	}

	const { user } = await loadAuthenticatedUser(request)
	const formData = await request.formData()
	const csrfCheck = await ensureValidCsrfFormData(request, formData)
	if (csrfCheck) {
		return csrfCheck
	}

	const intent = String(formData.get('intent') ?? '')
	if (!isOrganizationIntent(intent)) {
		return data({ error: 'Unknown action', intent }, { status: 400 })
	}

	let detail
	try {
		detail = await getOrganizationDetailForUser(organizationId, user.id)
	} catch (error) {
		if (error instanceof OrganizationChangeError) {
			throw new Response('Organization not found', { status: 404 })
		}
		throw error
	}

	const { operation, whenReadOnly } = ORGANIZATION_ACTIONS[intent]

	try {
		if (operation) {
			assertDashboardPermission(operation, { role: detail.membership.role })
		}

		const subscription = await getOrgSubscription(organizationId)
		if (isBillingStateReadOnly(subscription.billingState) && !whenReadOnly) {
			return data(
				{
					error:
						'This organization is currently read-only due to its billing state.',
					intent
				},
				{ status: 403 }
			)
		}

		if (intent === 'update-name') {
			const validated = updateOrganizationSchema.parse({
				name: formData.get('name')
			})
			await updateOrganizationName(organizationId, user.id, validated.name)

			return data({
				success: true,
				intent,
				message: 'Organization name updated.'
			})
		}

		if (intent === 'invite-member') {
			const memberEntitlement = await hasEntitlement(
				organizationId,
				'org_multi_member'
			)
			if (!memberEntitlement.granted) {
				return data(
					{
						error:
							'Team members are not available for this organization on the current plan.',
						intent
					},
					{ status: 403 }
				)
			}

			const validated = inviteMemberSchema.parse({
				email: formData.get('email'),
				role: formData.get('role')
			})

			if (validated.role === 'admin') {
				const rolesEntitlement = await hasEntitlement(
					organizationId,
					'org_roles'
				)
				if (!rolesEntitlement.granted) {
					return data(
						{
							error:
								'Admin role assignment requires role-management access on your current plan.',
							intent
						},
						{ status: 403 }
					)
				}
			}

			const invitedUser = await getUserByEmail(validated.email)
			if (!invitedUser) {
				return data(
					{
						error:
							'This email does not belong to a registered user yet. Ask them to sign up first.',
						intent
					},
					{ status: 404 }
				)
			}

			await inviteOrganizationMember(
				organizationId,
				user.id,
				invitedUser.id,
				validated.role
			)

			return data({
				success: true,
				intent,
				message: `Invited ${invitedUser.email}.`
			})
		}

		if (intent === 'update-role') {
			const rolesEntitlement = await hasEntitlement(organizationId, 'org_roles')
			if (!rolesEntitlement.granted) {
				return data(
					{
						error:
							'Role management is not available for this organization on the current plan.',
						intent
					},
					{ status: 403 }
				)
			}

			const validated = updateRoleSchema.parse({
				targetUserId: formData.get('targetUserId'),
				role: formData.get('role')
			})

			await changeOrganizationMembership(organizationId, user.id, {
				type: 'set-role',
				userId: validated.targetUserId,
				role: validated.role
			})

			return data({ success: true, intent, message: 'Member role updated.' })
		}

		if (intent === 'make-owner') {
			const { targetUserId } = targetMemberSchema.parse({
				targetUserId: formData.get('targetUserId')
			})
			await changeOrganizationMembership(organizationId, user.id, {
				type: 'hand-over',
				userId: targetUserId
			})

			return data({
				success: true,
				intent,
				message: 'Ownership handed over. You are now a member.'
			})
		}

		if (intent === 'remove-member') {
			const { targetUserId } = targetMemberSchema.parse({
				targetUserId: formData.get('targetUserId')
			})
			await changeOrganizationMembership(organizationId, user.id, {
				type: 'remove',
				userId: targetUserId
			})

			return data({ success: true, intent, message: 'Member removed.' })
		}

		if (intent === 'leave-organization') {
			await changeOrganizationMembership(organizationId, user.id, {
				type: 'leave'
			})
			// This page is no longer theirs to see: staying would answer 404.
			return redirect(DASHBOARD_ROUTES.ORGANIZATIONS)
		}

		await deleteOrganization(organizationId, user.id)
		return redirect(DASHBOARD_ROUTES.ORGANIZATIONS)
	} catch (error) {
		if (error instanceof DashboardPermissionError) {
			return data({ error: error.message, intent }, { status: 403 })
		}

		if (error instanceof OrganizationChangeError) {
			return data({ error: error.message, intent }, { status: error.status })
		}

		if (error instanceof SubscriptionNotCanceledError) {
			return data({ error: error.message, intent }, { status: 502 })
		}

		if (error instanceof OrganizationNotDeletedError) {
			return data({ error: error.message, intent }, { status: 500 })
		}

		/*
		  A seat refusal is not a server error. `inviteOrganizationMember` began
		  throwing `QuotaExceededError` when `org_seats` moved off the inert
		  `checkQuota` and onto a real row count; before that the throw was
		  unreachable, so this catch had never needed a branch for it. A business
		  organization inviting an eleventh member got a 500 carrying the sentence
		  "Seat limit reached for your plan (10)".

		  403 matches how the `org_multi_member` and `org_roles` refusals in this
		  same action already answer. The notice is drawn where the alert would
		  be, with the action to raise the limit.
		*/
		if (error instanceof QuotaExceededError) {
			return data(
				{
					error: error.message,
					intent,
					notice: await limitNoticeFor(error, user.id)
				},
				{ status: 403 }
			)
		}

		if (error instanceof ZodError) {
			const fieldErrors: Record<string, string> = {}
			error.issues.forEach((err) => {
				if (err.path.length > 0) {
					fieldErrors[err.path[0] as string] = err.message
				}
			})

			return data(
				{ error: 'Validation failed', fieldErrors, intent },
				{ status: 400 }
			)
		}

		// The database failed, and its own message is SQL.
		if (intent === 'delete-organization') {
			reportServerError(error, { request })
			return data(
				{
					error:
						'We could not delete this organization. Try again, or contact us if it keeps happening.',
					intent
				},
				{ status: 500 }
			)
		}

		return data(
			{
				error:
					error instanceof Error
						? error.message
						: 'Failed to update organization',
				intent
			},
			{ status: 500 }
		)
	}
}

export { DashboardErrorBoundary as ErrorBoundary } from '../../components/errors'

export default function OrganizationDetailPage({
	loaderData,
	actionData
}: Route.ComponentProps) {
	const {
		organization,
		membership,
		members,
		/*
		  `projectsTotal` stays in the loader and is not read here: the header
		  description is built from it in `use-dashboard-content.ts`, which reads
		  this route's loader data directly. Destructuring it again is what put
		  the same number on the page twice.
		*/
		/*
		  `billing` stays in the loader and is not read here: the plan is part of
		  the header description, built in `use-dashboard-content.ts` from this
		  route's loader data. A read-only billing state has its own alert above.
		*/
		entitlements,
		seatNotice,
		hasPaidSubscription,
		isReadOnlyBillingState,
		user
	} = loaderData

	const canManageOrg = canPerformDashboardOperation('organization:update', {
		role: membership.role
	})
	const canDeleteOrg = canPerformDashboardOperation('organization:delete', {
		role: membership.role
	})
	const canInviteMembers =
		canManageOrg && entitlements.orgMultiMember && !isReadOnlyBillingState
	const canManageRoles =
		canManageOrg && entitlements.orgRoles && !isReadOnlyBillingState
	// Neither depends on the plan or the billing state, and the server agrees.
	const canHandOver = canPerformDashboardOperation('organization:hand-over', {
		role: membership.role
	})
	const canRemoveMembers = canPerformDashboardOperation(
		'organization-member:remove',
		{ role: membership.role }
	)

	const ownersTotal = members.filter(
		(member) => member.membership.role === 'owner'
	).length

	const [nameDraft, setNameDraft] = useState(organization.name)
	const isNameDirty = nameDraft.trim() !== organization.name

	/*
	  Everything that takes access away is confirmed first. Deletion sits at the
	  typed tier because it is the only one nobody can undo.
	*/
	const submit = useSubmit()
	const csrfToken = useAuthenticityToken()
	const [pendingAction, setPendingAction] =
		useState<PendingOrganizationAction | null>(null)

	const confirmPendingAction = () => {
		if (!pendingAction) {
			return
		}

		submit({ ...pendingAction.fields, csrf: csrfToken }, { method: 'post' })
		setPendingAction(null)
	}
	/*
	  Cast like `fieldErrors` below: React Router's union folds the refusal
	  carrying a notice into the plain `{ error }` shape, which drops the field.
	*/
	const actionNotice =
		actionData && 'notice' in actionData
			? (actionData.notice as LimitNoticeData)
			: null
	const actionError =
		actionData && 'error' in actionData && !actionNotice
			? actionData.error
			: undefined
	const actionSuccess =
		actionData && 'success' in actionData ? actionData.success : false
	const actionMessage =
		actionData && 'message' in actionData ? actionData.message : undefined
	const actionIntent =
		actionData && 'intent' in actionData ? actionData.intent : undefined
	const fieldErrors =
		actionData && 'fieldErrors' in actionData
			? (actionData.fieldErrors as Record<string, string> | undefined)
			: undefined

	return (
		/*
		  Three steps on this page and no others: 8px inside a block (a label and
		  its control), 16px between blocks inside a card, 32px between the cards.
		  It had eight distinct values - 2, 4, 6, 8, 12, 16 and 24 - and two
		  different section rhythms, which is the "nine near-identical gaps that
		  each mean nothing" `tokens.md` describes. A gap that feels wrong steps up
		  or down; it does not get a new value between two that exist.
		*/
		<div className="space-y-8 py-6">
			{actionError && (
				<Alert variant="destructive">
					<AlertCircle className="h-4 w-4" />
					<AlertDescription>{actionError}</AlertDescription>
				</Alert>
			)}

			{actionNotice && (
				<LimitNotice
					{...actionNotice}
					announce
					actionAttempted="member_invite"
				/>
			)}

			{actionSuccess && actionMessage && (
				<Alert>
					<AlertDescription>{actionMessage}</AlertDescription>
				</Alert>
			)}

			{isReadOnlyBillingState && (
				<Alert variant="destructive">
					<AlertCircle className="h-4 w-4" />
					<AlertDescription>
						This organization is in a read-only billing state. Until that is
						settled, only removing people, leaving and handing over ownership
						still work.
					</AlertDescription>
				</Alert>
			)}

			{/*
			  No stat band, and no plan line either. This page opened with four
			  read-only cards - role, plan, members, projects - above the three
			  things anyone comes here to do: rename the organization, manage who
			  is in it, leave or delete it.

			  Each was already stated, or now is. `Current role` is the viewer's
			  own row in the members table below, with the same badge. Members,
			  projects and the plan are the header's description line, which
			  `use-dashboard-content.ts` owns for this page the way it does for a
			  project and a folder. A lone paragraph restating the plan under the
			  title was the same mistake one size smaller.
			*/}

			{/*
			  No icon beside the title, and no subtitle. `Manage core metadata for
			  this organization` said what `Organization details` above it and
			  `Organization name` below it already said, and a building glyph next to
			  the word "Organization" is decoration - `anti-ai-look.md` names every
			  section built from the same icon-title-description header as the tell.

			  The field and its control share a row from `sm` up. Stacked, one text
			  input took 570px of a phone screen.
			*/}
			<DetailPanelSection
				surface="raised"
				headingLevel="h2"
				title="Organization details"
				contentClassName="space-y-4"
			>
				{/*
					  Remounts on a successful rename, which resets the draft below to
					  the name that came back from the server.
					*/}
				<RemixForm
					key={organization.name}
					method="post"
					className="flex flex-col gap-4 sm:flex-row sm:items-end"
				>
					<AuthenticityTokenInput />
					<input type="hidden" name="intent" value="update-name" />
					<div className="min-w-0 flex-1 space-y-2">
						<label htmlFor="organization-name" className="text-sm font-medium">
							Organization name
						</label>
						<Input
							id="organization-name"
							name="name"
							value={nameDraft}
							onChange={(event) => setNameDraft(event.target.value)}
							disabled={!canManageOrg || isReadOnlyBillingState}
						/>
					</div>
					{/*
						  Only once the name differs. This was a filled button sitting
						  there permanently - the single loudest element on a page whose
						  least-used action it is, and enabled for a no-op every time
						  nobody had typed anything.
						*/}
					{isNameDirty && canManageOrg && !isReadOnlyBillingState ? (
						<Button type="submit">Save</Button>
					) : null}
				</RemixForm>
				{actionIntent === 'update-name' && fieldErrors?.name && (
					<p className="text-destructive text-sm">{fieldErrors.name}</p>
				)}

				<p className="text-muted-foreground text-xs">
					Created {new Date(organization.createdAt).toLocaleDateString()}
				</p>
			</DetailPanelSection>

			<DetailPanelSection
				surface="raised"
				headingLevel="h2"
				title="Members"
				description="Invite collaborators and manage access by role."
				contentClassName="space-y-4"
			>
				{canInviteMembers && (
					<RemixForm method="post" className="grid gap-4 md:grid-cols-4">
						<AuthenticityTokenInput />
						<input type="hidden" name="intent" value="invite-member" />
						<Input
							className="md:col-span-2"
							name="email"
							type="email"
							placeholder="member@example.com"
						/>
						<Select name="role" defaultValue="member">
							<SelectTrigger>
								<SelectValue placeholder="Role" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="member">Member</SelectItem>
								{entitlements.orgRoles && (
									<SelectItem value="admin">Admin</SelectItem>
								)}
							</SelectContent>
						</Select>
						<Button type="submit">Invite member</Button>
					</RemixForm>
				)}

				{seatNotice && (
					<LimitNotice {...seatNotice} actionAttempted="member_invite" />
				)}

				{!entitlements.orgMultiMember && !seatNotice && (
					<Alert>
						<AlertDescription>
							Multi-member collaboration is not available on this plan.
						</AlertDescription>
					</Alert>
				)}

				{/*
					  Rows, not a `Table`. Four columns of member data could not fit
					  375px, so the table scrolled sideways inside the card - a second
					  scroller on a page that already has one, with the email column
					  cut off mid-address. A table earns its chrome when there are
					  columns to compare down; this list is a handful of people, and
					  production organizations hold exactly one.

					  The crown is gone with it. It marked the owner beside a badge
					  that says "owner" on the same row, and it did so in
					  `text-amber-500` - a raw palette step with no token behind it,
					  the only colour on the page outside the system.
					*/}
				<ul className="divide-border divide-y overflow-hidden rounded-xl border">
					{members.map((member) => {
						const isCurrentUser = member.user.id === user.id
						const displayName =
							member.user.name || member.user.email || 'this member'
						const canMakeOwner =
							canHandOver && member.membership.role !== 'owner'
						const mayManage = mayManageMember(
							membership.role,
							member.membership.role
						)
						const isOnlyOwner =
							member.membership.role === 'owner' && ownersTotal === 1
						const canChangeRole = canManageRoles && mayManage && !isOnlyOwner
						const canRemove = canRemoveMembers && !isCurrentUser && mayManage

						return (
							<li
								key={member.membership.id}
								className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
							>
								{/* A floor on the name, so the controls wrap before it vanishes. */}
								<div className="min-w-40 flex-1">
									<p className="truncate font-medium">
										{member.user.name}
										{isCurrentUser ? (
											<span className="text-muted-foreground font-normal">
												{' '}
												(you)
											</span>
										) : null}
									</p>
									<p className="text-muted-foreground truncate text-xs">
										{member.user.email}
									</p>
								</div>

								<Badge variant={membershipVariant(member.membership.role)}>
									{member.membership.role}
								</Badge>

								{canChangeRole || canMakeOwner || canRemove ? (
									<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
										{canChangeRole && (
											<RemixForm method="post" className="flex gap-2">
												<AuthenticityTokenInput />
												<input
													type="hidden"
													name="intent"
													value="update-role"
												/>
												<input
													type="hidden"
													name="targetUserId"
													value={member.user.id}
												/>
												<Select
													name="role"
													defaultValue={member.membership.role}
												>
													<SelectTrigger className="h-8 w-28">
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="member">Member</SelectItem>
														<SelectItem value="admin">Admin</SelectItem>
														{membership.role === 'owner' && (
															<SelectItem value="owner">Owner</SelectItem>
														)}
													</SelectContent>
												</Select>
												<Button size="sm" type="submit" variant="outline">
													Save
												</Button>
											</RemixForm>
										)}

										{canMakeOwner && (
											<Button
												size="sm"
												variant="ghost"
												type="button"
												onClick={() =>
													setPendingAction(
														makeOwnerAction(member.user.id, displayName)
													)
												}
											>
												Make owner
											</Button>
										)}

										{canRemove && (
											<Button
												size="sm"
												variant="destructive"
												type="button"
												onClick={() =>
													setPendingAction(
														removeMemberAction(member.user.id, displayName)
													)
												}
											>
												Remove
											</Button>
										)}
									</div>
								) : null}
							</li>
						)
					})}
				</ul>
			</DetailPanelSection>

			{/*
			  Leaving is not destroying. It sat beside deletion in one destructive
			  card, both full-width, so the reversible action - re-invite and you are
			  back - wore the same warning as the one that ends the organization. The
			  confirmation tiers already told them apart: acknowledge against typed.
			*/}
			<DetailPanelSection surface="raised" contentClassName="space-y-8">
				{/*
					  Both exits read the same way - a sentence, then its control -
					  which is the shape `DestructiveAction` exists to hold and the one
					  `settings.tsx` uses. Leaving was a bare button above all of this,
					  so the card opened with a control that explained nothing and then
					  offered an explanation before its own control.

					  They stay told apart by the control, not by the frame: leaving is
					  an outline button because you can be invited back, deleting is the
					  quiet ghost every destroying surface in the app shares.
					*/}
				<DestructiveAction description="Leaving gives up your own access. Coming back takes a new invitation from an owner or admin.">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setPendingAction(LEAVE_ORGANIZATION_ACTION)}
					>
						Leave organization
					</Button>
				</DestructiveAction>

				{/*
					  "and everything scoped to it" contradicted the note directly
					  below it: deletion needs the organization to be empty of
					  projects, so there is no scene or folder left to remove. What it
					  does end is the organization and every membership in it, which
					  is what the confirmation dialog has always said.
					*/}
				<DestructiveAction
					description="Deleting the organization ends it for every member."
					note="Only possible once no projects remain."
				>
					<DestructiveActionButton
						disabled={!canDeleteOrg || isReadOnlyBillingState}
						onClick={() =>
							setPendingAction(
								deleteOrganizationAction(organization.name, hasPaidSubscription)
							)
						}
					>
						Delete organization
					</DestructiveActionButton>
				</DestructiveAction>
			</DetailPanelSection>

			{pendingAction ? (
				<ConfirmDestructiveDialog
					open
					onOpenChange={(open) => {
						if (!open) {
							setPendingAction(null)
						}
					}}
					plan={pendingAction.plan}
					onConfirm={confirmPendingAction}
				/>
			) : null}
		</div>
	)
}
