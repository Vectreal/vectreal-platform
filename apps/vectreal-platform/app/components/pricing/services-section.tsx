import { Button } from '@shared/components/ui/button'
import { Link } from 'react-router'

import { PRICING_PAGE_COPY } from '../../constants/product-copy'

const COPY = PRICING_PAGE_COPY

const SERVICES = [COPY.starterProject, COPY.customWork] as const

/**
 * The one-time services, apart from the plans above them: a heading with the
 * one sentence that links the two, one Talk to us, and the two offers as cells
 * ruled into the sheet frame, the same row the plans use. The agencies page
 * shows the same two offers under its own heading and lead.
 */
export function ServicesSection({
	heading = COPY.servicesHeading,
	lead = COPY.servicesLead
}: {
	heading?: string
	lead?: string
} = {}) {
	return (
		<section
			aria-labelledby="services-heading"
			className="flex flex-col gap-10"
		>
			<div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
				<div className="max-w-xl space-y-2">
					<h2 id="services-heading" className="text-h2">
						{heading}
					</h2>
					<p className="text-muted-foreground text-body-lg">{lead}</p>
				</div>
				<Button variant="secondary" asChild className="shrink-0">
					<Link to="/contact">{COPY.servicesCta}</Link>
				</Button>
			</div>
			<div className="border-foreground/10 -mx-(--frame-pad) grid border-t md:grid-cols-2">
				{SERVICES.map((service) => (
					<div
						key={service.title}
						className="border-foreground/10 flex flex-col gap-4 px-(--frame-pad) py-10 not-last:border-b md:not-first:border-l md:not-last:border-b-0 lg:px-8"
					>
						<h3 className="text-h3">{service.title}</h3>
						<div>
							<span className="text-h2">{service.price}</span>
							<span className="text-muted-foreground text-body-sm ml-1">
								{service.terms}
							</span>
						</div>
						<p className="text-body text-muted-foreground max-w-prose">
							{service.body}
						</p>
					</div>
				))}
			</div>
		</section>
	)
}
