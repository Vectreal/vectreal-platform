/** How long the visitor must have done nothing before the hand appears. */
export const DEMO_DELAY_MS = 1200
/** The whole demo: in, out and back, then gone. */
export const DEMO_MS = 2300

const FADE_IN_MS = 300
const SWING_MS = 800
const FADE_OUT_MS = 400
const SWING_OUT_AT = FADE_IN_MS
const SWING_BACK_AT = SWING_OUT_AT + SWING_MS
const FADE_OUT_AT = DEMO_MS - FADE_OUT_MS

/** How far the view turns at the far end of the swing, in radians (14°). */
export const DEMO_SWING = (14 * Math.PI) / 180
/** How far the hand travels with it, in CSS pixels. */
export const DEMO_HAND_TRAVEL_PX = 56

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const easeInOut = (value: number) =>
	0.5 - 0.5 * Math.cos(Math.PI * clamp01(value))

/**
 * The demo at `ms` after it starts: how far through its swing (0 at rest, 1
 * at the far end) and how visible the hand is. One clock for the view and
 * the hand, so the hand stays on what it drags.
 */
export function demoFrame(ms: number): { swing: number; opacity: number } {
	const swing =
		ms < SWING_OUT_AT
			? 0
			: ms < SWING_BACK_AT
				? easeInOut((ms - SWING_OUT_AT) / SWING_MS)
				: ms < FADE_OUT_AT
					? 1 - easeInOut((ms - SWING_BACK_AT) / SWING_MS)
					: 0
	const opacity =
		ms < FADE_IN_MS
			? clamp01(ms / FADE_IN_MS)
			: ms < FADE_OUT_AT
				? 1
				: clamp01(1 - (ms - FADE_OUT_AT) / FADE_OUT_MS)
	return { swing, opacity }
}
