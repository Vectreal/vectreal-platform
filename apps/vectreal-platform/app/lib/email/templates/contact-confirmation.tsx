import { Heading, Hr, Link, Section, Text } from '@react-email/components'
import * as React from 'react'

import { EmailLayout, emailText } from './email-layout'

import type { ContactInquiryType } from '../../domain/contact/contact-shared'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ContactConfirmationEmailProps {
	displayName: string
	referenceCode: string
	inquiryType: ContactInquiryType
}

// ---------------------------------------------------------------------------
// Static config
// ---------------------------------------------------------------------------

const INQUIRY_LABEL: Record<ContactInquiryType, string> = {
	support: 'support',
	sales: 'sales',
	partnership: 'partnership',
	other: 'general'
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ContactConfirmationEmail({
	displayName,
	referenceCode,
	inquiryType
}: ContactConfirmationEmailProps) {
	const label = INQUIRY_LABEL[inquiryType]

	return (
		<EmailLayout
			preview={`We've received your ${label} inquiry and will be in touch soon.`}
		>
			<Heading as="h1" style={emailText.heading}>
				We&apos;ve got your message, {displayName}!
			</Heading>

			<Text style={emailText.intro}>
				Thanks for reaching out. Your {label} inquiry is with our team -
				we&apos;ll get back to you within one business day. Usually sooner.
			</Text>

			{/* Reference code */}
			<Section style={s.codeBox}>
				<Text style={s.codeLabel}>Your reference code</Text>
				<Text style={s.code}>{referenceCode}</Text>
			</Section>

			<Hr style={emailText.hr} />

			<Text style={emailText.outro}>
				Need to follow up? Reply to this email with your reference code and
				we&apos;ll pick up the thread. You can also reach us directly at{' '}
				<Link href="mailto:info@vectreal.com" style={s.link}>
					info@vectreal.com
				</Link>
				.
			</Text>
		</EmailLayout>
	)
}

// ---------------------------------------------------------------------------
// Styles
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
	codeLabel: {
		margin: '0 0 8px',
		fontSize: '11px',
		fontWeight: 600,
		color: '#71717a',
		textTransform: 'uppercase',
		letterSpacing: '0.06em',
		textAlign: 'center'
	},
	code: {
		margin: '0',
		fontSize: '28px',
		letterSpacing: '6px',
		fontWeight: 700,
		color: '#111111',
		textAlign: 'center'
	},
	link: {
		color: '#fc6c18',
		textDecoration: 'none'
	}
} satisfies Record<string, React.CSSProperties>

export default ContactConfirmationEmail
