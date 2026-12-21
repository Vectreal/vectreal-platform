import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { useEffect, useRef, useState } from 'react'

import libraryDarkUrl from '../../assets/home/product/library-dark.webp?url'
import libraryLightUrl from '../../assets/home/product/library-light.webp?url'
import libraryPhoneDarkUrl from '../../assets/home/product/library-phone-dark.webp?url'
import libraryPhoneLightUrl from '../../assets/home/product/library-phone-light.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { prefersReducedMotion } from '../../lib/motion/motion-tokens'
import { useScrollStations } from './use-scroll-stations'

const COPY = HOME_PAGE_COPY.library

/*
  The dashboard as `scripts/capture-home-product-shots.ts` captured it: three
  screens stacked top to bottom (a project, its team, one of its scenes), one
  file per theme and per width, imported so each URL carries a hash of its
  content. A phone gets screens captured at a phone's width, so their labels
  read at that size.
*/
const SHOTS = [
	{
		light: libraryLightUrl,
		dark: libraryDarkUrl,
		width: 1200,
		height: 2250,
		// Wider than a phone, so `sm:` shows it and hides the phone's.
		className: 'hidden sm:block'
	},
	{
		light: libraryPhoneLightUrl,
		dark: libraryPhoneDarkUrl,
		width: 390,
		height: 2532,
		className: 'block sm:hidden'
	}
]

/** The screens stacked in each capture. */
const SCREENS = 3

/**
 * How far to move the strip to show screen `index`, from 0: its top, so a
 * window shorter than a screen (a phone's) still shows the start of the team
 * and of the scene. Never past the strip's end.
 */
export function libraryScreenOffset(
	index: number,
	stripHeight: number,
	windowHeight: number
): number {
	const screen = stripHeight / SCREENS
	return Math.min(index * screen, stripHeight - windowHeight)
}

/**
 * One place for your 3D: the dashboard, stepped by the page's scroll from a
 * project to its team to one of its scenes. The panel and the text stay in
 * view while a runway as tall as the steps passes (`useScrollStations`, as the
 * scene tour steps its cameras), and the panel only ever rests on a whole
 * screen: the strip slides from one to the next, never part way.
 *
 * Text first on a phone, the app beside it from a wide screen. Under reduced
 * motion there is no runway and the panel holds still on the project.
 */
export const LibraryBand = () => {
	const runwayRef = useRef<HTMLDivElement>(null)
	const stageRef = useRef<HTMLDivElement>(null)
	const windowRef = useRef<HTMLDivElement>(null)
	const stripRef = useRef<HTMLDivElement>(null)
	const [stepped, setStepped] = useState(false)
	useEffect(() => setStepped(!prefersReducedMotion()), [])

	const show = (index: number) => {
		const view = windowRef.current
		const strip = stripRef.current
		if (!view || !strip) return
		const offset = libraryScreenOffset(
			index,
			strip.offsetHeight,
			view.clientHeight
		)
		strip.style.transform = `translateY(${-offset}px)`
	}
	const station = useScrollStations({
		runwayRef,
		stageRef,
		stations: SCREENS,
		enabled: stepped,
		onStation: show
	})
	// A resize changes a screen's height, so the strip is placed again for the screen it is on.
	useEffect(() => {
		if (!stepped) return
		const onResize = () => show(Math.max(station.current, 0))
		window.addEventListener('resize', onResize, { passive: true })
		return () => window.removeEventListener('resize', onResize)
	}, [stepped, station])

	return (
		<div className="grid gap-10 lg:grid-cols-[11fr_9fr] lg:gap-16">
			<div
				className="lg:top-below-nav flex flex-col gap-6 self-start lg:sticky lg:order-2"
				data-reveal
			>
				<h2 id="library-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg max-w-measure">
					{COPY.body}
				</p>
			</div>

			{/* One screen's worth of scroll a step, plus the stage the last one stands on. */}
			<div
				ref={runwayRef}
				style={
					stepped ? { height: `calc(${SCREENS} * 50svh + 60svh)` } : undefined
				}
			>
				<div
					ref={stageRef}
					className="ds-lit top-below-nav sticky rounded-3xl p-4 sm:p-10"
					data-reveal
				>
					<div
						ref={windowRef}
						className="ds-raised relative aspect-3/4 overflow-hidden rounded-2xl sm:aspect-16/10"
					>
						<div
							ref={stripRef}
							className="transition-transform duration-(--duration-slow) ease-(--ease-out) will-change-transform motion-reduce:transition-none"
						>
							{SHOTS.map((shot) => (
								<div key={shot.width} className={shot.className}>
									<ProgressiveImage
										src={shot.light}
										alt={COPY.shotAlt}
										width={shot.width}
										height={shot.height}
										loading="lazy"
										className="block w-full dark:hidden"
									/>
									<ProgressiveImage
										src={shot.dark}
										alt={COPY.shotAlt}
										width={shot.width}
										height={shot.height}
										loading="lazy"
										className="hidden w-full dark:block"
									/>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
		</div>
	)
}
