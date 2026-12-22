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
 */
export function ScrollStory({
	label,
	stage,
	captions,
	onStation,
	wideStage = false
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
					wideStage ? 'lg:grid-cols-[2fr_1fr]' : 'lg:grid-cols-[11fr_9fr]',
					moving &&
						'top-below-nav sticky h-[calc(100svh-var(--spacing-below-nav))] grid-rows-[minmax(0,1fr)_auto] py-4 lg:grid-rows-[minmax(0,1fr)]'
				)}
			>
				<div className="flex min-h-0 items-center justify-center">
					{stage(station)}
				</div>
				<ol className={moving ? 'grid' : 'flex flex-col gap-10'}>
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
