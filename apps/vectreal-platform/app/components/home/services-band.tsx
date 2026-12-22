import { Button } from '@shared/components/ui/button'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { cn } from '@shared/utils'
import { ArrowRight, Box } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ExampleScene } from '../examples/example-scene'
import { ArrowLink } from './arrow-link'
import {
	fetchHomeTour,
	HomeSceneTour,
	TOUR_MOVE_MS,
	useHomeTour
} from './home-scene-tour'
import { ScrollStory } from './scroll-story'
import { TOUR_STILL_FABRICS, type TourFabric } from './tour-stills'
import { TOUR_STILLS, TourStillsStage } from './tour-stills-stage'

import type { PublishedEmbedScene } from '../../lib/domain/embed/published-embed-scene.server'

const COPY = HOME_PAGE_COPY.services
const STORY = COPY.story
const { own, clients } = COPY.doors

/** One station of the scene per step of the story. */
const STATIONS = STORY.steps.length

/** The step whose caption holds a phone's fabric control. */
const FABRIC_STEP = 1
/** The step whose caption offers a phone the scene itself. */
const LAST_STEP = STATIONS - 1

/**
 * A phone's live scene, asked for at the end of the story: the published one
 * to turn by hand, or the sample chair where none is configured.
 */
type Explored = 'asking' | 'sample' | PublishedEmbedScene

/**
 * We set it up with you: the heading, then a scroll section of the kind a
 * project builds (a product scene pinned while three steps of shop
 * typography take turns beside it, the PEX pattern), then the band's one
 * primary action.
 *
 * The story is a `ScrollStory`, as the library band's is: the scene pinned
 * while its three captions take turns over it, under it on a phone. The scene
 * is the published one `HOME_TOUR_SCENE` names, toured on a wide screen as
 * the page's one full-bleed break, to show the viewer at its best, drawn
 * right of center so the product stands clear of the captions. While
 * none is configured or it does not answer, the sample chair stands in, in
 * the page's column with the captions beside it: its one camera is centered,
 * so captions over it would cover the chair. The fabric is chosen in
 * the scene itself, with the viewer's own picker and its swatches cut from
 * each velvet: the chair's is on, and a configured scene shows its picker
 * as it was published.
 *
 * A phone scrolls through stills of the tour scene instead, one per station
 * in the chosen fabric, chosen in the fabric caption: a live scene there cost
 * a mid-range phone 821 KB and five seconds, and a press to load it broke the
 * story. The last caption offers the scene itself, to turn by hand.
 *
 * Talk to us is the brand button, as in the hero; the agencies' door is a
 * quiet text link under it.
 */
export const ServicesBand = () => {
	const scene = useHomeTour()
	const [unavailable, setUnavailable] = useState(false)
	const touring = scene !== null && !unavailable
	const [fabric, setFabric] = useState<TourFabric>(TOUR_STILL_FABRICS[0])
	const [explored, setExplored] = useState<Explored | null>(null)
	const explore = () => {
		setExplored('asking')
		fetchHomeTour()
			.then((found) => setExplored(found ?? 'sample'))
			.catch(() => setExplored('sample'))
	}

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
				bleed={touring}
				moveMs={touring ? TOUR_MOVE_MS : undefined}
				stage={(station) => (
					<>
						<div className="hidden w-full lg:flex lg:h-full lg:items-center lg:justify-center">
							{touring ? (
								<HomeSceneTour
									scene={scene}
									stations={STATIONS}
									station={station}
									label={COPY.tourLabel}
									onUnavailable={() => setUnavailable(true)}
									// Edge to edge: the scene is the page here, not a card on it.
									className="aspect-auto size-full max-h-none rounded-none shadow-none"
								/>
							) : (
								<ExampleScene
									id="sheen-chair-compressed"
									className="w-full"
									caption={HOME_PAGE_COPY.sample.caption}
									loadOnSight
									zoom={false}
								/>
							)}
						</div>
						<div className="w-full lg:hidden">
							{explored === null || explored === 'asking' ? (
								<TourStillsStage
									station={Math.min(station, TOUR_STILLS.length - 1)}
									fabric={fabric}
									label={COPY.tourLabel}
								/>
							) : explored === 'sample' ? (
								<ExampleScene
									id="sheen-chair-compressed"
									className="w-full"
									caption={HOME_PAGE_COPY.sample.caption}
									zoom={false}
								/>
							) : (
								<iframe
									src={explored.embedPath}
									title={explored.title ?? COPY.tourLabel}
									allow="fullscreen"
									className="ds-raised aspect-4/3 w-full rounded-2xl border-0"
								/>
							)}
						</div>
					</>
				)}
				captions={STORY.steps.map((one, index) => (
					<div key={one.title} className="max-w-measure flex flex-col gap-3">
						<span
							className={cn(
								'text-eyebrow',
								!touring && 'text-muted-foreground'
							)}
						>
							{one.eyebrow}
						</span>
						<h3 className="text-h3">{one.title}</h3>
						<p
							className={cn(
								'text-body-lg',
								touring ? 'text-foreground' : 'text-muted-foreground'
							)}
						>
							{one.body}
						</p>
						{index === FABRIC_STEP && explored === null && (
							<ToggleGroup
								type="single"
								aria-label={STORY.fabricLabel}
								value={fabric}
								onValueChange={(next) => {
									if (next) setFabric(next as TourFabric)
								}}
								className="mt-2 w-fit lg:hidden"
							>
								{TOUR_STILL_FABRICS.map((one) => (
									<ToggleGroupItem key={one} value={one} className="gap-2">
										<span
											aria-hidden="true"
											className="ring-foreground/20 size-4 shrink-0 rounded-full bg-size-[1000%] bg-position-[47%_26%] ring-1"
											// The fabric itself, cropped from the backrest in its first still, rather than a color that would average the velvet away.
											style={{ backgroundImage: `url(${TOUR_STILLS[0][one]})` }}
										/>
										{one}
									</ToggleGroupItem>
								))}
							</ToggleGroup>
						)}
						{index === LAST_STEP && explored === null && (
							<Button
								variant="secondary"
								onClick={explore}
								className="mt-2 w-fit lg:hidden"
							>
								<Box aria-hidden="true" />
								{STORY.explore}
							</Button>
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
