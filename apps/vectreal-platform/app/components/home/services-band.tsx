import { Button } from '@shared/components/ui/button'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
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

/** The step whose text holds the fabric control. */
const FABRIC_STEP = 1

/** The sample chair's fabrics, as its file names its variants: what the control offers until a configured scene names its own. */
const SAMPLE_FABRICS = ['Mango Velvet', 'Peacock Velvet']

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
 * it does not answer, the sample chair stands in. The fabric caption holds
 * the page's own control, the shared `ToggleGroup`, and the scene switches
 * with it.
 *
 * Talk to us is the brand button, as in the hero; the agencies' door is a
 * quiet text link under it.
 */
export const ServicesBand = () => {
	const scene = useHomeTour()
	const [unavailable, setUnavailable] = useState(false)
	const touring = scene !== null && !unavailable
	const [fabrics, setFabrics] = useState(SAMPLE_FABRICS)
	const [fabric, setFabric] = useState(SAMPLE_FABRICS[0])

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
							variant={fabrics.length > 1 ? fabric : undefined}
							onVariants={(names) => {
								setFabrics(names)
								if (names[0]) setFabric(names[0])
							}}
						/>
					) : (
						<ExampleScene
							id="sheen-chair-compressed"
							className="w-full"
							caption={HOME_PAGE_COPY.sample.caption}
							loadOnSight
							zoom={false}
							variant={fabric}
						/>
					)
				}
				captions={STORY.steps.map((one, index) => (
					<div key={one.title} className="max-w-measure flex flex-col gap-3">
						<span className="text-eyebrow text-muted-foreground">
							{one.eyebrow}
						</span>
						<h3 className="text-h3">{one.title}</h3>
						<p className="text-muted-foreground text-body-lg">{one.body}</p>
						{index === FABRIC_STEP && fabrics.length > 1 && (
							<ToggleGroup
								type="single"
								aria-label={STORY.fabricLabel}
								value={fabric}
								onValueChange={(next) => {
									if (next) setFabric(next)
								}}
								className="mt-2 w-fit"
							>
								{fabrics.map((name) => (
									<ToggleGroupItem key={name} value={name}>
										{name}
									</ToggleGroupItem>
								))}
							</ToggleGroup>
						)}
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
