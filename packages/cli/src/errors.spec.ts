import { VectrealApiError } from '@vctrl/sdk'
import { describe, expect, it } from 'vitest'

import { describeError } from './errors'

describe('describeError', () => {
	it('prints where to upgrade when a plan refusal says', () => {
		const error = new VectrealApiError(403, 'Scene limit reached', {
			success: false,
			error: 'Scene limit reached',
			code: 'quota_exceeded',
			upgradeUrl: 'https://vectreal.com/dashboard/billing/upgrade?plan=business'
		})

		expect(describeError(error)).toBe(
			'The server refused (403, quota_exceeded): Scene limit reached\n' +
				'Upgrade or pay at: https://vectreal.com/dashboard/billing/upgrade?plan=business'
		)
	})

	it('prints the refusal alone when it names no page', () => {
		const error = new VectrealApiError(404, 'Not found', {
			success: false,
			error: 'Not found',
			code: 'not_found'
		})

		expect(describeError(error)).toBe(
			'The server refused (404, not_found): Not found'
		)
	})
})
