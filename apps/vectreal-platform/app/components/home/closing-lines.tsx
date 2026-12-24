import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'

import { HOME_PAGE_COPY } from '../../constants/product-copy'

/*
  Pricing and the developers' door, each one sentence and a link rather than
  a section: the plans live on /pricing and the packages on the docs.
*/
const LINES = [
	{ ...HOME_PAGE_COPY.pricing, to: '/pricing' },
	{ ...HOME_PAGE_COPY.developers, to: '/docs' }
] as const

/**
 * The page's last word: one ruled row of two cells, side by side from a wide
 * screen and stacked on a phone, in a band that is that row alone
 * (`flush="both"`), so the cells run from rule to rule like the format strip's.
 * Each whole cell is its link, and its fill lifts on hover the way the
 * format strip's cells do.
 */
export const ClosingLines = () => (
	<ul className="-mx-(--frame-pad) grid md:grid-cols-2" data-reveal>
		{LINES.map((line) => (
			<li
				key={line.to}
				className="border-foreground/10 not-first:border-t md:not-first:border-t-0 md:not-first:border-l"
			>
				<Link
					to={line.to}
					className="group hover:bg-foreground/3 flex h-full flex-col justify-between gap-8 px-(--frame-pad) py-16 transition-colors duration-(--duration-base) lg:py-24"
				>
					<span className="text-h3">{line.line}</span>
					<span className="text-body-sm inline-flex items-center gap-1 underline-offset-4 group-hover:underline">
						{line.cta}
						<ArrowRight className="size-3.5" aria-hidden="true" />
					</span>
				</Link>
			</li>
		))}
	</ul>
)
