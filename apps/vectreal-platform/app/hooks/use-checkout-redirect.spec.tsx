// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { describe, expect, it } from 'vitest'

import { useCheckoutRedirect } from './use-checkout-redirect'

/**
 * What the reader is left with when checkout refuses.
 *
 * Checkout answers a past due, unpaid or paused organization with 402 and the
 * `billing` action, because a bigger plan does not settle an invoice and a new
 * checkout would open a second subscription. A message alone left the reader
 * on the upgrade page with nowhere to go, so that refusal is followed.
 */
function Buyer() {
	const checkout = useCheckoutRedirect()
	return (
		<>
			<button
				onClick={() =>
					checkout.start({ planId: 'business', billingPeriod: 'monthly' })
				}
			>
				Buy
			</button>
			{checkout.error ? <p role="alert">{checkout.error}</p> : null}
		</>
	)
}

function renderWith(refusal: Record<string, unknown>) {
	const Stub = createRoutesStub([
		{ path: '/dashboard/billing/upgrade', Component: Buyer },
		{ path: '/api/billing/checkout', action: async () => refusal },
		{ path: '/dashboard/billing', Component: () => <p>billing page</p> }
	])
	render(<Stub initialEntries={['/dashboard/billing/upgrade']} />)
	fireEvent.click(screen.getByRole('button', { name: 'Buy' }))
}

describe('useCheckoutRedirect', () => {
	it('takes a reader with something to settle to billing', async () => {
		renderWith({
			success: false,
			error: 'Settle this organization’s billing before changing plans.',
			upgrade: { kind: 'billing', plan: null, href: '/dashboard/billing' }
		})

		expect(await screen.findByText('billing page')).toBeTruthy()
	})

	it('shows any other refusal where it was made', async () => {
		renderWith({
			success: false,
			error: 'Team can’t be bought here right now.'
		})

		expect((await screen.findByRole('alert')).textContent).toBe(
			'Team can’t be bought here right now.'
		)
		expect(screen.queryByText('billing page')).toBeNull()
	})
})
