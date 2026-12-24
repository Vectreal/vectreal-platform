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

import { canPerformDashboardOperation } from '../../lib/domain/dashboard/dashboard-operations'
import {
	mayBecome,
	mayManageMember
} from '../../lib/domain/organization/organization-member-rules'
import { DetailPanelSection, RowList, RowListItem } from '../layout-components'
import { InviteDrawer, RoleDrawer } from './member-drawers'
import {
	makeOwnerAction,
	removeMemberAction,
	type PendingOrganizationAction
} from './organization-confirmations'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'

export interface OrganizationPerson {
	membership: { id: string; role: MembershipRole }
	user: { id: string; name: string | null; email: string | null }
}

interface PeopleSectionProps {
	members: readonly OrganizationPerson[]
	viewer: { id: string; role: MembershipRole }
	organizationName: string
	canInvite: boolean
	canManageRoles: boolean
	/** Whether the plan has roles beside member, for an invitation. */
	canAssignRoles: boolean
	/** Asks before taking access away. */
	onConfirm: (action: PendingOrganizationAction) => void
	/** Notices under the list. */
	children?: ReactNode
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
	const canRemoveMembers = canPerformDashboardOperation(
		'organization-member:remove',
		{ role: viewer.role }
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
				{members.map((member) => {
					const { role } = member.membership
					const isViewer = member.user.id === viewer.id
					const displayName =
						member.user.name || member.user.email || 'This person'
					const mayManage = mayManageMember(viewer.role, role)
					const isOnlyOwner = role === 'owner' && ownersTotal === 1
					const canChangeRole =
						canManageRoles &&
						mayManage &&
						!isOnlyOwner &&
						mayBecome(role, 'admin')
					const canMakeOwner =
						canHandOver && role !== 'owner' && mayBecome(role, 'owner')
					const canRemove = canRemoveMembers && !isViewer && mayManage

					return (
						<RowListItem
							key={member.membership.id}
							title={
								<>
									{displayName}
									{isViewer ? (
										<span className="text-muted-foreground font-normal">
											{' '}
											(you)
										</span>
									) : null}
								</>
							}
							detail={member.user.email}
							aside={<span className="capitalize">{role}</span>}
							menu={
								canChangeRole || canMakeOwner || canRemove ? (
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												ref={(button) => {
													if (button)
														menuRefs.current.set(member.user.id, button)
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
															makeOwnerAction(member.user.id, displayName)
														)
													}
												>
													<UserRound className="mr-2 size-4" />
													Make owner
												</DropdownMenuItem>
											) : null}
											{canRemove ? (
												<>
													{canChangeRole || canMakeOwner ? (
														<DropdownMenuSeparator />
													) : null}
													<DropdownMenuItem
														onClick={() =>
															onConfirm(
																removeMemberAction(member.user.id, displayName)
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
				})}
			</RowList>

			{children}

			<InviteDrawer
				open={isInviting}
				onOpenChange={setIsInviting}
				returnFocus={() => inviteRef.current?.focus()}
				organizationName={organizationName}
				canAssignRoles={canAssignRoles}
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
