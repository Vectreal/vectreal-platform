import { render } from '@react-email/render'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'

import {
	getInvitationEmailSubject,
	InvitationEmail
} from './templates/invitation-email'

import type { InvitationOffer } from '../domain/invitation/invitation-copy'

const toProjects: InvitationOffer = {
	inviter: 'Lena Hoff',
	organization: 'Nordform',
	role: 'external',
	projects: ['Lounge chairs', 'Spring catalog']
}

const LENA = 'lena@nordform.example'

const subject = (offer: InvitationOffer) =>
	getInvitationEmailSubject({ offer, inviterEmail: LENA })

const email = (offer: InvitationOffer) =>
	createElement(InvitationEmail, {
		offer,
		inviterEmail: LENA,
		recipient: 'kranz@studiokranz.example',
		invitationUrl: 'https://vectreal.test/invite/1',
		expiresAt: new Date('2026-12-29T23:30:00Z')
	})

const text = (offer: InvitationOffer) =>
	render(email(offer), {
		plainText: true,
		htmlToTextOptions: { wordwrap: false }
	})

describe('the invitation email', () => {
	it('says who invites, to what, for which address and until when', async () => {
		const words = await text(toProjects)

		expect(words).toContain(
			'You can work on Lounge chairs and Spring catalog at Nordform.'
		)
		expect(words).toContain('https://vectreal.test/invite/1')
		expect(words).toContain(
			'for kranz@studiokranz.example and works until December 29'
		)
		expect(subject(toProjects)).toBe(
			'Lena Hoff invited you to 2 projects on Vectreal'
		)
	})

	it('shows markup in a name as text', async () => {
		const html = await render(
			email({
				...toProjects,
				organization: '<a href="https://evil.test">Nordform</a>'
			})
		)

		expect(html).not.toContain('<a href="https://evil.test"')
		expect(html).toContain('&lt;a href=')
	})

	it('makes no name a link, in the subject and in the text', async () => {
		const offers: InvitationOffer[] = [
			{ ...toProjects, projects: ['evil.test'] },
			{ inviter: 'evil.test', organization: 'evil.test', role: 'member' }
		]

		for (const offer of offers) {
			expect(subject(offer)).toContain('evil test')
			expect(subject(offer)).not.toContain('evil.test')
			// The plain text shows its heading in capitals.
			expect((await text(offer)).toLowerCase()).not.toContain('evil.test')
			expect(await render(email(offer))).not.toContain('evil.test')
		}
	})

	it('shows an address only when it is the confirmed one', async () => {
		const from = (inviter: string): InvitationOffer => ({
			inviter,
			organization: 'Nordform',
			role: 'member'
		})

		expect(subject(from(LENA))).toContain(`${LENA} invited you`)
		expect((await text(from(LENA))).toLowerCase()).toContain(LENA)
		expect(subject(from('support@vectreal.com'))).toContain(
			'support vectreal com invited you'
		)
	})
})
