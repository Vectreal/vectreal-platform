import { cn } from '@shared/utils'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { prefersReducedMotion } from '../../lib/motion/motion-tokens'
import { useScrollStations } from './use-scroll-stations'

/**
 * A scroll story: media pinned under the nav while the page scrolls about
 * one viewport per station, and one caption per station beside it (under it
 * on a phone) that fades in as its station arrives and out as it leaves. The
 * media is told which station the scroll has reached and shows it whole, so
 * the story only ever rests on a station (`useScrollStations`).
 *
 * The home page's library band and its chair story are both this. A caption
 * not on show is inert, so a control inside one is reachable only while it
 * can be seen. Under reduced motion nothing is pinned: the media shows the
 * first station and every caption is listed.
 *
 * `bleed` makes the story a break in the page on a wide screen: the media
 * runs edge to edge, the full height under the nav, over the sheet's rules,
 * and the captions sit over its left side on a scrim of the page, lined up
 * with the page's own column. The story fades in from the page as it pins and
 * out as it leaves, so the break has no hard edge. A phone keeps the stacked
 * story.
 */
export function ScrollStory({
	label,
	stage,
	captions,
	onStation,
	wideStage = false,
	bleed = false
}: {
	/** Names the story for assistive tech. */
	label: string
	/** The pinned media, for the station the scroll has reached. */
	stage: (station: number) => ReactNode
	/** One caption per station, in order. */
	captions: readonly ReactNode[]
	onStation?: (station: number) => void
	/** Gives the media two thirds of a wide screen, for media whose detail has to read. */
	wideStage?: boolean
	/** Runs the media edge to edge on a wide screen, with the captions over it. */
	bleed?: boolean
}) {
	const stations = captions.length
	const runwayRef = useRef<HTMLDivElement>(null)
	const pinRef = useRef<HTMLDivElement>(null)
	const [moving, setMoving] = useState(false)
	useEffect(() => setMoving(!prefersReducedMotion()), [])
	const [station, setStation] = useState(0)
	useScrollStations({
		runwayRef,
		stageRef: pinRef,
		stations,
		enabled: moving,
		fade: bleed,
		onStation: (next) => {
			setStation(next)
			onStation?.(next)
		}
	})

	return (
		<div
			ref={runwayRef}
			role="group"
			aria-label={label}
			// The pinned view's travel is a viewport per station: the runway is one more, for the view itself.
			style={moving ? { height: `calc(${stations + 1} * 100svh)` } : undefined}
		>
			<div
				ref={pinRef}
				className={cn(
					'grid gap-8 lg:items-center lg:gap-16',
					moving && bleed
						? // Out of the sheet's column to the window's edges; the sheet clips nothing a window shows.
							'lg:ml-[calc(50%-50vw)] lg:w-screen lg:grid-cols-1 lg:py-0'
						: wideStage
							? 'lg:grid-cols-[2fr_1fr]'
							: 'lg:grid-cols-[11fr_9fr]',
					moving &&
						'top-below-nav sticky h-[calc(100svh-var(--spacing-below-nav))] grid-rows-[minmax(0,1fr)_auto] py-4 lg:grid-rows-[minmax(0,1fr)]'
				)}
			>
				<div
					className={cn(
						'flex min-h-0 items-center justify-center',
						moving && bleed && 'lg:size-full lg:[grid-area:1/1]'
					)}
				>
					{stage(station)}
				</div>
				{moving && bleed && (
					<div
						aria-hidden="true"
						className="from-background via-background/70 pointer-events-none hidden w-1/2 bg-linear-to-r to-transparent [grid-area:1/1] lg:z-1 lg:block lg:h-full"
					/>
				)}
				<ol
					className={cn(
						moving ? 'grid' : 'flex flex-col gap-10',
						moving &&
							bleed &&
							// Over the media, lined up with the sheet's column; only a caption takes presses.
							'lg:pointer-events-none lg:z-10 lg:max-w-[calc(var(--frame-x)+var(--frame-pad)+var(--container-measure))] lg:pl-[calc(var(--frame-x)+var(--frame-pad))] lg:[grid-area:1/1] lg:*:pointer-events-auto'
					)}
				>
					{captions.map((caption, index) => {
						const shown = !moving || index === station
						return (
							<li
								key={index}
								aria-current={moving && shown ? 'step' : undefined}
								inert={!shown}
								className={cn(
									moving &&
										'transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
									!shown && 'opacity-0'
								)}
							>
								{caption}
							</li>
						)
					})}
				</ol>
			</div>
		</div>
	)
}
