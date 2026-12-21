import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { useEffect, useRef } from 'react'

import libraryDarkUrl from '../../assets/home/product/library-dark.webp?url'
import libraryLightUrl from '../../assets/home/product/library-light.webp?url'
import libraryPhoneDarkUrl from '../../assets/home/product/library-phone-dark.webp?url'
import libraryPhoneLightUrl from '../../assets/home/product/library-phone-light.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { prefersReducedMotion } from '../../lib/motion/motion-tokens'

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

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/**
 * How far down its screens the band has panned, from the project (0) to the
 * scene (1), for where the panel's middle is in its pass up the screen: from
 * three quarters down to a quarter down, the stretch where the reader is
 * looking at it. Each leg eases in and out, so the pan rests on each screen
 * and moves between them, rather than stopping on a seam.
 */
export function libraryPanProgress(
	panelTop: number,
	panelHeight: number,
	viewportHeight: number
): number {
	const middle = panelTop + panelHeight / 2
	const pass = clamp01(
		(0.75 * viewportHeight - middle) / (0.5 * viewportHeight)
	)
	const legs = SCREENS - 1
	const leg = Math.min(legs - 1, Math.floor(pass * legs))
	const along = pass * legs - leg
	return (leg + along * along * (3 - 2 * along)) / legs
}

/**
 * How far to move the strip for `progress`: a rest at each screen's top, so a
 * window shorter than a screen (a phone's) still rests on the start of the
 * team and of the scene. Never past the strip's end.
 */
export function libraryPanOffset(
	progress: number,
	stripHeight: number,
	windowHeight: number
): number {
	const screen = stripHeight / SCREENS
	return Math.min(progress * (SCREENS - 1) * screen, stripHeight - windowHeight)
}

/**
 * One place for your 3D: the dashboard, panned by the page's scroll from a
 * project down to one of its scenes. Text first on a phone, the app beside it
 * from a wide screen. Under reduced motion it holds still on the project.
 */
export const LibraryBand = () => {
	const windowRef = useRef<HTMLDivElement>(null)
	const stripRef = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const view = windowRef.current
		const strip = stripRef.current
		if (!view || !strip || prefersReducedMotion()) return
		let frame = 0
		const follow = () => {
			frame = 0
			const box = view.getBoundingClientRect()
			const progress = libraryPanProgress(
				box.top,
				box.height,
				window.innerHeight
			)
			const offset = libraryPanOffset(
				progress,
				strip.offsetHeight,
				view.clientHeight
			)
			strip.style.transform = `translateY(${-offset}px)`
		}
		const onScroll = () => {
			frame ||= requestAnimationFrame(follow)
		}
		window.addEventListener('scroll', onScroll, { passive: true })
		window.addEventListener('resize', onScroll, { passive: true })
		follow()
		return () => {
			window.removeEventListener('scroll', onScroll)
			window.removeEventListener('resize', onScroll)
			cancelAnimationFrame(frame)
		}
	}, [])

	return (
		<div className="grid gap-10 lg:grid-cols-[11fr_9fr] lg:items-center lg:gap-16">
			<div className="flex flex-col gap-6 lg:order-2" data-reveal>
				<h2 id="library-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg">{COPY.body}</p>
			</div>

			<div className="ds-lit rounded-3xl p-4 sm:p-10" data-reveal>
				<div
					ref={windowRef}
					className="ds-raised relative aspect-3/4 overflow-hidden rounded-2xl sm:aspect-16/10"
				>
					<div ref={stripRef} className="will-change-transform">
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
	)
}
