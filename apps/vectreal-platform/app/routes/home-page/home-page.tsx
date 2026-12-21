import { ExampleScene } from '../../components/examples/example-scene'
import { ClosingLines } from '../../components/home/closing-lines'
import { FormatStrip } from '../../components/home/format-strip'
import { HeroSheet } from '../../components/home/hero/hero-sheet'
import { LibraryBand } from '../../components/home/library-band'
import { PublishBand } from '../../components/home/publish-band'
import { ServicesBand } from '../../components/home/services-band'
import { Band, SheetFrame } from '../../components/layout-components'
import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { buildPageMeta } from '../../lib/seo'
import { PUBLIC_SEO_PAGES } from '../../lib/seo-registry'
import { Route } from './+types/home-page'

export function meta(_: Route.MetaArgs) {
	// The Organization node this used to pass is rendered across the public site
	// from `nav-layout` now, and was discarded here in any case.
	return buildPageMeta(PUBLIC_SEO_PAGES.home)
}

/*
  The hero runs edge to edge; below it one sheet frame holds the page, each
  section a band inside its rules, in the order a buyer asks: where the 3D
  lives, and right under it whether their files work (the converters, for the
  formats the library names); how it reaches their pages, who sets it up, what
  it looks like, and what it costs. Body copy keeps the reading measure
  (`max-w-measure`) in every band.
*/
const HomePage = () => (
	<main>
		<HeroSheet />

		<SheetFrame spacious>
			<Band aria-labelledby="library-heading">
				<LibraryBand />
			</Band>

			<Band aria-labelledby="converter-heading" flush>
				<FormatStrip />
			</Band>

			<Band aria-labelledby="publish-heading">
				<PublishBand />
			</Band>

			<Band aria-labelledby="services-heading">
				<ServicesBand />
			</Band>

			<Band aria-label={HOME_PAGE_COPY.sample.label}>
				{/* At a reading width rather than the frame's, and live on sight: the scene is the section. */}
				<div className="mx-auto max-w-4xl" data-reveal>
					<ExampleScene
						id="sheen-chair-compressed"
						className=""
						caption={HOME_PAGE_COPY.sample.caption}
						loadOnSight
						zoom={false}
					/>
				</div>
			</Band>

			<Band aria-label={HOME_PAGE_COPY.closingLabel} flush="both">
				<ClosingLines />
			</Band>
		</SheetFrame>
	</main>
)

export default HomePage
