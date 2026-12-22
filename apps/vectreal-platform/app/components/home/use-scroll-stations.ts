import { useEffect, useRef, type RefObject } from 'react'

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Which station the reader has scrolled to, from 0: the runway's scroll
 * travel, `travel`, cut into `stations` equal stretches, with the runway's top
 * `top` pixels from where its stage is pinned (negative once it has passed).
 */
export function scrollStation(
	top: number,
	travel: number,
	stations: number
): number {
	const progress = travel > 0 ? clamp01(-top / travel) : 0
	return Math.min(stations - 1, Math.floor(progress * stations))
}

/**
 * How much of a stage shows, from 0 to 1, with the runway's top `top` pixels
 * from where the stage is pinned: it fades in over the last `ramp` pixels of
 * its way to the pin and out over the first `ramp` after the runway's
 * `travel` has passed, and shows whole between.
 */
export function stageFade(top: number, travel: number, ramp: number): number {
	if (ramp <= 0) return 1
	return clamp01(Math.min(1 - top / ramp, 1 - (-top - travel) / ramp))
}

/**
 * Scroll stations: a runway taller than the stage it holds, the stage pinned
 * (sticky) while the runway passes, and the runway's travel cut into
 * `stations` steps. The page's scroll picks a step and nothing in between, so
 * whatever the stage shows for a step is all it ever rests on.
 *
 * Calls `onStation` with the first station once enabled and again each time
 * it changes; the latest is in the returned ref (-1 before the first). The
 * home page's scroll stories (`ScrollStory`) step this way.
 *
 * With `fade`, the stage also fades in from the page as it pins and out as it
 * leaves (`stageFade`, over half a view), set on its style at each frame so
 * the page renders nothing for it.
 */
export function useScrollStations({
	runwayRef,
	stageRef,
	stations,
	onStation,
	enabled = true,
	fade = false
}: {
	runwayRef: RefObject<HTMLElement | null>
	stageRef: RefObject<HTMLElement | null>
	stations: number
	onStation: (station: number) => void
	enabled?: boolean
	fade?: boolean
}): RefObject<number> {
	const stationRef = useRef(-1)
	// Read at each change: a new callback must not restart the listener.
	const onStationRef = useRef(onStation)
	onStationRef.current = onStation

	useEffect(() => {
		const runway = runwayRef.current
		const stage = stageRef.current
		if (!enabled || !runway || !stage) return
		// Where the stage is pinned, read once: the runway's travel is the scroll the stations share.
		const pinnedTop = parseFloat(getComputedStyle(stage).top) || 0
		let frame = 0
		const follow = () => {
			frame = 0
			const top = runway.getBoundingClientRect().top - pinnedTop
			const travel = runway.offsetHeight - stage.offsetHeight
			if (fade)
				stage.style.opacity = String(
					stageFade(top, travel, window.innerHeight / 2)
				)
			const next = scrollStation(top, travel, stations)
			if (next === stationRef.current) return
			stationRef.current = next
			onStationRef.current(next)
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
			stage.style.opacity = ''
		}
	}, [enabled, fade, stations, runwayRef, stageRef])

	return stationRef
}
