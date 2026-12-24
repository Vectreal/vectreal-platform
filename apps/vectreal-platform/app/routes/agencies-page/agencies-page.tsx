import { Button } from '@shared/components/ui/button'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'

import { PublicErrorBoundary } from '../../components/errors'
import { ArrowLink } from '../../components/home/arrow-link'
import { Band, PageHero, SheetFrame } from '../../components/layout-components'
import { routeErrorMeta } from '../../components/not-found'
import { ServicesSection } from '../../components/pricing'
import { AGENCY_PAGE_COPY } from '../../constants/product-copy'
import { buildPageMeta } from '../../lib/seo'
import { PUBLIC_SEO_PAGES } from '../../lib/seo-registry'
import { shareCardMeta } from '../../lib/share-cards'

import type { Route } from './+types/agencies-page'

const COPY = AGENCY_PAGE_COPY

export function meta({ error }: Route.MetaArgs) {
	if (error) return routeErrorMeta(error)
	return buildPageMeta({
		...PUBLIC_SEO_PAGES.agencies,
		...shareCardMeta('agencies')
	})
}

/*
  For an agency that runs 3D for its clients: the platform for all of them
  first, then the services they can deliver as their own, then the one plan
  that covers it. Built from the pricing page's parts: the hero, ruled cells
  in the sheet frame, the same services row, and one line with its link.
*/
export default function AgenciesPage() {
	return (
		<main>
			<PageHero
				heading={COPY.heading}
				description={COPY.description}
				actions={
					<>
						<Button variant="brand" asChild size="sm">
							<Link to="/contact">
								{COPY.primaryCta}
								<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
							</Link>
						</Button>
						<Button asChild variant="ghost" size="sm">
							<Link to="/pricing">{COPY.secondaryCta}</Link>
						</Button>
					</>
				}
			/>

			<SheetFrame>
				<Band flush aria-labelledby="agency-platform-heading">
					<div className="max-w-2xl space-y-2" data-reveal>
						<h2 id="agency-platform-heading" className="text-h2">
							{COPY.platform.heading}
						</h2>
						<p className="text-muted-foreground text-body-lg">
							{COPY.platform.lead}
						</p>
					</div>
					{/* Ruled into the sheet frame, the row the pricing page's plans use. */}
					<ul className="border-foreground/10 -mx-(--frame-pad) mt-10 grid border-t md:grid-cols-3">
						{COPY.platform.points.map((point) => (
							<li
								key={point.title}
								className="border-foreground/10 flex flex-col gap-3 px-(--frame-pad) py-10 not-last:border-b md:not-first:border-l md:not-last:border-b-0 lg:px-8"
							>
								<h3 className="text-h3 text-foreground">{point.title}</h3>
								<p className="text-body text-muted-foreground">{point.body}</p>
							</li>
						))}
					</ul>
				</Band>

				<Band flush>
					<ServicesSection
						heading={COPY.services.heading}
						lead={COPY.services.lead}
					/>
				</Band>

				<Band aria-label={COPY.plan.cta}>
					<div
						className="flex flex-col gap-3 md:flex-row md:items-baseline md:justify-between md:gap-10"
						data-reveal
					>
						<p className="text-h3">{COPY.plan.line}</p>
						<ArrowLink to="/pricing" className="text-foreground shrink-0">
							{COPY.plan.cta}
						</ArrowLink>
					</div>
				</Band>
			</SheetFrame>
		</main>
	)
}

export { PublicErrorBoundary as ErrorBoundary }
