import { data, useLoaderData } from 'react-router'

import { PublicErrorBoundary } from '../../components/errors'
import { Band, PageHero, SheetFrame } from '../../components/layout-components'
import { routeErrorMeta } from '../../components/not-found'
import {
	FeatureCompareGrid,
	PricingCardsSection,
	ServicesSection
} from '../../components/pricing'
import { PRICING_PAGE_COPY } from '../../constants/product-copy'
import { getCheckoutOptions } from '../../lib/domain/billing/billing-dashboard-loader.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'
import { buildPageMeta } from '../../lib/seo'
import { PUBLIC_SEO_PAGES } from '../../lib/seo-registry'
import { shareCardMeta } from '../../lib/share-cards'

import type { Route } from './+types/pricing-page'

export async function loader({ request }: Route.LoaderArgs) {
	try {
		const prices = await getCheckoutOptions()
		return data({ prices })
	} catch (error) {
		/*
		  Degrades to a page with no prices on it, and reports why. A deployment
		  without a Stripe key never reaches this: `getCheckoutOptions` answers
		  with no prices. So this is a real failure (Stripe unreachable, a
		  malformed key), and in production it means the page is quietly
		  selling nothing.
		*/
		reportServerError(error, { request })
		return data({ prices: null })
	}
}

export function meta({ error }: Route.MetaArgs) {
	if (error) return routeErrorMeta(error)
	return buildPageMeta({
		...PUBLIC_SEO_PAGES.pricing,
		...shareCardMeta('pricing')
	})
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function PricingPage() {
	const { prices } = useLoaderData<typeof loader>()

	return (
		<main>
			<PageHero
				heading={PRICING_PAGE_COPY.heading}
				description={PRICING_PAGE_COPY.description}
			/>

			{/*
			  The head runs edge to edge above the sheet frame, as the home hero
			  does; below it each section is a band. The platform comes first and
			  the services second, each under its own heading, so a reader never
			  meets a one-time price inside the subscription's list or the other
			  way round. The comparison answers a narrower question, where the
			  plans differ, and the questions close the page.
			*/}
			<SheetFrame>
				<Band flush aria-labelledby="platform-heading">
					<h2 id="platform-heading" className="text-h2 mb-10">
						{PRICING_PAGE_COPY.platformHeading}
					</h2>
					<PricingCardsSection prices={prices} />
				</Band>

				<Band flush>
					<ServicesSection />
				</Band>

				<Band aria-labelledby="comparison-heading">
					<h2 id="comparison-heading" className="text-h3 mb-8">
						{PRICING_PAGE_COPY.comparisonHeading}
					</h2>
					<FeatureCompareGrid />
				</Band>

				<Band aria-labelledby="faq-heading">
					<h2 id="faq-heading" className="text-h3 mb-4">
						{PRICING_PAGE_COPY.faqHeading}
					</h2>
					{/* The same list the agency page asks its questions in. */}
					<div className="grid gap-x-12 md:grid-cols-2">
						{PRICING_PAGE_COPY.faq.map((item) => (
							<details
								key={item.question}
								className="border-foreground/10 border-b py-4"
							>
								<summary className="text-body tap-target cursor-pointer font-medium">
									{item.question}
								</summary>
								<p className="text-body text-muted-foreground pt-3">
									{item.answer}
								</p>
							</details>
						))}
					</div>
				</Band>
			</SheetFrame>
		</main>
	)
}

/*
  Without this a throw here reached root.tsx's last-resort fallback, which
  renders the raw error string on a bare document with no nav, no footer and no
  way back - and whose `error` class is defined in no stylesheet.
*/
export { PublicErrorBoundary as ErrorBoundary }
