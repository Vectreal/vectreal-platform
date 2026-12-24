import { useEffect, useState } from 'react'
import { useFetcher, useNavigate } from 'react-router'

import { parseUpgradeAction } from '../lib/domain/billing/upgrade-action'

import type { PaidPlan } from '../constants/plan-config'
import type { BillingPeriod } from '../lib/domain/billing/plan-price'

type CheckoutFetcherResponse = { data: { redirectUrl: string } }

function hasCheckoutUrl(value: unknown): value is CheckoutFetcherResponse {
	if (!value || typeof value !== 'object' || !('data' in value)) return false
	const { data } = value as { data: unknown }
	if (!data || typeof data !== 'object' || !('redirectUrl' in data)) {
		return false
	}
	return typeof (data as { redirectUrl: unknown }).redirectUrl === 'string'
}

export interface CheckoutRequest {
	planId: PaidPlan
	/** Omit to let checkout use the live price for the plan and period. */
	priceId?: string
	billingPeriod: BillingPeriod
}

/**
 * Starts `/api/billing/checkout` and follows its redirect, to Stripe or to
 * the success page.
 *
 * The upgrade page and the limit notice both start checkout, so both read the
 * same answer here: whether the reader is on the way (`isSubmitting`), and the
 * refusal's message when checkout said no (`error`).
 *
 * A refusal whose action is `billing` is followed rather than shown. Checkout
 * says that when a payment is outstanding or the subscription is paused, and
 * a bigger plan does not fix either, so the billing page is the next step.
 */
export function useCheckoutRedirect() {
	const checkoutFetcher = useFetcher()
	const navigate = useNavigate()

	/*
	  Held across the redirect, because the fetcher does not stay busy for it.
	  The response arrives, the fetcher returns to `idle`, and the assignment
	  below starts a full-page navigation that takes as long as it takes - and
	  for that whole stretch `isSubmitting` was false, so the button read
	  "Continue to payment" and accepted a second click, opening a second
	  checkout session.
	*/
	const [isRedirecting, setIsRedirecting] = useState(false)

	useEffect(() => {
		if (
			checkoutFetcher.state !== 'idle' ||
			!hasCheckoutUrl(checkoutFetcher.data)
		) {
			return
		}
		setIsRedirecting(true)
		window.location.href = checkoutFetcher.data.data.redirectUrl
	}, [checkoutFetcher.state, checkoutFetcher.data])

	useEffect(() => {
		if (checkoutFetcher.state !== 'idle') return
		const refusal = parseUpgradeAction(checkoutFetcher.data)
		if (refusal?.kind === 'billing') navigate(refusal.href)
	}, [checkoutFetcher.state, checkoutFetcher.data, navigate])

	/*
	  Cleared when the page is shown again, which is the common way back from
	  Stripe: the browser restores this page from bfcache with React state
	  intact, and the effect above does not re-run because its dependencies have
	  not changed. Without this the reader returns to a panel whose only action
	  reads "Opening Stripe" and is disabled for good, with nothing on screen
	  suggesting a reload.
	*/
	useEffect(() => {
		/*
		  `persisted` only, because `pageshow` follows `load` on every navigation
		  and this listener is installed at mount, which can be before `load`
		  finishes. An unguarded handler could therefore fire while the checkout
		  redirect assigned above is still in flight and re-enable the button the
		  flag exists to hold shut.

		  Dashboard pages are served `no-store`, so Chrome and Firefox decline to
		  bfcache them and reset the state by re-fetching anyway; what is left is
		  Safari, which does restore it.
		*/
		const clear = (event: PageTransitionEvent) => {
			if (event.persisted) setIsRedirecting(false)
		}
		window.addEventListener('pageshow', clear)
		return () => window.removeEventListener('pageshow', clear)
	}, [])

	const error =
		checkoutFetcher.state === 'idle' &&
		checkoutFetcher.data &&
		typeof checkoutFetcher.data === 'object' &&
		'success' in checkoutFetcher.data &&
		checkoutFetcher.data.success === false &&
		'error' in checkoutFetcher.data
			? String(checkoutFetcher.data.error)
			: null

	const start = (request: CheckoutRequest) => {
		checkoutFetcher.submit(JSON.stringify(request), {
			method: 'POST',
			action: '/api/billing/checkout',
			encType: 'application/json'
		})
	}

	return {
		start,
		isSubmitting: checkoutFetcher.state !== 'idle' || isRedirecting,
		error
	}
}
