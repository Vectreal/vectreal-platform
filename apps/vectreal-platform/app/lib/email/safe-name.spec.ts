import { describe, expect, it } from 'vitest'

import { safeName } from './safe-name'

const safe = (name: string) => safeName(name, 'an organization')

describe('a typed name in an email to a stranger', () => {
	it.each([
		'Nordform',
		'Müller & Söhne GmbH & Co. KG',
		'J.R. Studio',
		'Studio 54 / Berlin',
		'3D-Werk 2026',
		'株式会社ノルド'
	])('leaves %s alone', (name) => {
		expect(safe(name)).toBe(name)
	})

	it.each([
		['Booking.com', 'Booking com'],
		['Win at evil.co.uk/prize', 'Win at evil co uk/prize'],
		['https://evil.test', 'https evil test'],
		['www.evil.test', 'www evil test'],
		['evil。test', 'evil test'],
		['evil．test', 'evil test'],
		['ev\u200bil.\u2060test', 'evil test'],
		['mailto:a@evil.test', 'mailto a evil test'],
		['support@evil.test', 'support evil test'],
		['support＠evil．test', 'support evil test'],
		['Call +1 (800) 555-0199 now', 'Call now'],
		['Call +1 800\u2013555\u20110199 now', 'Call now']
	])('takes the link out of %j', (name, shown) => {
		expect(safe(name)).toBe(shown)
	})

	it('keeps everything on one line', () => {
		expect(safe('Lena\r\nBcc: all\u2028Nordform')).toBe(
			'Lena Bcc: all Nordform'
		)
	})

	it('cuts a long name, never through a character', () => {
		expect(safe('N'.repeat(500))).toBe(`${'N'.repeat(59)}…`)
		expect(safe('🪑'.repeat(500))).toBe(`${'🪑'.repeat(59)}…`)
	})

	it('has something to say when nothing is left', () => {
		expect(safe('+1 800 555 0199')).toBe('an organization')
	})
})
