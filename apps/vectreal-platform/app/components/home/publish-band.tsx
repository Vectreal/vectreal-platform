import { Button } from '@shared/components/ui/button'
import { cn } from '@shared/utils'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { exampleSceneById } from '../../lib/samples/example-scenes'
import { ProductPageSketch } from './product-page-sketch'

const COPY = HOME_PAGE_COPY.publish

type SavedView = keyof typeof COPY.views

/*
  The camera seen through two of the scene's saved cameras, each captured
  through the viewer from the example scene that holds it, so what the
  drawings swap between is what the scene settings produce.
*/
const VIEW_STILLS: Record<SavedView, string> = {
	telephoto: requirePreview('camera-fov-telephoto'),
	wide: requirePreview('camera-fov-wide')
}

function requirePreview(id: string): string {
	const example = exampleSceneById(id)
	if (!example) throw new Error(`Unknown example scene "${id}"`)
	return example.previewUrl
}

/** One scene as both pages' galleries show it: the stills share a cell and cross-fade. */
const Gallery = ({ view }: { view: SavedView }) => (
	<div className="absolute inset-0 grid">
		{(Object.keys(VIEW_STILLS) as SavedView[]).map((one) => (
			<img
				key={one}
				src={VIEW_STILLS[one]}
				alt=""
				loading="lazy"
				className={cn(
					'm-auto h-4/5 w-4/5 object-contain transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
					one === view ? 'opacity-100' : 'opacity-0'
				)}
			/>
		))}
	</div>
)

/**
 * Publish once, live everywhere: one scene in two pages, and one button that
 * changes it in both. A drawing, said as one in its caption: the button swaps
 * which saved camera the scene opens on, on this page, and publishes nothing.
 *
 * The text sits above the drawings so each page is drawn large enough to
 * read. On a phone the two pages stack with the button between them, so the
 * change is seen above and below the control that made it.
 */
export const PublishBand = () => {
	const [view, setView] = useState<SavedView>('telephoto')
	const republish = () =>
		setView((current) => (current === 'telephoto' ? 'wide' : 'telephoto'))

	return (
		<div className="flex flex-col gap-12">
			<div className="flex max-w-3xl flex-col gap-6" data-reveal>
				<h2 id="publish-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg">{COPY.body}</p>
			</div>

			<figure className="flex flex-col gap-4" data-reveal>
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="ds-raised overflow-hidden rounded-2xl">
						<ProductPageSketch
							address={COPY.pages.product}
							gallery={<Gallery view={view} />}
						/>
					</div>
					<div className="flex justify-center sm:order-last sm:col-span-2">
						<Button variant="secondary" onClick={republish}>
							<RefreshCw aria-hidden="true" />
							{COPY.republish}
						</Button>
					</div>
					<div className="ds-raised overflow-hidden rounded-2xl">
						<ProductPageSketch
							compact
							address={COPY.pages.campaign}
							gallery={<Gallery view={view} />}
						/>
					</div>
				</div>
				<figcaption className="text-muted-foreground text-body-sm">
					{COPY.caption}
				</figcaption>
				{/* Says what changed, for a reader who cannot see the pictures change. */}
				<p className="sr-only" aria-live="polite">
					{`${COPY.showing} ${COPY.views[view]}.`}
				</p>
			</figure>
		</div>
	)
}
