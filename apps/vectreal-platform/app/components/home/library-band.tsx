import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { cn } from '@shared/utils'

import projectsDesktopDarkUrl from '../../assets/home/product/library-projects-desktop-dark.webp?url'
import projectsDesktopLightUrl from '../../assets/home/product/library-projects-desktop-light.webp?url'
import projectsPhoneDarkUrl from '../../assets/home/product/library-projects-phone-dark.webp?url'
import projectsPhoneLightUrl from '../../assets/home/product/library-projects-phone-light.webp?url'
import sceneDesktopDarkUrl from '../../assets/home/product/library-scene-desktop-dark.webp?url'
import sceneDesktopLightUrl from '../../assets/home/product/library-scene-desktop-light.webp?url'
import scenePhoneDarkUrl from '../../assets/home/product/library-scene-phone-dark.webp?url'
import scenePhoneLightUrl from '../../assets/home/product/library-scene-phone-light.webp?url'
import teamDesktopDarkUrl from '../../assets/home/product/library-team-desktop-dark.webp?url'
import teamDesktopLightUrl from '../../assets/home/product/library-team-desktop-light.webp?url'
import teamPhoneDarkUrl from '../../assets/home/product/library-team-phone-dark.webp?url'
import teamPhoneLightUrl from '../../assets/home/product/library-team-phone-light.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ScrollStory } from './scroll-story'

const COPY = HOME_PAGE_COPY.library

interface Shot {
	light: string
	dark: string
	width: number
	height: number
}

/*
  The dashboard as `scripts/capture-home-product-shots.ts` cut it: one frame
  per caption, cut to what that caption names, per theme and per width,
  imported so each URL carries a hash of its content. A phone gets frames
  captured at a phone's width, so their labels read at that size.
*/
export const LIBRARY_FRAMES: readonly { desktop: Shot; phone: Shot }[] = [
	{
		desktop: {
			light: projectsDesktopLightUrl,
			dark: projectsDesktopDarkUrl,
			width: 2016,
			height: 1190
		},
		phone: {
			light: projectsPhoneLightUrl,
			dark: projectsPhoneDarkUrl,
			width: 860,
			height: 1276
		}
	},
	{
		desktop: {
			light: teamDesktopLightUrl,
			dark: teamDesktopDarkUrl,
			width: 2032,
			height: 946
		},
		phone: {
			light: teamPhoneLightUrl,
			dark: teamPhoneDarkUrl,
			width: 860,
			height: 1418
		}
	},
	{
		desktop: {
			light: sceneDesktopLightUrl,
			dark: sceneDesktopDarkUrl,
			width: 2032,
			height: 1880
		},
		phone: {
			light: scenePhoneLightUrl,
			dark: scenePhoneDarkUrl,
			width: 860,
			height: 2120
		}
	}
]

/** One frame in one width, a picture per theme. */
const FrameShot = ({
	shot,
	alt,
	className,
	fit
}: {
	shot: Shot
	alt: string
	className: string
	fit: 'contain' | 'cover'
}) => (
	<>
		<ProgressiveImage
			src={shot.light}
			alt={alt}
			width={shot.width}
			height={shot.height}
			loading="lazy"
			fit={fit}
			className={cn(className, 'dark:hidden')}
		/>
		<ProgressiveImage
			src={shot.dark}
			alt={alt}
			width={shot.width}
			height={shot.height}
			loading="lazy"
			fit={fit}
			className={cn(className, 'hidden dark:block')}
		/>
	</>
)

/**
 * The dashboard's frames in their lit frame, the story's stage: the frame of
 * the station the scroll has reached shows, and the others fade out under it.
 * A wide screen shows each frame whole. A phone holds the window to about
 * half the view, so the caption under it stays in sight, and shows the top of
 * each frame, where what its caption names begins.
 */
export const LibraryFrames = ({ station }: { station: number }) => (
	<div className="ds-lit w-full rounded-3xl p-3 sm:p-4" data-reveal>
		<div className="grid aspect-3/4 max-h-[55svh] w-full grid-cols-1 grid-rows-1 sm:aspect-16/10 sm:max-h-none">
			{LIBRARY_FRAMES.map((frame, index) => {
				const shown = index === station
				return (
					<div
						key={frame.desktop.light}
						aria-hidden={!shown}
						className={cn(
							'min-h-0 transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
							!shown && 'opacity-0'
						)}
					>
						<div className="hidden size-full sm:block">
							<FrameShot
								shot={frame.desktop}
								alt={COPY.screens[index].alt}
								className="size-full"
								fit="contain"
							/>
						</div>
						<div className="size-full overflow-hidden rounded-2xl sm:hidden">
							<FrameShot
								shot={frame.phone}
								alt={COPY.screens[index].alt}
								// Its own height, so the window shows its top.
								className="w-full"
								fit="cover"
							/>
						</div>
					</div>
				)
			})}
		</div>
	</div>
)

/**
 * One place for your 3D: the heading, then the dashboard as a scroll story
 * (`ScrollStory`), a viewport of scroll per frame: a project and its folders,
 * its team and their roles, one of its scenes, each with its own caption
 * fading in beside it, under it on a phone. The frames take two thirds of a
 * wide screen, so the dashboard's own labels read.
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
			wideStage
			stage={(station) => <LibraryFrames station={station} />}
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
