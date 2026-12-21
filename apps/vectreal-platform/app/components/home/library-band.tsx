import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { useEffect, useRef, useState } from 'react'

import manageDarkUrl from '../../assets/home/product/manage-dark.webp?url'
import manageLightUrl from '../../assets/home/product/manage-light.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'
import PRODUCT_SHOTS from './product-shots.json'
import { ProductStage } from './product-stage'

const COPY = HOME_PAGE_COPY.library

/*
  The dashboard as `scripts/capture-home-product-shots.ts` captured it, one
  file per theme, imported so each URL carries a hash of its content. The
  capture leaves out the camera scene's thumbnail and records where it was
  (`product-shots.json`), and the hero's camera stands there live.
*/
const SHOT = { light: manageLightUrl, dark: manageDarkUrl }

/**
 * One place for your 3D: the dashboard, with the hero's camera live in its
 * scene card. Text first on a phone, the app beside it from a wide screen.
 */
export const LibraryBand = () => {
	const panelRef = useRef<HTMLDivElement>(null)
	const [visible, setVisible] = useState(false)

	useEffect(() => {
		const node = panelRef.current
		if (!node) return
		const observer = new IntersectionObserver(([entry]) =>
			setVisible(entry.isIntersecting)
		)
		observer.observe(node)
		return () => observer.disconnect()
	}, [])

	return (
		<div className="grid gap-10 lg:grid-cols-[11fr_9fr] lg:items-center lg:gap-16">
			<div className="flex flex-col gap-6 lg:order-2" data-reveal>
				<h2 id="library-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg">{COPY.body}</p>
			</div>

			{/* Whole at every width, never cropped: the live camera in its card is the point. */}
			<div
				ref={panelRef}
				className="ds-lit rounded-3xl p-4 sm:p-10"
				data-reveal
			>
				<div className="ds-raised relative overflow-hidden rounded-2xl">
					<ProgressiveImage
						src={SHOT.light}
						alt={COPY.shotAlt}
						width={1200}
						height={750}
						loading="lazy"
						className="block w-full dark:hidden"
					/>
					<ProgressiveImage
						src={SHOT.dark}
						alt={COPY.shotAlt}
						width={1200}
						height={750}
						loading="lazy"
						className="hidden w-full dark:block"
					/>
					<div className="absolute inset-0">
						<ProductStage visible={visible} place={PRODUCT_SHOTS.manage} />
					</div>
				</div>
			</div>
		</div>
	)
}
