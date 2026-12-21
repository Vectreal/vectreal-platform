import { Button } from '@shared/components/ui/button'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ExampleScene } from '../examples/example-scene'
import { ArrowLink } from './arrow-link'
import { HomeSceneTour, useHomeTour } from './home-scene-tour'
import { ScrollStory } from './scroll-story'

const COPY = HOME_PAGE_COPY.services
const STORY = COPY.story
const { own, clients } = COPY.doors

/** One station of the scene per step of the story. */
const STATIONS = STORY.steps.length

/**
 * We set it up with you: the heading, then a scroll section of the kind a
 * project builds (a product scene pinned while three steps of shop
 * typography take turns beside it, the PEX pattern), then the band's one
 * primary action.
 *
 * The story is a `ScrollStory`, as the library band's is: the scene pinned
 * while its three captions fade in turn beside it, under it on a phone. The
 * scene is the published one `HOME_TOUR_SCENE` names, toured by its saved
 * cameras on a wide screen; everywhere else, and while none is configured or
 * it does not answer, the sample chair stands in. The fabric is chosen in
 * the scene itself, with the viewer's own picker and its swatches cut from
 * each velvet: the chair's is on, and a configured scene shows its picker
 * as it was published.
 *
 * Talk to us is the brand button, as in the hero; the agencies' door is a
 * quiet text link under it.
 */
export const ServicesBand = () => {
	const scene = useHomeTour()
	const [unavailable, setUnavailable] = useState(false)
	const touring = scene !== null && !unavailable

	return (
		<div className="flex flex-col gap-16">
			<div className="flex flex-col gap-6" data-reveal>
				<h2 id="services-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg max-w-measure">
					{COPY.body}
				</p>
			</div>

			<ScrollStory
				label={STORY.label}
				stage={(station) =>
					touring ? (
						<HomeSceneTour
							scene={scene}
							stations={STATIONS}
							station={station}
							label={COPY.tourLabel}
							onUnavailable={() => setUnavailable(true)}
						/>
					) : (
						<ExampleScene
							id="sheen-chair-compressed"
							className="w-full"
							caption={HOME_PAGE_COPY.sample.caption}
							loadOnSight
							zoom={false}
						/>
					)
				}
				captions={STORY.steps.map((one) => (
					<div key={one.title} className="max-w-measure flex flex-col gap-3">
						<span className="text-eyebrow text-muted-foreground">
							{one.eyebrow}
						</span>
						<h3 className="text-h3">{one.title}</h3>
						<p className="text-muted-foreground text-body-lg">{one.body}</p>
					</div>
				))}
			/>

			<div className="flex flex-col gap-5" data-reveal>
				<div className="flex flex-col items-start gap-3">
					<span className="text-muted-foreground text-body-sm">
						{own.label}
					</span>
					<Button
						variant="brand"
						asChild
						size="lg"
						className="tap-target relative"
					>
						<Link to={own.to}>
							{own.cta}
							<ArrowRight aria-hidden="true" />
						</Link>
					</Button>
				</div>
				<p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
					<span className="text-muted-foreground text-body-sm">
						{clients.label}
					</span>
					<ArrowLink to={clients.to} className="text-foreground">
						{clients.cta}
					</ArrowLink>
				</p>
			</div>
		</div>
	)
}
