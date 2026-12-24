import { Button } from '@shared/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { Ellipsis, Send, Trash2 } from 'lucide-react'
import { useFetcher } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'

import { useOncePerFetcherResponse } from '../../hooks/use-once-per-fetcher-response'
import { shortInvitationDeadline } from '../../lib/domain/invitation/invitation-copy'
import { RowListItem } from '../layout-components'
import {
	withdrawInvitationAction,
	type PendingOrganizationAction
} from './organization-confirmations'
import { ProjectNames } from './project-names'

import type { ListedInvitation } from '../../lib/domain/invitation/invitation-state'
import type { ReactNode } from 'react'

/** What became of an invitation, for the line under its address. */
export function describeInvitation({
	state,
	emailFailed,
	expiresAt
}: Pick<ListedInvitation, 'state' | 'emailFailed' | 'expiresAt'>): ReactNode {
	switch (state) {
		case 'declined':
			return 'Declined'
		case 'expired':
			return 'Invitation expired'
		case 'open':
			return emailFailed ? (
				<span className="text-destructive">The email could not be sent</span>
			) : (
				`Invited, expires ${shortInvitationDeadline(expiresAt)}`
			)
	}
}

/** Somebody who was invited and has not joined, among the people. */
export function InvitationRow({
	invitation,
	canSend,
	onConfirm
}: {
	invitation: ListedInvitation
	canSend: boolean
	onConfirm: (action: PendingOrganizationAction) => void
}) {
	const { id, email, role, state, projects } = invitation
	const csrf = useAuthenticityToken()
	const fetcher = useFetcher<{ message?: string; error?: string }>()
	useOncePerFetcherResponse(fetcher, ({ message, error }) => {
		if (error) toast.error(error)
		else toast.success(message)
	})

	return (
		<RowListItem
			title={email}
			detail={describeInvitation(invitation)}
			aside={
				role === 'external' ? (
					<ProjectNames projects={projects} />
				) : (
					<span className="capitalize">{role}</span>
				)
			}
			menu={
				state === 'declined' ? null : (
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								variant="ghost"
								size="icon"
								aria-label={`Actions for the invitation of ${email}`}
								className="tap-target relative -mr-2"
							>
								<Ellipsis className="size-4" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							{canSend ? (
								<>
									<DropdownMenuItem
										disabled={fetcher.state !== 'idle'}
										onClick={() =>
											void fetcher.submit(
												{ intent: 'resend-invitation', invitationId: id, csrf },
												{ method: 'post' }
											)
										}
									>
										<Send className="mr-2 size-4" />
										Send again
									</DropdownMenuItem>
									<DropdownMenuSeparator />
								</>
							) : null}
							<DropdownMenuItem
								onClick={() => onConfirm(withdrawInvitationAction(id, email))}
								className="text-destructive focus:bg-destructive/10 focus:text-destructive"
							>
								<Trash2 className="mr-2 size-4" />
								Withdraw invitation
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				)
			}
		/>
	)
}
