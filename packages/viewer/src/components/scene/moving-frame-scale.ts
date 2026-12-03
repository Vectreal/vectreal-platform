/**
 * How much of the drawing buffer a moving frame renders the scene at.
 *
 * At rest the viewer accumulates sharp frames at full resolution and then
 * draws nothing, so only moving frames have to keep pace with the screen, and
 * a scene that fills a high-density screen can take longer than a frame to
 * draw (an orbit of the chair at a pixel ratio of 2 took 17.5 ms of an M4's
 * GPU, 5.1 ms at 1). Moving frames therefore step down in resolution while
 * they keep missing the screen's pace, and the first frame at rest is sharp
 * again.
 *
 * Judged from frame intervals alone: lower only, since a frame that finishes
 * early still waits for the screen, so an interval never shows headroom. Pure,
 * so the rule is testable without a WebGL context.
 */

/** The steps a moving frame's scale takes, sharpest first. */
export const MOVING_FRAME_SCALES = [1, 0.75, 0.5] as const

/**
 * The lowest pixel ratio a moving frame may render at: at 1 and below, a
 * further step would blur the image visibly even while it moves.
 */
const MIN_MOVING_PIXEL_RATIO = 0.75

/**
 * The pace moving frames are held to: 60 a second. Intervals alone cannot
 * tell a screen held to 30 (a low-power mode) from a device too slow for 60,
 * so the first softens its moving frames too, which saves it GPU work as
 * well; its frames at rest stay sharp. A screen at 50 does the same.
 */
const TARGET_INTERVAL = 1 / 60

/**
 * A moving frame counts as slow past this share over the screen's pace;
 * vsync makes a late frame twice the interval, so this sits between.
 */
const SLOW_FACTOR = 1.15

/**
 * Moving frames the running average spans, and the most it takes in before it
 * may judge: one compile or a dropped frame alone never lowers the scale.
 */
const WINDOW_FRAMES = 30

/** The longest interval taken in, so one long stall weighs like a late frame. */
const MAX_INTERVAL_FACTOR = 2

export interface MovingFrameScale {
	/** The scale the next moving frame renders at. */
	readonly scale: number
	/**
	 * Takes in the interval before this frame, and whether it is a moving
	 * frame. Only consecutive moving frames are timed: the first after rest
	 * follows a pause, not a frame.
	 */
	observe: (interval: number, moving: boolean) => void
}

export const createMovingFrameScale = (
	pixelRatio: number
): MovingFrameScale => {
	const steps = MOVING_FRAME_SCALES.filter(
		(scale, index) =>
			index === 0 || scale * pixelRatio >= MIN_MOVING_PIXEL_RATIO
	)
	let step = 0
	let average = 0
	let timed = 0
	let wasMoving = false

	return {
		get scale() {
			return steps[step]
		},
		observe(interval, moving) {
			const consecutive = moving && wasMoving
			wasMoving = moving
			if (!consecutive || !(interval > 0)) return
			const taken = Math.min(interval, TARGET_INTERVAL * MAX_INTERVAL_FACTOR)
			timed += 1
			average += (taken - average) / Math.min(timed, WINDOW_FRAMES)
			if (
				timed >= WINDOW_FRAMES &&
				average > TARGET_INTERVAL * SLOW_FACTOR &&
				step < steps.length - 1
			) {
				step += 1
				// The next step is judged on its own frames.
				average = 0
				timed = 0
			}
		}
	}
}
