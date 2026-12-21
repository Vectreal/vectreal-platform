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
 * A runway for a stage of up to 70svh: a station's worth of scroll (60svh)
 * per station, plus the stage the last one stands on. The scene tour and the
 * story told beside it share it, so their steps line up.
 */
export const stationRunwayHeight = (stations: number) =>
	`calc(${stations} * 60svh + 70svh)`

/**
 * Scroll stations: a runway taller than the stage it holds, the stage pinned
 * (sticky) while the runway passes, and the runway's travel cut into
 * `stations` steps. The page's scroll picks a step and nothing in between, so
 * whatever the stage shows for a step is all it ever rests on.
 *
 * Calls `onStation` with the first station once enabled and again each time
 * it changes; the latest is in the returned ref (-1 before the first). The
 * home page's scene tour and its library band both step this way.
 */
export function useScrollStations({
	runwayRef,
	stageRef,
	stations,
	onStation,
	enabled = true
}: {
	runwayRef: RefObject<HTMLElement | null>
	stageRef: RefObject<HTMLElement | null>
	stations: number
	onStation: (station: number) => void
	enabled?: boolean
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
			const next = scrollStation(
				runway.getBoundingClientRect().top - pinnedTop,
				runway.offsetHeight - stage.offsetHeight,
				stations
			)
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
		}
	}, [enabled, stations, runwayRef, stageRef])

	return stationRef
}
