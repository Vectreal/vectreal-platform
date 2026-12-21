import { Button } from '@shared/components/ui/button'
import { Loader2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'

import { isPaidPlan } from '../../constants/plan-config'
import { upgradeActionLabel } from '../../constants/product-copy'
import { useCheckoutRedirect } from '../../hooks/use-checkout-redirect'
import { JUMP_OFF_BILLING_PERIOD } from '../../lib/domain/billing/upgrade-action'
import { usePostHog } from '../../lib/posthog/posthog-react'
import { InlineNotice } from '../layout-components/inline-notice'

import type { Plan } from '../../constants/plan-config'
import type { UpgradeAction } from '../../lib/domain/billing/upgrade-action'

interface LimitNoticeProps {
	title: string
	body: string
	/** What the server says the reader can do; `null` draws no button. */
	upgrade: UpgradeAction | null
	/** What the reader was doing when the limit was reached, for analytics. */
	actionAttempted: string
	limitKey?: string | null
	plan?: Plan | null
	/**
	 * Announce the notice when it appears. For a notice that answers something
	 * the reader just pressed, which used to be a toast; a notice drawn with
	 * the page qualifies what is already read out and stays quiet.
	 */
	announce?: boolean
	/** Called as a link action leaves, for a dialog that has to close first. */
	onAction?: () => void
	className?: string
}

/**
 * Where a limit is reached, said in place, with the one thing to do about it.
 *
 * This replaced a dialog that opened over the refused surface and offered a
 * button to the upgrade page, which offered a button to Stripe. Someone who
 * already decided to upgrade pressed three times. The server decides the
 * action (`resolveRefusalUpgrade`), so the press here is the action itself:
 * checkout starts on Stripe, a plan change opens its prorated confirm,
 * Enterprise and an unsellable plan open the contact page, a payment problem
 * opens billing.
 *
 * `InlineNotice` and `Button`, nothing new: the notice is the warning tone the
 * publish and embed panels already use, and it holds one action.
 */
export function LimitNotice({
	title,
	body,
	upgrade,
	actionAttempted,
	limitKey,
	plan,
	announce,
	onAction,
	className
}: LimitNoticeProps) {
	const posthog = usePostHog()
	const checkout = useCheckoutRedirect()

	/*
	  Once per notice. The guard is for StrictMode, which mounts effects twice
	  in development and would count every limit twice.
	*/
	const reported = useRef(false)
	useEffect(() => {
		if (reported.current) return
		reported.current = true
		posthog?.capture('limit_gate_shown', {
			limit_key: limitKey ?? 'none',
			plan: plan ?? undefined,
			action_attempted: actionAttempted,
			upgrade_kind: upgrade?.kind ?? 'none'
		})
	}, [posthog, limitKey, plan, actionAttempted, upgrade?.kind])

	const label = upgrade ? upgradeActionLabel(upgrade.kind, upgrade.plan) : null

	const startCheckout = () => {
		if (!upgrade || !isPaidPlan(upgrade.plan)) return
		posthog?.capture('plan_upgrade_started', {
			from_plan: plan ?? undefined,
			to_plan: upgrade.plan,
			billing_period: JUMP_OFF_BILLING_PERIOD,
			trigger: 'limit_notice'
		})
		checkout.start({
			planId: upgrade.plan,
			billingPeriod: JUMP_OFF_BILLING_PERIOD
		})
	}

	return (
		<InlineNotice
			tone="warning"
			role={announce ? 'status' : undefined}
			className={className}
		>
			<div className="space-y-2">
				<p className="font-medium">{title}</p>
				<p>{body}</p>
				{upgrade && label ? (
					upgrade.kind === 'checkout' ? (
						<Button
							type="button"
							size="sm"
							className="tap-target relative"
							onClick={startCheckout}
							disabled={checkout.isSubmitting}
						>
							{checkout.isSubmitting ? (
								<Loader2 className="size-4 animate-spin" />
							) : null}
							{checkout.isSubmitting ? 'Opening Stripe…' : label}
						</Button>
					) : (
						<Button asChild size="sm" className="tap-target relative">
							<Link to={upgrade.href} onClick={onAction}>
								{label}
							</Link>
						</Button>
					)
				) : null}
				{checkout.error ? <p role="alert">{checkout.error}</p> : null}
			</div>
		</InlineNotice>
	)
}
