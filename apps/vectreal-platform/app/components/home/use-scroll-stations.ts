import { useCallback, useEffect, useRef, type RefObject } from 'react'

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
 * How far into the travel a station rests: the middle of its stretch, so a
 * small scroll either way keeps it. The other direction of `scrollStation`.
 */
export function stationOffset(
	station: number,
	travel: number,
	stations: number
): number {
	return (travel * (station + 0.5)) / stations
}

/** The runway's top from where its stage is pinned, and how far it travels. */
function measure(runway: HTMLElement, stage: HTMLElement) {
	// Where the stage is pinned, read each time: a story that starts to bleed moves it.
	const pinnedTop = parseFloat(getComputedStyle(stage).top) || 0
	return {
		top: runway.getBoundingClientRect().top - pinnedTop,
		travel: runway.offsetHeight - stage.offsetHeight
	}
}

/**
 * Scroll stations: a runway taller than the stage it holds, the stage pinned
 * (sticky) while the runway passes, and the runway's travel cut into
 * `stations` steps. The page's scroll picks a step and nothing in between, so
 * whatever the stage shows for a step is all it ever rests on.
 *
 * Calls `onStation` with the first station once enabled and again each time
 * it changes. Returns a function that scrolls to a station: the scroll stays
 * the one thing that picks a step, so a press and a wheel cannot disagree. The
 * home page's scroll stories (`ScrollStory`) step this way.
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
}): (station: number) => void {
	const stationRef = useRef(-1)
	// Read at each change: a new callback must not restart the listener.
	const onStationRef = useRef(onStation)
	onStationRef.current = onStation

	useEffect(() => {
		const runway = runwayRef.current
		const stage = stageRef.current
		if (!enabled || !runway || !stage) return
		let frame = 0
		const follow = () => {
			frame = 0
			const { top, travel } = measure(runway, stage)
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
		}
	}, [enabled, stations, runwayRef, stageRef])

	return useCallback(
		(station) => {
			const runway = runwayRef.current
			const stage = stageRef.current
			if (!runway || !stage) return
			const { top, travel } = measure(runway, stage)
			window.scrollTo({
				top: window.scrollY + top + stationOffset(station, travel, stations),
				behavior: 'smooth'
			})
		},
		[runwayRef, stageRef, stations]
	)
}
