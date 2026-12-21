import { Button } from '@shared/components/ui/button'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { cn } from '@shared/utils'
import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ExampleScene } from '../examples/example-scene'
import { ArrowLink } from './arrow-link'
import { HomeSceneTour, useHomeTour } from './home-scene-tour'
import { stationRunwayHeight, useScrollStations } from './use-scroll-stations'

const COPY = HOME_PAGE_COPY.services
const STORY = COPY.story
const { own, clients } = COPY.doors

/** One station of the scene per step of the story. */
const STATIONS = STORY.steps.length

/** The step whose text holds the fabric control. */
const FABRIC_STEP = 1

/** The sample chair's fabrics, as its file names its variants: what the control offers until a configured scene names its own. */
const SAMPLE_FABRICS = ['Mango Velvet', 'Peacock Velvet']

/** Where the story steps with the scroll: a wide screen, as the tour. A phone reads the steps under the scene. */
const STORY_MEDIA = '(min-width: 64rem)'

/**
 * The sample chair as the story's stage, while no scene is configured or it
 * does not answer: pinned in a runway as tall as the tour's, so the steps
 * beside it follow the scroll the same way. It loads on sight on a wide
 * screen and keeps its press on a phone (`ExampleScene`).
 */
const SampleStage = ({
	fabric,
	onStation
}: {
	fabric: string
	onStation: (station: number) => void
}) => {
	const runwayRef = useRef<HTMLDivElement>(null)
	const stageRef = useRef<HTMLDivElement>(null)
	const [wide, setWide] = useState(false)
	useEffect(() => setWide(window.matchMedia(STORY_MEDIA).matches), [])
	useScrollStations({
		runwayRef,
		stageRef,
		stations: STATIONS,
		enabled: wide,
		onStation
	})

	return (
		<div
			ref={runwayRef}
			style={wide ? { height: stationRunwayHeight(STATIONS) } : undefined}
		>
			<div ref={stageRef} className="top-below-nav sticky">
				<ExampleScene
					id="sheen-chair-compressed"
					className=""
					caption={HOME_PAGE_COPY.sample.caption}
					loadOnSight
					zoom={false}
					variant={fabric}
				/>
			</div>
		</div>
	)
}

/**
 * We set it up with you: the heading, then a scroll section of the kind a
 * project builds (a product scene pinned while three steps of shop
 * typography pass beside it, the PEX pattern), then the band's one primary
 * action.
 *
 * The scene is the published one `HOME_TOUR_SCENE` names, toured by its saved
 * cameras on a wide screen. Everywhere else, and while none is configured or
 * it does not answer, the sample chair stands in. On a wide screen the step
 * the scroll has reached is in full ink and the others recede; a phone reads
 * them all, under the scene. The fabric step holds the page's own control,
 * the shared `ToggleGroup`, and the scene switches with it.
 *
 * Talk to us is the brand button, as in the hero; the agencies' door is a
 * quiet text link under it.
 */
export const ServicesBand = () => {
	const scene = useHomeTour()
	const [unavailable, setUnavailable] = useState(false)
	const touring = scene !== null && !unavailable
	const [step, setStep] = useState(0)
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

			<div className="grid gap-10 lg:grid-cols-[11fr_9fr] lg:gap-16">
				{touring ? (
					<HomeSceneTour
						scene={scene}
						stations={STATIONS}
						label={COPY.tourLabel}
						onStation={setStep}
						onUnavailable={() => setUnavailable(true)}
						variant={fabrics.length > 1 ? fabric : undefined}
						onVariants={(names) => {
							setFabrics(names)
							if (names[0]) setFabric(names[0])
						}}
					/>
				) : (
					<SampleStage fabric={fabric} onStation={setStep} />
				)}

				<ol aria-label={STORY.label} className="flex flex-col gap-12 lg:gap-0">
					{STORY.steps.map((one, index) => (
						<li
							key={one.title}
							aria-current={index === step ? 'step' : undefined}
							className={cn(
								'max-w-measure flex flex-col gap-3 transition-opacity duration-(--duration-slow) motion-reduce:transition-none lg:min-h-[70svh]',
								index !== step && 'lg:opacity-40'
							)}
						>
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
						</li>
					))}
				</ol>
			</div>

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
