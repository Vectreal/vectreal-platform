import { Button } from '@shared/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { Ellipsis, Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useFetcher } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'

import { useOncePerFetcherResponse } from '../../hooks/use-once-per-fetcher-response'
import { canPerformDashboardOperation } from '../../lib/domain/dashboard/dashboard-operations'
import { nameProjects } from '../../lib/domain/invitation/invitation-copy'
import {
	mayBecome,
	mayManageMember
} from '../../lib/domain/organization/organization-member-rules'
import { DetailPanelSection, RowList, RowListItem } from '../layout-components'
import { InvitationRow } from './invitation-row'
import { InviteDrawer, RoleDrawer } from './member-drawers'
import {
	makeOwnerAction,
	removeMemberAction,
	type PendingOrganizationAction
} from './organization-confirmations'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { ListedInvitation } from '../../lib/domain/invitation/invitation-state'
import type { NamedProject } from '../../lib/domain/organization/organization-projects.server'

export interface OrganizationPerson {
	membership: { id: string; role: MembershipRole }
	user: { id: string; name: string | null; email: string | null }
	/** For an external person: their projects, as far as the viewer opens them. */
	projects?: readonly NamedProject[]
	/** What they would no longer open as a member. */
	openedByRole?: readonly NamedProject[]
}

interface PeopleSectionProps {
	members: readonly OrganizationPerson[]
	viewer: { id: string; role: MembershipRole }
	organizationName: string
	canInvite: boolean
	canManageRoles: boolean
	/** Whether the plan has roles beside member, for an invitation. */
	canAssignRoles: boolean
	/** Who was invited and has not joined. Empty for whoever may not invite. */
	invitations?: readonly ListedInvitation[]
	/** Whether inviting sends an email, rather than adding the person at once. */
	sendsInvitations?: boolean
	/** Asks before taking access away. */
	onConfirm: (action: PendingOrganizationAction) => void
	/** Notices under the list. */
	children?: ReactNode
}

/** On a phone under the name, otherwise at the end of the row. */
function ProjectNames({
	projects = []
}: {
	projects?: readonly NamedProject[]
}) {
	if (projects.length === 0) return null
	return (
		<span className="block wrap-anywhere sm:max-w-72 sm:text-right">
			{nameProjects(projects.map(({ name }) => name))}
		</span>
	)
}

/**
 * Who is in the organization. The role is plain text, and everything that can
 * be done to a person sits in one menu, present only when it holds something.
 *
 * Rows rather than a table: this is a handful of people read one by one, and
 * their addresses need the width of a phone.
 */
