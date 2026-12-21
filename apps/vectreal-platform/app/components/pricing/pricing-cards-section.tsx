/**
 * PricingCardsSection
 * The plan row on /pricing: Free, Team and Enterprise as cells ruled into the
 * sheet frame, and under them the one line saying what every plan includes.
 */

import { Badge } from '@shared/components/ui/badge'
import { Button } from '@shared/components/ui/button'
import { cn } from '@shared/utils'
import { Link } from 'react-router'

import { PUBLISHED_COPY_LOCALE } from '../../constants/limit-format'
import { isPaidPlan } from '../../constants/plan-config'
import {
	ENTERPRISE_FROM_PRICE,
	OFFERED_PLANS,
	PLAN_CARD_POINTS,
	PLAN_CTA,
	PLAN_CTA_HREF,
	PLAN_DISPLAY_NAMES,
	PLAN_HIGHLIGHTED,
	PLAN_TAGLINES,
	PRICING_PAGE_COPY,
	type OfferedPlan
} from '../../constants/product-copy'
import {
	formatPrice,
	resolvePlanCurrency,
	resolvePlanPrice
} from '../../lib/domain/billing/plan-price'

import type { BillingCheckoutOptions } from '../../lib/domain/dashboard/dashboard-types'

/*
  A plan's price as the wireframe writes it: per month, and for a plan sold
  yearly too, what the year costs under it. One figure each, with no toggle to
  switch between them, so the reader never wonders which period a price is for.
*/
function PlanPrice({
	plan,
	prices
}: {
	plan: OfferedPlan
	prices: BillingCheckoutOptions | null
}) {
	const currency = resolvePlanCurrency(prices)

	if (isPaidPlan(plan)) {
		const monthly = resolvePlanPrice(plan, 'monthly', prices)
		const annual = resolvePlanPrice(plan, 'annual', prices)
		return (
			<div>
				<span className="text-h2">{monthly.perMonthLabel}</span>
				<span className="text-muted-foreground text-body-sm ml-1">/month</span>
				{annual.period === 'annual' && (
					<p className="text-muted-foreground text-label-xs mt-1">
						or {formatPrice(annual.perYearCents, annual.currency)} a year
					</p>
				)}
			</div>
		)
	}

	if (plan === 'enterprise') {
		return (
			<div>
				<span className="text-muted-foreground text-body-sm mr-1">
					{PRICING_PAGE_COPY.enterpriseFrom}
				</span>
				<span className="text-h2">
					{formatPrice(
						ENTERPRISE_FROM_PRICE * 100,
						currency,
						PUBLISHED_COPY_LOCALE
					)}
				</span>
				<span className="text-muted-foreground text-body-sm ml-1">/month</span>
				<p className="text-muted-foreground text-label-xs mt-1">
					{PRICING_PAGE_COPY.enterpriseByQuote}
				</p>
			</div>
		)
	}

	return (
		<div>
			<span className="text-h2">
				{formatPrice(0, currency, PUBLISHED_COPY_LOCALE)}
			</span>
			<span className="text-muted-foreground text-body-sm ml-1">/month</span>
		</div>
	)
}

function PlanCell({
	plan,
	prices
}: {
	plan: OfferedPlan
	prices: BillingCheckoutOptions | null
}) {
	const highlighted = PLAN_HIGHLIGHTED[plan]

	return (
		/*
		  A cell of the plan row, not a card: the row is ruled into the sheet
		  frame, so the frame's lines separate the plans and no plan sits in a
		  box. The recommended plan is the one lit pane in the row, set inside its
		  cell so the pane's rim never lies on the frame's rules; the light must
		  reach past the cell, so nothing here clips.

		  Below lg the frame pads by nothing, so the lit cell pads itself: the
		  pane's 12px inset plus 16px inside it. Without that, its content started
		  at the cell edge, outside the pane, and the badge and button crossed
		  the rim.
		*/
		<div
			className={cn(
				'border-foreground/10 relative flex h-full flex-col gap-6 px-(--frame-pad) py-10 not-last:border-b md:not-first:border-l md:not-last:border-b-0 lg:px-8',
				highlighted && 'ds-lit px-7 [--lit-inset:12px] [--lit-radius:1.5rem]'
			)}
		>
			<div className="space-y-2">
				<div className="flex items-center justify-between gap-3">
					<h3 className="text-h3">{PLAN_DISPLAY_NAMES[plan]}</h3>
					{/*
					  "Recommended" rather than "Most popular": popularity is a claim
					  about other customers that nothing here measures.

					  Deliberately not brand orange. White on #fc6c18 measures 2.88:1,
					  below even the 3:1 large-text floor, and the accent's job is the
					  page's one next step, which is this plan's button.
					*/}
					{highlighted && (
						<Badge className="bg-primary text-primary-foreground">
							Recommended
						</Badge>
					)}
				</div>
				<p className="text-muted-foreground text-body-sm">
					{PLAN_TAGLINES[plan]}
				</p>
				<div className="pt-2">
					<PlanPrice plan={plan} prices={prices} />
				</div>
			</div>

			<ul className="text-body-sm flex-1 space-y-2">
				{PLAN_CARD_POINTS[plan].map((point) => (
					<li key={point}>{point}</li>
				))}
			</ul>

			{/*
			  asChild, so this renders one <a> rather than a <button> nested inside
			  one: a single tab stop for a single action.
			*/}
			<Button
				asChild
				className="w-full"
				// The recommended plan is the page's one next step.
				variant={highlighted ? 'brand' : 'secondary'}
			>
				<Link
					to={PLAN_CTA_HREF[plan] ?? `/dashboard/billing/upgrade?plan=${plan}`}
				>
					{PLAN_CTA[plan]}
				</Link>
			</Button>
		</div>
	)
}

export interface PricingCardsSectionProps {
	prices: BillingCheckoutOptions | null
}

export function PricingCardsSection({ prices }: PricingCardsSectionProps) {
	return (
		<>
			{/*
			  Three across at md, not at sm: at 640px three columns leave too
			  little inside each cell for the price row. The row runs from rule to
			  rule like the home page's format strip; on a phone the plans stack,
			  ruled between.
			*/}
			<div className="border-foreground/10 -mx-(--frame-pad) grid border-t md:grid-cols-3">
				{OFFERED_PLANS.map((plan) => (
					<PlanCell key={plan} plan={plan} prices={prices} />
				))}
			</div>
			{/*
			  What every plan has, said once as the row's last line rather than as
			  a tick in every column of the comparison below.
			*/}
			<p className="border-foreground/10 text-muted-foreground text-body-sm -mx-(--frame-pad) border-t px-(--frame-pad) py-6 lg:px-8">
				{PRICING_PAGE_COPY.everyPlanIncludes}
			</p>
		</>
	)
}
