import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { useEffect, useRef } from 'react'

import libraryDarkUrl from '../../assets/home/product/library-dark.webp?url'
import libraryLightUrl from '../../assets/home/product/library-light.webp?url'
import libraryPhoneDarkUrl from '../../assets/home/product/library-phone-dark.webp?url'
import libraryPhoneLightUrl from '../../assets/home/product/library-phone-light.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ScrollStory } from './scroll-story'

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

/** The screens stacked in each capture, one caption each. */
const SCREENS = COPY.screens.length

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
 * The dashboard's screens in their lit frame, the story's stage: the strip
 * slides to show screen `station` whole, and again after a resize changes a
 * screen's height. On a phone the window is held to about half the view, so
 * the caption under it stays in sight; a phone capture is taller than that,
 * and the window shows the top of each screen.
 */
const LibraryScreens = ({ station }: { station: number }) => {
	const windowRef = useRef<HTMLDivElement>(null)
	const stripRef = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const place = () => {
			const view = windowRef.current
			const strip = stripRef.current
			if (!view || !strip) return
			const offset = libraryScreenOffset(
				station,
				strip.offsetHeight,
				view.clientHeight
			)
			strip.style.transform = `translateY(${-offset}px)`
		}
		place()
		window.addEventListener('resize', place, { passive: true })
		return () => window.removeEventListener('resize', place)
	}, [station])

	return (
		<div className="ds-lit w-full rounded-3xl p-3 sm:p-10" data-reveal>
			<div
				ref={windowRef}
				className="ds-raised relative aspect-3/4 max-h-[55svh] w-full overflow-hidden rounded-2xl sm:aspect-16/10 sm:max-h-none"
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
	)
}

/**
 * One place for your 3D: the heading, then the dashboard as a scroll story
 * (`ScrollStory`), a viewport of scroll per screen: a project and its
 * folders, its team and their roles, one of its scenes, each with its own
 * caption fading in beside it, under it on a phone.
 */
export const LibraryBand = () => (
	<div className="flex flex-col gap-16">
		<div className="flex flex-col gap-6" data-reveal>
			<h2 id="library-heading" className="text-headline">
				{COPY.heading}
			</h2>
			<p className="text-muted-foreground text-body-lg max-w-measure">
				{COPY.body}
			</p>
		</div>
		<ScrollStory
			label={COPY.storyLabel}
			stage={(station) => <LibraryScreens station={station} />}
			captions={COPY.screens.map((screen) => (
				<div key={screen.eyebrow} className="max-w-measure flex flex-col gap-3">
					<span className="text-eyebrow text-muted-foreground">
						{screen.eyebrow}
					</span>
					<p className="text-h3">{screen.line}</p>
				</div>
			))}
		/>
	</div>
)
