import { Button, Heading, Hr, Section, Text } from '@react-email/components'
import * as React from 'react'

import { EmailLayout, emailText } from './email-layout'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CanonicalEmailAction =
	| 'signup'
	| 'recovery'
	| 'magic_link'
	| 'email_change_new'
	| 'email_change_current'
	| 'invite'
	| 'reauthentication'
	| 'password_changed_notification'

export interface AuthEmailProps {
	action: CanonicalEmailAction
	displayName: string
	/** Confirmation link - undefined for reauthentication and password_changed_notification */
	ctaHref?: string
	/** OTP code - only for reauthentication */
	code?: string
}

// ---------------------------------------------------------------------------
// Static content config
// ---------------------------------------------------------------------------

interface TemplateConfig {
	subject: string
	preview: string
	heading: (name: string) => string
	intro: (name: string) => string
	ctaLabel?: string
	outro: string
}

const TEMPLATE_BY_ACTION: Record<CanonicalEmailAction, TemplateConfig> = {
	signup: {
		subject: 'Confirm your Vectreal account',
		preview: 'One click to confirm your email and get started.',
		heading: (name) => `Welcome to Vectreal, ${name}!`,
		intro: () =>
			"You're one confirmation away from publishing your first 3D experience. Click below to verify your email and get started - we're excited to have you.",
		ctaLabel: 'Confirm my email →',
		outro:
			"This link expires in 24 hours. If you didn't sign up for Vectreal, you can safely ignore this email."
	},
	recovery: {
		subject: 'Reset your Vectreal password',
		preview: 'A password reset was requested for your account.',
		heading: () => "Let's get you back in",
		intro: (name) =>
			`Hey ${name}, forgot your password? No big deal - it happens to the best of us. Click below to set a new one.`,
		ctaLabel: 'Reset my password →',
		outro:
			"Didn't request this? No action needed - your password remains unchanged and your account is safe."
	},
	magic_link: {
		subject: 'Your Vectreal sign-in link',
		preview: 'Your one-click sign-in link is ready.',
		heading: () => 'Your sign-in link is here',
		intro: (name) =>
			`Hey ${name}, here's your one-click pass into Vectreal. No password needed - just click below.`,
		ctaLabel: 'Sign me in →',
		outro:
			"This link expires in 1 hour and works only once. If you didn't request it, you can safely ignore this."
	},
	email_change_new: {
		subject: 'Confirm your new Vectreal email',
		preview: 'Confirm your new email address to complete the switch.',
		heading: () => 'Confirm your new email address',
		intro: () =>
			"You're almost done switching your email address. Confirm the new one below to make the change official.",
		ctaLabel: 'Confirm new email →',
		outro:
			"Didn't request this change? Please contact support immediately to secure your account."
	},
	email_change_current: {
		subject: 'Approve your Vectreal email change',
		preview: 'Approve the email change request from your current address.',
		heading: () => 'Approve your email change request',
		intro: () =>
			'A request was made to update your Vectreal account to a new email address. Approve it from your current address before the switch is made.',
		ctaLabel: 'Approve this change →',
		outro:
			"Didn't make this request? Ignore this email - no changes will be applied without your approval."
	},
	invite: {
		subject: "You've been invited to Vectreal",
		preview: 'Someone invited you to their team on Vectreal.',
		heading: () => "You've been invited to Vectreal",
		intro: () =>
			"Someone's pulling you into the 3D publishing world. Join your team on Vectreal and start building together.",
		ctaLabel: 'Accept invitation →',
		outro:
			'Not sure what this is? No account will be created without your action - you can safely ignore this email.'
	},
	reauthentication: {
		subject: 'Your Vectreal verification code',
		preview: 'Your one-time verification code - expires shortly.',
		heading: () => 'Your verification code',
		intro: () =>
			'Use the one-time code below to complete your secure action. It expires in 10 minutes.',
		outro:
			"Never share this code with anyone - Vectreal will never ask for it. If you didn't request this, your account is safe."
	},
	password_changed_notification: {
		subject: 'Your Vectreal password was changed',
		preview: 'Your account password was just updated.',
		heading: () => 'Your password was changed',
		intro: (name) =>
			`Hey ${name}, this is a confirmation that the password on your Vectreal account was just updated. If that was you - you're all set.`,
		outro:
			"Wasn't you? Reset your password immediately at vectreal.com and reach out to our support team. Act quickly."
	}
}

// ---------------------------------------------------------------------------
// Subject accessor (used by the sender to set the email subject line)
// ---------------------------------------------------------------------------

export function getAuthEmailSubject(action: CanonicalEmailAction): string {
	return TEMPLATE_BY_ACTION[action].subject
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AuthEmail({
	action,
	displayName,
	ctaHref,
	code
}: AuthEmailProps) {
	const tpl = TEMPLATE_BY_ACTION[action]

	return (
		<EmailLayout preview={tpl.preview}>
			<Heading as="h1" style={emailText.heading}>
				{tpl.heading(displayName)}
			</Heading>

			<Text style={emailText.intro}>{tpl.intro(displayName)}</Text>

			{ctaHref && tpl.ctaLabel && (
				<Section style={emailText.buttonRow}>
					<Button href={ctaHref} style={emailText.button}>
						{tpl.ctaLabel}
					</Button>
				</Section>
			)}

			{code && (
				<Section style={s.codeBox}>
					<Text style={s.code}>{code}</Text>
				</Section>
			)}

			<Hr style={emailText.hr} />

			<Text style={emailText.outro}>{tpl.outro}</Text>
		</EmailLayout>
	)
}

// ---------------------------------------------------------------------------
// Styles
// Brand: white bg · #111111 text · #fc6c18 orange accent · DM Sans
// ---------------------------------------------------------------------------

const s = {
	codeBox: {
		margin: '0 0 28px',
		padding: '20px',
		backgroundColor: '#fafafa',
		borderRadius: '10px',
		border: '1px solid #e4e4e7',
		textAlign: 'center'
	},
	code: {
		margin: '0',
		fontSize: '34px',
		letterSpacing: '10px',
		fontWeight: 700,
		color: '#111111',
		textAlign: 'center'
	}
} satisfies Record<string, React.CSSProperties>

export default AuthEmail
