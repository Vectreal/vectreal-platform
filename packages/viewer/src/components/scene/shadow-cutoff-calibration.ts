/**
 * The cutoff an accumulative shadow bake draws with once it has settled.
 *
 * Pure, so the rule is testable without a WebGL context;
 * `AccumulativeShadowBake` measures the lit brightness and applies the result.
 */

// alphaTest is clamped to this safe band so a degenerate measurement can never
// blow out the plane or erase the shadow entirely.
const ALPHA_TEST_MIN = 1.0
const ALPHA_TEST_MAX = 6.0

/**
 * The alphaTest that makes the lit plane exactly transparent: its measured
 * brightness, trimmed by `cutoffScale` and clamped to the safe band. Null for a
 * measurement that read nothing.
 */
export const calibratedAlphaTest = (
	litBrightness: number,
	cutoffScale: number
): number | null => {
	if (litBrightness <= 0) return null
	return Math.min(
		ALPHA_TEST_MAX,
		Math.max(ALPHA_TEST_MIN, litBrightness * cutoffScale)
	)
}

/**
 * How brightly one accumulated frame's lights reach open ground, relative to
 * as many lights straight overhead: the mean cosine of their angle to the
 * zenith (a light below the horizon reaches nothing). The bake's open ground
 * is as bright as the running average of this over its frames, so the live
 * shadow scales the brightness measured at the last settled bake by it rather
 * than reading the light map back.
 */
export const litShare = (
	positions: ReadonlyArray<readonly [number, number, number]>
): number => {
	if (positions.length === 0) return 0
	const total = positions.reduce((sum, position) => {
		const length = Math.hypot(...position)
		return sum + (length > 0 ? Math.max(0, position[1] / length) : 0)
	}, 0)
	return total / positions.length
}
