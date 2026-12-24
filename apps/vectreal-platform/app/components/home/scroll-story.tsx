import { cn } from '@shared/utils'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { prefersReducedMotion } from '../../lib/motion/motion-tokens'
import { StorySteps } from './story-steps'
import { useScrollStations } from './use-scroll-stations'

/** One step of a story: its name among the steps, and what it says. */
export interface StoryStep {
	name: string
	caption: ReactNode
}

/**
 * A scroll story: media pinned under the nav while the page scrolls about
 * one viewport per station, and one caption per station beside it (under it
 * on a phone) that fades in as its station arrives and out as it leaves. The
 * media is told which station the scroll has reached and shows it whole, so
 * the story only ever rests on a station (`useScrollStations`).
 *
 * Under the caption stand the story's steps by name (`StorySteps`), in the
 * same place whichever caption is on show, so a reader can press on through
 * the story and out of it below.
 *
 * The home page's library band and its chair story are both this. A caption
 * not on show is inert, so a control inside one is reachable only while it
 * can be seen. Under reduced motion nothing is pinned: the media shows the
 * first station and every caption is listed.
 *
 * `bleed` makes the story a break in the page on a wide screen: the media
 * runs edge to edge and the full height of the window, behind the nav and
 * over the sheet's rules, and scrolls in and out as one solid block. The
 * captions sit over its left side in a narrow column lined up with the page's
 * own, so the media keeps what it shows to the right of them. The block holds
 * the light scheme in either theme, for media lit on a light backdrop. A phone
 * keeps the stacked story.
 */
export function ScrollStory({
	label,
	stage,
	steps,
	onStation,
	wideStage = false,
	bleed = false,
	moveMs
}: {
	/** Names the story for assistive tech. */
	label: string
	/** The pinned media, for the station the scroll has reached. */
	stage: (station: number) => ReactNode
	/** One step per station, in order. */
	steps: readonly StoryStep[]
	onStation?: (station: number) => void
	/** Gives the media two thirds of a wide screen, for media whose detail has to read. */
	wideStage?: boolean
	/** Runs the media edge to edge on a wide screen, with the captions over it. */
	bleed?: boolean
	/**
	 * How long the media takes to move between stations. A caption then leaves
	 * as the media sets off and the next arrives as it settles, one move
	 * rather than two; without it they cross-fade at once.
	 */
	moveMs?: number
}) {
	const stations = steps.length
	const runwayRef = useRef<HTMLDivElement>(null)
	const pinRef = useRef<HTMLDivElement>(null)
	const endRef = useRef<HTMLDivElement>(null)
	const [moving, setMoving] = useState(false)
	useEffect(() => setMoving(!prefersReducedMotion()), [])
	const [station, setStation] = useState(0)
	const scrollToStation = useScrollStations({
		runwayRef,
		stageRef: pinRef,
		stations,
		enabled: moving,
		onStation: (next) => {
			setStation(next)
			onStation?.(next)
		}
	})
	const goTo = (next: number) => {
		if (next < stations) return scrollToStation(next)
		// Focus goes along, so a reader by keyboard or screen reader goes on from below the story.
		endRef.current?.focus({ preventScroll: true })
		endRef.current?.scrollIntoView({ behavior: 'smooth' })
	}

	return (
		<div
			ref={runwayRef}
			role="group"
			aria-label={label}
			className="relative"
			// The pinned view's travel is a viewport per station: the runway is one more, for the view itself.
			style={moving ? { height: `calc(${stations + 1} * 100svh)` } : undefined}
		>
			<div
				ref={pinRef}
				className={cn(
					'grid gap-8 lg:items-center lg:gap-16',
					moving && bleed
						? // Out of the sheet's column to the window's edges; the sheet clips nothing a window shows.
							'lg:ml-[calc(50%-50vw)] lg:w-screen lg:grid-cols-1'
						: wideStage
							? 'lg:grid-cols-[2fr_1fr]'
							: 'lg:grid-cols-[11fr_9fr]',
					moving &&
						'top-below-nav sticky h-[calc(100svh-var(--spacing-below-nav))] grid-rows-[minmax(0,1fr)_auto] py-4 lg:grid-rows-[minmax(0,1fr)]',
					moving &&
						bleed &&
						'light bg-muted text-foreground lg:top-0 lg:h-svh lg:py-0'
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
				<div
					className={cn(
						'flex flex-col gap-3',
						moving &&
							bleed &&
							// Over the media, lined up with the sheet's column; only what it holds takes presses.
							// Below xl it stands higher, clear of media that runs in under it.
							'xl:pt-below-nav lg:pointer-events-none lg:z-10 lg:ml-[calc(var(--frame-x)+var(--frame-pad))] lg:w-84 lg:[grid-area:1/1] lg:*:pointer-events-auto'
					)}
				>
					<ol className={moving ? 'grid' : 'flex flex-col gap-10'}>
						{steps.map(({ name, caption }, index) => {
							const shown = !moving || index === station
							return (
								<li
									key={name}
									inert={!shown}
									className={cn(
										moving &&
											'transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
										// A list item is muted by default, which falls short of AA on a studio backdrop.
										moving && bleed && 'lg:text-foreground',
										!shown && 'opacity-0'
									)}
									style={
										moveMs
											? {
													transitionDuration: `${moveMs / 3}ms`,
													transitionDelay: shown ? `${moveMs / 2}ms` : '0ms'
												}
											: undefined
									}
								>
									{caption}
								</li>
							)
						})}
					</ol>
					{moving && (
						<StorySteps
							names={steps.map(({ name }) => name)}
							station={station}
							onGoTo={goTo}
						/>
					)}
				</div>
			</div>
			<div
				ref={endRef}
				tabIndex={-1}
				// At the runway's end; in the flow it would follow the pinned view, at the start.
				className={cn(
					'scroll-mt-below-nav absolute inset-x-0 bottom-0 outline-none',
					// A bleed story fills the window up to its end, so its end goes behind the scrolled nav, 52px tall, or a strip of the media stays under it.
					bleed && 'lg:scroll-mt-12'
				)}
			/>
		</div>
	)
}
