import { Button } from '@shared/components/ui/button'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import {
	CampaignPageSketch,
	FABRICS,
	ProductPageSketch,
	type Fabric
} from './product-page-sketch'

const COPY = HOME_PAGE_COPY.publish

/** The fabric after `fabric`, in the scene's order. */
const nextFabric = (fabric: Fabric) =>
	FABRICS[(FABRICS.indexOf(fabric) + 1) % FABRICS.length]

/**
 * Publish once, live everywhere: one scene in two pages of a sample store,
 * and one button that changes it in both. A drawing, said as one in its
 * caption, that publishes nothing.
 *
 * Two kinds of change, as a real store has them: the product page's
 * swatches are the shopper's, and switch the fabric on that page only;
 * Republish is the store's, and changes the fabric the scene opens on, so
 * both pages follow and the product page drops the shopper's pick.
 *
 * The product page is drawn large and the campaign page beside it smaller,
 * so the page a shopper buys from reads at full size. On a phone the two
 * stack with the button between them, so the change is seen above and
 * below the control that made it.
 */
export const PublishBand = () => {
	const [published, setPublished] = useState<Fabric>('mango')
	const [picked, setPicked] = useState<Fabric | null>(null)
	const republish = () => {
		setPublished(nextFabric(published))
		setPicked(null)
	}

	return (
		<div className="flex flex-col gap-12">
			<div className="flex flex-col gap-6" data-reveal>
				<h2 id="publish-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg max-w-measure">
					{COPY.body}
				</p>
			</div>

			<figure className="flex flex-col gap-4" data-reveal>
				<div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
					<div className="ds-raised overflow-hidden rounded-2xl">
						<ProductPageSketch
							fabric={picked ?? published}
							onFabric={setPicked}
						/>
					</div>
					<div className="flex justify-center lg:order-last lg:col-span-2">
						<Button variant="secondary" onClick={republish}>
							<RefreshCw aria-hidden="true" />
							{COPY.republish}
						</Button>
					</div>
					<div className="ds-raised overflow-hidden rounded-2xl">
						<CampaignPageSketch fabric={published} />
					</div>
				</div>
				<figcaption className="text-muted-foreground text-body-sm max-w-measure">
					{COPY.caption}
				</figcaption>
				{/* Says what a republish changed, for a reader who cannot see the pictures change. */}
				<p className="sr-only" aria-live="polite">
					{`${COPY.showing} ${COPY.fabrics[published]}.`}
				</p>
			</figure>
		</div>
	)
}
