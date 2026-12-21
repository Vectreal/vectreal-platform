import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { cn } from '@shared/utils'
import { useEffect, useRef, useState } from 'react'

import { prefersReducedMotion } from '../../lib/motion/motion-tokens'
import { stationRunwayHeight, useScrollStations } from './use-scroll-stations'

import type { PublishedEmbedScene } from '../../lib/domain/embed/published-embed-scene.server'
import type { SetTransitionOptions, VectrealEmbed } from '@vctrl/embed'

/** Where the tour runs: a wide screen. A phone keeps the band's still until the tour is tested on a real device. */
const TOUR_MEDIA = '(min-width: 64rem)'

/** The camera moves between stations the way the Shopify scene tour moves it. */
const TOUR_TRANSITION: SetTransitionOptions = {
	type: 'object_avoidance',
	duration: 2000,
	easing: 'ease_out'
}

/** How long the scene may take to say it is ready before the band keeps its still. */
const READY_TIMEOUT_MS = 60_000

/**
 * The scene the home page tours, asked for once the page is running, and only
 * where the tour would run. Null while none is configured, on a phone, under
 * reduced motion, or until the answer arrives: the band then shows its still,
 * which is also what the prerendered page holds.
 */
export function useHomeTour(): PublishedEmbedScene | null {
	const [scene, setScene] = useState<PublishedEmbedScene | null>(null)
	useEffect(() => {
		if (prefersReducedMotion() || !window.matchMedia(TOUR_MEDIA).matches) return
		const abort = new AbortController()
		fetch('/api/home-tour', { signal: abort.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: { success: boolean; data?: PublishedEmbedScene } | null) => {
				if (body?.success && body.data) setScene(body.data)
			})
			// No tour is no harm: the band keeps its still.
			.catch(() => {})
		return () => abort.abort()
	}, [])
	return scene
}

/**
 * A published scene toured by scrolling, the home page's port of the Shopify
 * scene tour (`examples/shopify/vectreal-scene-tour.liquid`): a runway as tall
 * as the stations, a stage that stays in view while it passes, and the scene's
 * saved cameras, in order, as the stations. The page's scroll is the one
 * control: the scene takes no drag, and its camera moves station to station.
 *
 * The scene loads through its own embed once the runway nears the screen, so
 * no viewer code is in this page's bundle. Its poster stands until the scene
 * is ready. A scene with fewer cameras than stations, or one that never
 * answers, calls `onUnavailable` and the band keeps its still.
 */
export function HomeSceneTour({
	scene,
	stations,
	label,
	onStation,
	onUnavailable,
	variant,
	onVariants
}: {
	scene: PublishedEmbedScene
	stations: number
	/** Names the scene for a screen reader when it has no name of its own. */
	label: string
	/** The station the scroll has reached, from 0, for a band whose text follows the tour. */
	onStation?: (station: number) => void
	onUnavailable: () => void
	/** The material variant the page's own control chose, put on the scene once it is ready and on each change. */
	variant?: string
	/** The scene's variants, by name, once it is ready, for that control to offer. */
	onVariants?: (variants: string[]) => void
}) {
	const runwayRef = useRef<HTMLDivElement>(null)
	const stageRef = useRef<HTMLDivElement>(null)
	const iframeRef = useRef<HTMLIFrameElement>(null)
	const [wanted, setWanted] = useState(false)
	const [live, setLive] = useState(false)
	// Read once: the effects below run once, and a changed callback must not restart them.
	const callbacks = useRef({ onStation, onUnavailable, onVariants, variant })
	callbacks.current = { onStation, onUnavailable, onVariants, variant }
	// The connection and its cameras once the scene is ready, for the stations to move.
	const tour = useRef<{ embed: VectrealEmbed; cameras: string[] } | null>(null)

	const station = useScrollStations({
		runwayRef,
		stageRef,
		stations,
		enabled: wanted,
		onStation: (next) => {
			callbacks.current.onStation?.(next)
			const camera = tour.current?.cameras[next]
			if (camera) tour.current?.embed.activateCamera(camera)
		}
	})

	// The embed loads only once the runway is near the screen.
	useEffect(() => {
		const runway = runwayRef.current
		if (!runway) return
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return
				observer.disconnect()
				setWanted(true)
			},
			{ rootMargin: '50% 0px' }
		)
		observer.observe(runway)
		return () => observer.disconnect()
	}, [])

	useEffect(() => {
		const iframe = iframeRef.current
		if (!wanted || !iframe) return
		let embed: VectrealEmbed | null = null
		let cancelled = false

		iframe.src = scene.embedPath
		import('@vctrl/embed')
			.then(({ VectrealEmbed }) => {
				if (cancelled) return
				const connection = new VectrealEmbed(iframe, {
					readyTimeout: READY_TIMEOUT_MS
				})
				embed = connection
				return connection.ready().then((info) => {
					if (cancelled) return
					if (info.cameras.length < stations) {
						callbacks.current.onUnavailable()
						return
					}
					const cameras = info.cameras
						.slice(0, stations)
						.map((camera) => camera.id)
					tour.current = { embed: connection, cameras }
					connection.setZoomEnabled(false)
					connection.setControlsEnabled(false)
					connection.setTransition(TOUR_TRANSITION)
					// The station the reader already scrolled to, without waiting for the next scroll.
					connection.activateCamera(cameras[Math.max(station.current, 0)])
					callbacks.current.onVariants?.(info.variants)
					if (callbacks.current.variant !== undefined) {
						connection.setMaterialVariant(callbacks.current.variant)
					}
					setLive(true)
				})
			})
			.catch(() => {
				if (!cancelled) callbacks.current.onUnavailable()
			})

		return () => {
			cancelled = true
			tour.current = null
			embed?.destroy()
		}
	}, [wanted, scene.embedPath, stations, station])

	// The page's control changed the variant after the scene was ready.
	useEffect(() => {
		if (live && variant !== undefined)
			tour.current?.embed.setMaterialVariant(variant)
	}, [live, variant])

	return (
		// One station a screen's worth of scroll apart, plus the stage the last one stands on.
		<div ref={runwayRef} style={{ height: stationRunwayHeight(stations) }}>
			<div
				ref={stageRef}
				className="top-below-nav ds-raised sticky aspect-4/3 overflow-hidden rounded-2xl"
			>
				{scene.posterUrl && (
					<ProgressiveImage
						src={scene.posterUrl}
						alt=""
						loading="lazy"
						className={cn(
							'size-full transition-opacity duration-(--duration-base)',
							live && 'opacity-0'
						)}
					/>
				)}
				<iframe
					ref={iframeRef}
					title={scene.title ?? label}
					// Toured, not handled: a drag would fight the scroll that moves it.
					tabIndex={-1}
					className={cn(
						'pointer-events-none absolute inset-0 size-full border-0 opacity-0 transition-opacity duration-(--duration-base)',
						live && 'opacity-100'
					)}
				/>
			</div>
		</div>
	)
}