export function PeopleSection({
	members,
	viewer,
	organizationName,
	canInvite,
	canManageRoles,
	canAssignRoles,
	invitations = [],
	sendsInvitations = false,
	onConfirm,
	children
}: PeopleSectionProps) {
	const [isInviting, setIsInviting] = useState(false)
	const inviteRef = useRef<HTMLButtonElement>(null)
	// Kept after closing, so the drawer has its person while it slides away.
	const [roleOf, setRoleOf] = useState<OrganizationPerson | null>(null)
	const [isChangingRole, setIsChangingRole] = useState(false)
	const menuRefs = useRef(new Map<string, HTMLButtonElement>())

	const ownersTotal = members.filter(
		({ membership }) => membership.role === 'owner'
	).length
	// Neither depends on the plan or the billing state, and the server agrees.
	const canHandOver = canPerformDashboardOperation('organization:hand-over', {
		role: viewer.role
	})
	const openInvitationsOf = (userId: string) =>
		invitations.filter(
			({ invitedBy, state }) => invitedBy === userId && state === 'open'
		).length
	const canRemoveMembers = canPerformDashboardOperation(
		'organization-member:remove',
		{ role: viewer.role }
	)

	const csrf = useAuthenticityToken()
	const joining = useFetcher<{ message?: string; error?: string }>()
	const joiningId = useRef<string | null>(null)
	useOncePerFetcherResponse(joining, ({ message, error }) => {
		if (error) toast.error(error)
		else toast.success(message)
		// Their row has moved to the others by now, with a menu of its own.
		if (joiningId.current) menuRefs.current.get(joiningId.current)?.focus()
	})
	const makeMember = (targetUserId: string) => {
		joiningId.current = targetUserId
		void joining.submit(
			{ intent: 'update-role', targetUserId, role: 'member', csrf },
			{ method: 'post' }
		)
	}

	const showPerson = (member: OrganizationPerson) => {
		const { role } = member.membership
		const isViewer = member.user.id === viewer.id
		const displayName = member.user.name || member.user.email || 'This person'
		const mayManage = mayManageMember(viewer.role, role)
		const isOnlyOwner = role === 'owner' && ownersTotal === 1
		const canChangeRole =
			canManageRoles && mayManage && !isOnlyOwner && mayBecome(role, 'admin')
		const canMakeOwner =
			canHandOver && role !== 'owner' && mayBecome(role, 'owner')
		const canMakeMember = canManageRoles && mayManage && role === 'external'
		const canRemove = canRemoveMembers && !isViewer && mayManage

		return (
			<RowListItem
				key={member.membership.id}
				title={
					<>
						{displayName}
						{isViewer ? (
							<span className="text-muted-foreground font-normal"> (you)</span>
						) : null}
					</>
				}
				detail={member.user.email}
				aside={
					role === 'external' ? (
						<ProjectNames projects={member.projects} />
					) : (
						<span className="capitalize">{role}</span>
					)
				}
				menu={
					canChangeRole || canMakeOwner || canMakeMember || canRemove ? (
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									ref={(button) => {
										if (button) menuRefs.current.set(member.user.id, button)
										else menuRefs.current.delete(member.user.id)
									}}
									variant="ghost"
									size="icon"
									aria-label={`Actions for ${displayName}`}
									className="tap-target relative -mr-2"
								>
									<Ellipsis className="size-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								{canChangeRole ? (
									<DropdownMenuItem
										onClick={() => {
											setRoleOf(member)
											setIsChangingRole(true)
										}}
									>
										<Pencil className="mr-2 size-4" />
										Change role
									</DropdownMenuItem>
								) : null}
								{canMakeOwner ? (
									<DropdownMenuItem
										onClick={() =>
											onConfirm(
												makeOwnerAction(
													member.user.id,
													displayName,
													openInvitationsOf(viewer.id),
													members.find(({ user }) => user.id === viewer.id)
														?.openedByRole ?? []
												)
											)
										}
									>
										<UserRound className="mr-2 size-4" />
										Make owner
									</DropdownMenuItem>
								) : null}
								{canMakeMember ? (
									<DropdownMenuItem
										disabled={joining.state !== 'idle'}
										onClick={() => makeMember(member.user.id)}
									>
										<UserRound className="mr-2 size-4" />
										Make member
									</DropdownMenuItem>
								) : null}
								{canRemove ? (
									<>
										{canChangeRole || canMakeOwner || canMakeMember ? (
											<DropdownMenuSeparator />
										) : null}
										<DropdownMenuItem
											onClick={() =>
												onConfirm(
													removeMemberAction(
														member.user.id,
														displayName,
														openInvitationsOf(member.user.id)
													)
												)
											}
											className="text-destructive focus:bg-destructive/10 focus:text-destructive"
										>
											<Trash2 className="mr-2 size-4" />
											Remove
										</DropdownMenuItem>
									</>
								) : null}
							</DropdownMenuContent>
						</DropdownMenu>
					) : null
				}
			/>
		)
	}
	const externalPeople = members.filter(
		({ membership }) => membership.role === 'external'
	)

	return (
		<DetailPanelSection
			surface="raised"
			headingLevel="h2"
			title="People"
			action={
				canInvite ? (
					<Button
						ref={inviteRef}
						type="button"
						variant="outline"
						size="sm"
						className="tap-target relative"
						onClick={() => setIsInviting(true)}
					>
						<Plus aria-hidden />
						Invite
					</Button>
				) : null
			}
		>
			<RowList>
				{members
					.filter(({ membership }) => membership.role !== 'external')
					.map(showPerson)}
				{invitations.map((invitation) => (
					<InvitationRow
						key={invitation.id}
						invitation={invitation}
						canSend={canInvite && sendsInvitations}
						onConfirm={onConfirm}
					/>
				))}
			</RowList>

			{externalPeople.length > 0 ? (
				<div className="border-border mt-4 border-t pt-4">
					<h3 className="text-foreground text-sm font-medium">External</h3>
					<p className="text-muted-foreground mb-2 text-xs">
						Only in the projects they were added to
					</p>
					<RowList>{externalPeople.map(showPerson)}</RowList>
				</div>
			) : null}

			{children}

			<InviteDrawer
				open={isInviting}
				onOpenChange={setIsInviting}
				returnFocus={() => inviteRef.current?.focus()}
				organizationName={organizationName}
				canAssignRoles={canAssignRoles}
				sendsInvitation={sendsInvitations}
			/>
			{roleOf ? (
				<RoleDrawer
					open={isChangingRole}
					onOpenChange={setIsChangingRole}
					// Their menu may be gone with the role they had.
					returnFocus={() =>
						(menuRefs.current.get(roleOf.user.id) ?? inviteRef.current)?.focus()
					}
					person={roleOf}
					canMakeOwner={viewer.role === 'owner'}
				/>
			) : null}
		</DetailPanelSection>
	)
}
