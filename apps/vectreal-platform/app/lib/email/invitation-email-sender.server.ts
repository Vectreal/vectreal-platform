import { render } from '@react-email/render'
import { createElement } from 'react'

import { getResendClient, resolveFromEmail } from './resend.server'
import {
	getInvitationEmailSubject,
	InvitationEmail,
	type InvitationEmailProps
} from './templates/invitation-email'

/** Sends an invitation, or prints its link where no email can be sent. */
export async function sendInvitationEmail(
	props: InvitationEmailProps
): Promise<void> {
	if (!process.env.RESEND_API_KEY && process.env.NODE_ENV !== 'production') {
		console.warn(`[invitation] No email sent, open ${props.invitationUrl}`)
		return
	}

	const element = createElement(InvitationEmail, props)
	const [html, text] = await Promise.all([
		render(element),
		render(element, { plainText: true })
	])

	const { error } = await getResendClient().emails.send({
		from: resolveFromEmail(),
		to: [props.recipient],
		replyTo: props.inviterEmail,
		subject: getInvitationEmailSubject(props),
		html,
		text
	})

	if (error) {
		throw new Error(`Resend delivery failed: ${error.message}`)
	}
}
