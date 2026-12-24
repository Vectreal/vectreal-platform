import { Button, Heading, Hr, Section, Text } from '@react-email/components'
import * as React from 'react'

import {
	describeMembership,
	invitationDeadline,
	invitationHeading,
	nameProjects,
	type InvitationOffer
} from '../../domain/invitation/invitation-copy'
import { safeName } from '../safe-name'
import { EmailLayout, emailText } from './email-layout'

export interface InvitationEmailProps {
	offer: InvitationOffer
	/** The confirmed address of the person who invites. */
	inviterEmail: string
	/** The invited address, so a forwarded email says who it was for. */
	recipient: string
	invitationUrl: string
	expiresAt: Date
}

/** The names in it are typed by people we don't know, for people they may not. */
function withSafeNames(
	offer: InvitationOffer,
	inviterEmail: string
): InvitationOffer {
	const names = {
		// Shown for an account without a name, and confirmed, so not made up.
		inviter:
			offer.inviter === inviterEmail
				? inviterEmail
				: safeName(offer.inviter, 'Somebody'),
		organization: safeName(offer.organization, 'an organization')
	}
	return offer.role === 'external'
		? {
				...names,
				role: offer.role,
				projects: offer.projects.map((name) => safeName(name, 'a project'))
			}
		: { ...names, role: offer.role }
}

export function getInvitationEmailSubject({
	offer,
	inviterEmail
}: Pick<InvitationEmailProps, 'offer' | 'inviterEmail'>): string {
	return `${invitationHeading(withSafeNames(offer, inviterEmail))} on Vectreal`
}

export function InvitationEmail({
	inviterEmail,
	recipient,
	invitationUrl,
	expiresAt,
	...props
}: InvitationEmailProps) {
	const offer = withSafeNames(props.offer, inviterEmail)
	const { organization } = offer
	const whatFor =
		offer.role === 'external'
			? `You can work on ${nameProjects(offer.projects)} at ${organization}.`
			: describeMembership(offer)

	return (
		<EmailLayout preview={whatFor}>
			<Heading as="h1" style={emailText.heading}>
				{invitationHeading(offer)}
			</Heading>

			<Text style={emailText.intro}>
				{whatFor} Vectreal is where {organization} keeps and publishes its 3D
				models.
			</Text>

			<Section style={emailText.buttonRow}>
				<Button
					href={invitationUrl}
					style={{ ...emailText.button, color: '#111111' }}
				>
					See the invitation
				</Button>
			</Section>

			<Hr style={emailText.hr} />

			<Text style={emailText.outro}>
				The invitation is for {recipient} and works until{' '}
				{invitationDeadline(expiresAt)}. If you don&apos;t know {organization},
				ignore this email and nothing happens.
			</Text>
		</EmailLayout>
	)
}

export default InvitationEmail
