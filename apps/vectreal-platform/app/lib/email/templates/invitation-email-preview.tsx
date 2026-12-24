import * as React from 'react'

import { InvitationEmail } from './invitation-email'

export default function InvitationEmailPreview() {
	return (
		<InvitationEmail
			offer={{
				inviter: 'Lena Hoff',
				organization: 'Nordform',
				role: 'external',
				projects: ['Lounge chairs', 'Spring catalog']
			}}
			inviterEmail="lena@nordform.example"
			recipient="kranz@studiokranz.example"
			invitationUrl="https://vectreal.com/invite/1"
			expiresAt={new Date('2026-12-29T12:00:00Z')}
		/>
	)
}
