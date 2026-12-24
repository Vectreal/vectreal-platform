import { Alert, AlertDescription } from '@shared/components/ui/alert'
import { Button } from '@shared/components/ui/button'
import { Input } from '@shared/components/ui/input'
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
import {
	deleteOrganizationAction,
	LEAVE_ORGANIZATION_ACTION,
	type PendingOrganizationAction
} from '../../components/organization/organization-confirmations'
import { PeopleSection } from '../../components/organization/people-section'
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
import {
	canPerformDashboardOperation,
	DashboardPermissionError,
	type DashboardOperation
} from '../../lib/domain/dashboard/dashboard-operations'
import { assertDashboardPermission } from '../../lib/domain/dashboard/dashboard-permissions.server'
import { OrganizationNotDeletedError } from '../../lib/domain/organization/end-organization.server'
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
		projectsTotal,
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
	const isAlone = members.length === 1
	const isOnlyOwner =
		membership.role === 'owner' &&
		members.filter((member) => member.membership.role === 'owner').length === 1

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

			<PeopleSection
				members={members}
				viewer={{ id: user.id, role: membership.role }}
				organizationName={organization.name}
				canInvite={canInviteMembers}
				canManageRoles={canManageRoles}
				canAssignRoles={entitlements.orgRoles}
				onConfirm={setPendingAction}
			>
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
			</PeopleSection>

			{/*
			  The organization itself, then the ways out of it. Someone who can only
			  leave gets no title over a single sentence.
			*/}
			{canManageOrg || canDeleteOrg || !isAlone ? (
				<DetailPanelSection
					surface="raised"
					headingLevel="h2"
					title={canManageOrg ? 'Organization' : undefined}
					contentClassName="space-y-8"
				>
					{canManageOrg ? (
						<div className="space-y-2">
							{/*
							  Remounts on a successful rename, which resets the draft to the
							  name that came back from the server.
							*/}
							<RemixForm
								key={organization.name}
								method="post"
								className="flex max-w-md flex-col gap-4 sm:flex-row sm:items-end"
							>
								<AuthenticityTokenInput />
								<input type="hidden" name="intent" value="update-name" />
								<div className="min-w-0 flex-1 space-y-2">
									<label
										htmlFor="organization-name"
										className="text-sm font-medium"
									>
										Name
									</label>
									<Input
										id="organization-name"
										name="name"
										value={nameDraft}
										onChange={(event) => setNameDraft(event.target.value)}
										disabled={isReadOnlyBillingState}
									/>
								</div>
								{/* Only once the name differs, so it is no button for a no-op. */}
								{isNameDirty && !isReadOnlyBillingState ? (
									<Button type="submit">Save</Button>
								) : null}
							</RemixForm>
							{actionIntent === 'update-name' && fieldErrors?.name && (
								<p className="text-destructive text-sm">{fieldErrors.name}</p>
							)}
						</div>
					) : null}

					{/*
					  Leaving is an outline button because you can be invited back,
					  deleting the quiet ghost every destroying surface shares. Alone,
					  there is nobody to leave the organization to.
					*/}
					{isAlone ? null : (
						<DestructiveAction
							description={
								isOnlyOwner
									? 'You are the only owner. Make someone else an owner before you leave.'
									: 'Leaving gives up your own access. Coming back takes a new invitation from an owner or admin.'
							}
						>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={isOnlyOwner}
								onClick={() => setPendingAction(LEAVE_ORGANIZATION_ACTION)}
							>
								Leave organization
							</Button>
						</DestructiveAction>
					)}

					{canDeleteOrg ? (
						<DestructiveAction
							description="Deleting the organization ends it for everyone in it."
							note="Only possible once no projects remain."
						>
							<DestructiveActionButton
								disabled={projectsTotal > 0 || isReadOnlyBillingState}
								onClick={() =>
									setPendingAction(
										deleteOrganizationAction(
											organization.name,
											hasPaidSubscription
										)
									)
								}
							>
								Delete organization
							</DestructiveActionButton>
						</DestructiveAction>
					) : null}
				</DetailPanelSection>
			) : null}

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
