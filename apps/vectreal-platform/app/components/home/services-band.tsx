import { useState } from 'react'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { requireSampleModel } from '../../lib/samples/sample-models'
import { ArrowLink } from './arrow-link'
import { HomeSceneTour, useHomeTour } from './home-scene-tour'

const COPY = HOME_PAGE_COPY.services

/** How many of the toured scene's saved cameras the scroll walks through. */
const TOUR_STATIONS = 3

const STILL = requireSampleModel('toy-car')

/**
 * What we build with you: a scene toured by scrolling, the kind of section a
 * project builds, beside the two ways in.
 *
 * The tour is the published scene `HOME_TOUR_SCENE` names, and runs only on a
 * wide screen without reduced motion. Everywhere else, and while no scene is
 * configured or it does not answer, the band shows a sample model's still,
 * which is also what the prerendered page holds.
 */
export const ServicesBand = () => {
	const scene = useHomeTour()
	const [unavailable, setUnavailable] = useState(false)
	const touring = scene !== null && !unavailable

	return (
		<div className="grid gap-10 lg:grid-cols-[11fr_9fr] lg:gap-16">
			<div
				className="lg:top-below-nav flex flex-col gap-6 self-start lg:sticky lg:order-2"
				data-reveal
			>
				<h2 id="services-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg">{COPY.body}</p>
				<ul className="flex flex-col gap-3">
					{Object.values(COPY.doors).map((door) => (
						<li
							key={door.to}
							className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
						>
							<span className="text-body">{door.label}</span>
							<ArrowLink to={door.to} className="text-foreground">
								{door.cta}
							</ArrowLink>
						</li>
					))}
				</ul>
			</div>

			{touring ? (
				<HomeSceneTour
					scene={scene}
					stations={TOUR_STATIONS}
					label={COPY.tourLabel}
					onUnavailable={() => setUnavailable(true)}
				/>
			) : (
				<div className="ds-sunken flex aspect-4/3 items-center justify-center overflow-hidden rounded-2xl">
					<img
						src={STILL.previewUrl}
						alt={COPY.stillAlt}
						loading="lazy"
						className="h-3/4 w-3/4 object-contain"
					/>
				</div>
			)}
		</div>
	)
}
