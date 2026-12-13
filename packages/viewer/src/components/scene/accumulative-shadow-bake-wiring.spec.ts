/**
 * The viewer's accumulative shadow bake owns its lifecycle.
 *
 * A source guard, like `shadow-bake-measure-wiring.spec.ts`: the component
 * needs a WebGL context this runner does not have. `shadow-light-jitter.spec.ts`
 * and `shadow-cutoff-calibration.spec.ts` prove the pure rules; this proves the
 * bake reaches them. drei's `AccumulativeShadows`, which this replaced, gave
 * no settle signal in its static mode, so a re-bake kept the uncalibrated
 * cutoff (#980), and drew its jitter from `Math.random`, so no two bakes
 * matched (#983).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (file: string) =>
	readFileSync(join(import.meta.dirname, file), 'utf8')

const bake = read('accumulative-shadow-bake.tsx')
const lightMap = read('progressive-light-map.ts')
const shadows = read('scene-shadows.tsx')

const between = (source: string, start: string, end: string) => {
	const from = source.indexOf(start)
	expect(from).toBeGreaterThan(-1)
	const to = source.indexOf(end, from)
	expect(to).toBeGreaterThan(from)
	return source.slice(from, to)
}

describe('the accumulative shadow bake', () => {
	it('calibrates as the last step of a static bake', () => {
		const restart = between(bake, 'const restart = () => {', 'const step = ')
		expect(restart).toMatch(
			/if \(!current\.temporal\) \{\s*accumulate\(\s*state\.shown,\s*state\.random,\s*current\.frames,\s*blendFor\(current\.frames\)\s*\)\s*calibrate\(\)/
		)
	})

	it('calibrates as the last step of a temporal bake', () => {
		const step = between(
			bake,
			'const step = (delta: number) => {',
			'const retune = '
		)
		expect(step).toContain('if (state.count >= current.frames) calibrate()')
	})

	it('takes the samples a frame has room for, and counts each one', () => {
		const step = between(
			bake,
			'const step = (delta: number) => {',
			'const retune = '
		)
		expect(step).toContain('const perFrame = current.samplesPerFrame ?? 1')
		expect(step).toMatch(
			/const samples = samplesThisFrame\(\{\s*delta,\s*samplesPerFrame: perFrame,\s*remaining: current\.frames - state\.count\s*\}\)/
		)
		expect(step).toContain(
			'accumulate(state.baking, state.random, samples, blend)'
		)
		expect(step).toContain('state.count += samples')
		expect(bake).toContain('useFrame((_, delta) => bake.step(delta))')
		expect(shadows).toMatch(/samplesPerFrame=\{samplesPerFrame\}/)
		expect(shadows).toMatch(
			/const samplesPerFrame = bakeSamplesPerFrame\(\{\s*meshCount: drawn\.meshCount,\s*bakeShadowLights: GROUND_BAKE\.amount\s*\}\)/
		)
	})

	it('reseeds the jitter on every restart and draws only from that seed', () => {
		const clear = between(
			bake,
			'const clearForBake = (index: number) => {',
			'const restart = '
		)
		expect(clear).toContain('state.random = createSeededRandom(BAKE_SEED)')
		expect(bake).toContain('jitterLightPositions(random, current.light)')
		// Only the live shadow draws from its own stream; the bake never does.
		expect(bake.match(/state\.liveRandom/g)).toHaveLength(1)
		expect(bake).not.toContain('Math.random')
	})

	it('bakes again when any bake input changes', () => {
		const deps = between(bake, 'bake.restart()', '])')
		for (const input of [
			'lightMaps',
			'temporal',
			'frames',
			'scale',
			'light.amount',
			'light.sources',
			'light.ambient',
			'light.distance',
			'light.intensity',
			'light.bias',
			'light.size',
			'light.near',
			'light.far',
			'light.mapSize'
		]) {
			expect(deps).toMatch(new RegExp(`\\b${input.replace('.', '\\.')},?\\n`))
		}
	})

	it('frees its render targets and material on unmount', () => {
		expect(bake).toContain(
			'useEffect(() => () => lightMaps.dispose(), [lightMaps])'
		)
		expect(bake).toContain(
			'dispose: () => maps.forEach((map) => map?.dispose())'
		)
		expect(bake).toContain(
			'useEffect(() => () => material.dispose(), [material])'
		)
		const dispose = between(lightMap, 'dispose() {', '\n\t}')
		expect(dispose).toContain(
			'for (const buffer of this.buffers) buffer.dispose()'
		)
	})

	it('follows a change from the shadow it shows, and bakes behind it once the change holds still', () => {
		const restart = between(bake, 'const restart = () => {', 'const follow = ')
		// New maps (another resolution or renderer) start over, fade included.
		expect(restart).toMatch(
			/if \(state\.maps !== maps\) \{[^}]*uniforms\.fade\.value = 0\s*uniforms\.fadeMap\.value = null/
		)
		expect(restart).toMatch(
			/if \(current\.temporal && state\.unitLit !== null\) \{\s*state\.following = true/
		)
		const follow = between(bake, 'const follow = ', 'const step = ')
		expect(follow).toMatch(/accumulate\(\s*state\.shown,\s*state\.liveRandom,/)
		expect(follow).toContain(
			'if (state.quiet === LIVE_QUIET_FRAMES) clearForBake(1 - state.shown)'
		)
		const step = between(
			bake,
			'const step = (delta: number) => {',
			'const retune = '
		)
		expect(step).toContain(
			'if (state.following && state.quiet < LIVE_QUIET_FRAMES) {'
		)
		// The plane ramps in only for a bake on the map it shows.
		expect(step).toMatch(
			/if \(!state\.following\) \{\s*uniforms\.opacity\.value/
		)
	})

	it('shows the bake behind the live shadow only once it has settled, drawn as main draws it', () => {
		const calibrate = between(
			bake,
			'const calibrate = () => {',
			'const clearForBake = '
		)
		expect(calibrate).toContain('const index = state.baking')
		expect(calibrate).toContain('state.shown = index')
		expect(calibrate).toContain('uniforms.gain.value = 1')
		expect(calibrate).toContain('uniforms.blur.value = 0')
		// The live shadow draws the shown map only.
		const accumulate = between(
			bake,
			'const accumulate = (',
			'const applyCutoff = '
		)
		expect(accumulate).toContain(
			'if (index === state.shown) uniforms.map.value = map.texture'
		)
	})

	it('fades the live shadow out over the settled bake, before the next bake can clear it', () => {
		const calibrate = between(
			bake,
			'const calibrate = () => {',
			'const clearForBake = '
		)
		expect(calibrate).toMatch(
			/if \(state\.following\) \{[^}]*uniforms\.fadeMap\.value = uniforms\.map\.value[^}]*uniforms\.fade\.value = 1/
		)
		// The fading map is cleared no sooner than LIVE_QUIET_FRAMES on.
		expect(bake).toMatch(/const LIVE_FADE_FRAMES = (\d+)/)
		const fadeFrames = Number(bake.match(/const LIVE_FADE_FRAMES = (\d+)/)?.[1])
		const liveFrames = Number(bake.match(/const LIVE_FRAMES = (\d+)/)?.[1])
		expect(fadeFrames).toBeLessThan(2 * liveFrames)
		expect(bake).toContain('const LIVE_QUIET_FRAMES = 2 * LIVE_FRAMES')
		const step = between(
			bake,
			'const step = (delta: number) => {',
			'const retune = '
		)
		expect(step.indexOf('uniforms.fade.value > 0')).toBeGreaterThan(-1)
		expect(step.indexOf('uniforms.fade.value > 0')).toBeLessThan(
			step.indexOf('if (!current.temporal || state.settled) return')
		)
	})

	it('cuts the live shadow off at the brightness of its own samples', () => {
		const accumulate = between(
			bake,
			'const accumulate = (',
			'const applyCutoff = '
		)
		expect(accumulate).toMatch(
			/state\.share\[index\] \+=\s*\(litShare\(positions\) - state\.share\[index\]\) \/ blend/
		)
		const calibrate = between(
			bake,
			'const calibrate = () => {',
			'const clearForBake = '
		)
		expect(calibrate).toContain(
			'state.unitLit = share > 0 ? state.litBrightness / share : null'
		)
		const show = between(bake, 'const showLive = () => {', 'const calibrate = ')
		expect(show).toContain(
			'const gain = state.settledWeight / state.weight[state.shown]'
		)
		expect(show).toMatch(
			/state\.litBrightness =\s*gain \* \(state\.unitLit \?\? 0\) \* state\.share\[state\.shown\]/
		)
	})

	it('keeps its own lights lit while it silences the scene', () => {
		// What `silenced` does is `progressive-light-map.spec.ts`; this is that
		// the bake goes through it.
		expect(bake).toContain('live.current.lightMaps.get(index).clear(lights)')
		expect(bake).toContain('map.silenced(() => {')
	})
})

describe('scene shadows', () => {
	it('render the owned bake, not drei’s', () => {
		expect(shadows).toContain('<AccumulativeShadowBake')
		expect(shadows).not.toMatch(/\bAccumulativeShadows\b/)
		expect(shadows).not.toMatch(/\bRandomizedLight\b/)
	})

	it('persist a live bake only once it has settled', () => {
		expect(shadows).toContain('if (!api?.settled) return null')
	})
})
