import { Button } from '@shared/components/ui/button'
import { Folder } from 'lucide-react'
import { Form, Link, useNavigation } from 'react-router'
import { AuthenticityTokenInput } from 'remix-utils/csrf/react'

import {
	describeMembership,
	invitationHeading,
	type InvitationView
} from '../../lib/domain/invitation/invitation-copy'

import type { ReactNode } from 'react'

const Card = ({
	title,
	text,
	children
}: {
	title: string
	text: string
	children: ReactNode
}) => (
	<section className="ds-raised flex flex-col gap-6 rounded-2xl p-6">
		<div className="flex flex-col gap-4">
			<h1 className="text-h3 font-medium wrap-anywhere">{title}</h1>
			<p className="text-body-sm text-muted-foreground wrap-anywhere">{text}</p>
		</div>
		{children}
	</section>
)

/** In the order of every dialog's footer: the main button first on a phone. */
const Answers = ({ children }: { children: ReactNode }) => (
	<div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
		{children}
	</div>
)

const Offer = ({
	offer,
	email,
	canJoin
}: Extract<InvitationView, { kind: 'offer' }>) => {
	const isAnswering = useNavigation().state !== 'idle'
	const isExternal = offer.role === 'external'

	return (
		<Card
			title={
				isExternal ? invitationHeading(offer) : `Join ${offer.organization}`
			}
			text={
				offer.role === 'external'
					? `You will work in ${offer.projects.length === 1 ? 'this project' : 'these projects'} of ${offer.organization}, and see nothing else there:`
					: `${offer.inviter} invited you as ${offer.role === 'admin' ? 'an admin' : 'a member'}. ${describeMembership(offer)}`
			}
		>
			{offer.role === 'external' ? (
				<ul className="flex flex-col gap-3">
					{offer.projects.map((project, index) => (
						// Two projects can share a name, and the list never reorders.
						<li
							key={index}
							className="text-foreground flex items-start gap-3 text-sm font-medium"
						>
							<Folder
								aria-hidden
								className="text-muted-foreground mt-0.5 size-4 shrink-0"
							/>
							<span className="min-w-0 wrap-anywhere">{project}</span>
						</li>
					))}
				</ul>
			) : null}

			<p className="text-muted-foreground text-xs wrap-anywhere">
				Signed in as {email}
			</p>

			{canJoin ? null : (
				<p role="status" className="text-body-sm text-foreground wrap-anywhere">
					{offer.organization} can&apos;t add people right now. Your invitation
					stays open, so try again later.
				</p>
			)}

			<Form method="post">
				<AuthenticityTokenInput />
				<Answers>
					<Button
						type="submit"
						name="intent"
						value="decline"
						variant="ghost"
						disabled={isAnswering}
					>
						Decline
					</Button>
					{canJoin ? (
						<Button
							type="submit"
							name="intent"
							value="join"
							disabled={isAnswering}
							className="min-w-0"
						>
							<span className="truncate">
								{isExternal ? 'Join' : `Join ${offer.organization}`}
							</span>
						</Button>
					) : null}
				</Answers>
			</Form>
		</Card>
	)
}

/** The one card of the invitation page. */
export const InvitationCard = ({
	view,
	path
}: {
	view: InvitationView
	/** This invitation's own path, to come back to after signing in or out. */
	path: string
}) => {
	const next = `?next=${encodeURIComponent(path)}`

	switch (view.kind) {
		case 'signed-out':
			return (
				<Card
					title="You have been invited to work on Vectreal"
					text="Sign in or create an account with the email address the invitation was sent to."
				>
					<Answers>
						<Button asChild variant="outline">
							<Link to={`/sign-in${next}`}>Sign in</Link>
						</Button>
						<Button asChild>
							<Link to={`/sign-up${next}`}>Create account</Link>
						</Button>
					</Answers>
				</Card>
			)

		case 'offer':
			return <Offer {...view} />

		case 'other-address':
			return (
				<Card
					title="This invitation is for another email address"
					text={`You are signed in as ${view.email}. Sign in with the address the email was sent to, or ask the person who invited you to use this one.`}
				>
					<Form method="post" action={`/auth/logout${next}`}>
						<Answers>
							<Button asChild variant="ghost">
								<Link to="/dashboard">Back to dashboard</Link>
							</Button>
							<Button type="submit">Use another account</Button>
						</Answers>
					</Form>
				</Card>
			)

		case 'not-valid':
			return (
				<Card
					title="This invitation is no longer valid"
					text="It expired or was withdrawn. Ask the person who invited you for a new one."
				>
					<Answers>
						<Button asChild>
							<Link to="/dashboard">Go to dashboard</Link>
						</Button>
					</Answers>
				</Card>
			)
	}
}
