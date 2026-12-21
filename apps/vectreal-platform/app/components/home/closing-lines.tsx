import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ArrowLink } from './arrow-link'

/*
  Pricing and the developers' door, each one sentence and a link rather than
  a section: the plans live on /pricing and the packages on the docs.
*/
const LINES = [
	{ ...HOME_PAGE_COPY.pricing, to: '/pricing' },
	{ ...HOME_PAGE_COPY.developers, to: '/docs' }
] as const

/** The page's last word before the converters: two ruled lines, each with its link. */
export const ClosingLines = () => (
	<ul className="divide-border divide-y" data-reveal>
		{LINES.map((line) => (
			<li
				key={line.to}
				className="flex flex-col gap-3 py-8 first:pt-0 last:pb-0 md:flex-row md:items-baseline md:justify-between md:gap-10"
			>
				<p className="text-h3">{line.line}</p>
				<ArrowLink to={line.to} className="text-foreground shrink-0">
					{line.cta}
				</ArrowLink>
			</li>
		))}
	</ul>
)
