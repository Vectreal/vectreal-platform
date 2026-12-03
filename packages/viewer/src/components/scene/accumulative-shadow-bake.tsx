import { useFrame, useThree } from '@react-three/fiber'
import {
	forwardRef,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState
} from 'react'
import {
	Color,
	type Group,
	type Mesh,
	ShaderMaterial,
	type Texture
} from 'three'

import { GROUND_EDGE_FADE } from './ground-edge-fade'
import { samplesThisFrame } from './live-bake-budget'
import { ProgressiveLightMap } from './progressive-light-map'
import { measureLitBrightness } from './shadow-bake'
import { calibratedAlphaTest, litShare } from './shadow-cutoff-calibration'
import {
	createSeededRandom,
	type JitterSource,
	jitterLightPositions
} from './shadow-light-jitter'

/**
 * Seed for the light jitter. Fixed, and reset on every restart, so the same
 * scene and settings always bake the same shadow: renders and thumbnails are
 * reproducible, and a restarted bake matches the one it replaces.
 */
const BAKE_SEED = 0x5eed

/** Seed for the live shadow's jitter, which never starts over. */
const LIVE_SEED = 0x11fe

/**
 * Rendered frames the live shadow takes to follow a change: its running
 * average weighs each frame's samples so the shadow from before has faded to
 * about a third after this many.
 */
const LIVE_FRAMES = 4

/** Rendered frames with no change before the bake starts behind it. */
const LIVE_QUIET_FRAMES = 2 * LIVE_FRAMES

/**
 * How far apart the live shadow's blur reads the light map, in texels. Few
 * samples average into it, so its penumbrae fall in steps the bake's 48 do
 * not; the blur smooths them to read as the bake does.
 */
const LIVE_BLUR_TEXELS = 2

/**
 * Rendered frames the live shadow takes to fade out under the settled bake,
 * which differs from it a little, being 48 samples to its few.
 */
const LIVE_FADE_FRAMES = 6

/** What `SceneShadows` reads from a live bake. */
export interface ShadowBakeApi {
	/** True once every frame has accumulated and the cutoff is calibrated. */
	readonly settled: boolean
	/** The accumulated light map, as of the last frame. */
	readonly texture: Texture
	/** The cutoff the plane draws with (the calibrated one once settled). */
	readonly cutoff: number
	/** Re-snapshots the scene and bakes again, e.g. for a newly drawn object. */
	restart: () => void
}

interface BakeLight {
	amount: number
	/** The scene's lights, each jittered over its own box; the penumbrae. */
	sources: readonly JitterSource[]
	/** Fraction of samples spread over the hemisphere; the shadow fill. */
	ambient: number
	/** Radius of that hemisphere. */
	distance: number
	intensity: number
	bias: number
	/** Half-extent of each light's orthographic shadow camera. */
	size: number
	near: number
	far: number
	mapSize: number
}

interface AccumulativeShadowBakeProps {
	/** Accumulate over rendered frames, or every frame at once. */
	temporal: boolean
	frames: number
	/** Frames accumulated per rendered frame while temporal; 1 if left out. */
	samplesPerFrame?: number
	/** Cutoff used while a temporal bake ramps in, and if calibration reads nothing. */
	alphaTest: number
	/** Manual trim on the calibrated cutoff (1 = pure auto, <1 deeper, >1 lighter). */
	cutoffScale: number
	opacity: number
	/** Side length of the ground plane, in world units. */
	scale: number
	resolution: number
	colorBlend: number
	color: string
	light: BakeLight
	/** Called each time a bake settles: every frame accumulated, cutoff calibrated. */
	onSettled?: () => void
}

// drei's SoftShadowMaterial (MIT, pmndrs/drei). `cutoff` is a brightness
// divisor, not a discard threshold: the shadow alpha is
// `max(0, 1 - brightness / cutoff)`, so a cutoff at the lit-plane brightness
// makes lit areas exactly transparent.
const SOFT_SHADOW_VERTEX = /* glsl */ `
	varying vec2 vUv;
	void main() {
		gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
		vUv = uv;
	}
`

const SOFT_SHADOW_FRAGMENT = /* glsl */ `
	${GROUND_EDGE_FADE}
	varying vec2 vUv;
	uniform sampler2D map;
	uniform vec3 color;
	uniform float opacity;
	uniform float cutoff;
	uniform float blend;
	uniform float gain;
	uniform float blur;
	uniform sampler2D fadeMap;
	uniform float fadeGain;
	uniform float fadeCutoff;
	uniform float fadeBlur;
	uniform float fade;
	// The light reaching a texel, blurred by a 3x3 tent of taps spread apart: the
	// live shadow only, the bake reads unblurred.
	vec4 readLight(sampler2D source, float spread) {
		vec4 light = texture2D(source, vUv);
		if (spread > 0.0) {
			vec2 x = vec2(spread, 0.0);
			vec2 y = vec2(0.0, spread);
			light = light * 0.25
				+ (texture2D(source, vUv + x) + texture2D(source, vUv - x)
					+ texture2D(source, vUv + y) + texture2D(source, vUv - y)) * 0.125
				+ (texture2D(source, vUv + x + y) + texture2D(source, vUv + x - y)
					+ texture2D(source, vUv - x + y) + texture2D(source, vUv - x - y)) * 0.0625;
		}
		return light;
	}
	void main() {
		vec4 light = readLight(map, blur);
		light.rgb *= gain;
		float alpha = max(0.0, 1.0 - (light.r + light.g + light.b) / cutoff);
		if (fade > 0.0) {
			// The live shadow the settled bake is replacing, fading out.
			vec4 from = readLight(fadeMap, fadeBlur);
			from.rgb *= fadeGain;
			alpha = mix(alpha, max(0.0, 1.0 - (from.r + from.g + from.b) / fadeCutoff), fade);
			light = mix(light, from, fade);
		}
		gl_FragColor = vec4(color * light.r * blend, alpha * opacity * groundEdgeFade(vUv));
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	}
`

const createSoftShadowMaterial = () =>
	new ShaderMaterial({
		uniforms: {
			map: { value: null },
			color: { value: new Color() },
			opacity: { value: 0 },
			cutoff: { value: 0 },
			blend: { value: 2 },
			gain: { value: 1 },
			blur: { value: 0 },
			fadeMap: { value: null },
			fadeGain: { value: 1 },
			fadeCutoff: { value: 1 },
			fadeBlur: { value: 0 },
			fade: { value: 0 }
		},
		vertexShader: SOFT_SHADOW_VERTEX,
		fragmentShader: SOFT_SHADOW_FRAGMENT,
		transparent: true,
		depthWrite: false
	})

/** Averaging window for an accumulation of `frames` frames. */
const blendFor = (frames: number) => Math.max(2, frames)

/**
 * A soft ground shadow baked by accumulating many jittered light samples into a
 * light map, the technique of drei's `AccumulativeShadows`, owned here so the
 * viewer controls its lifecycle:
 *
 * - it bakes when a bake input changes, never because a parent re-rendered;
 * - it knows when the bake has settled, in both modes, and calibrates the
 *   cutoff as the bake's last step;
 * - its jitter is seeded, so the same inputs give the same shadow;
 * - it disposes its render targets on unmount.
 */
const AccumulativeShadowBake = forwardRef<
	ShadowBakeApi,
	AccumulativeShadowBakeProps
>((props, ref) => {
	const { temporal, frames, alphaTest, cutoffScale, opacity, scale, light } =
		props
	const gl = useThree((state) => state.gl)
	const scene = useThree((state) => state.scene)
	const camera = useThree((state) => state.camera)
	const invalidate = useThree((state) => state.invalidate)
	const planeRef = useRef<Mesh>(null)
	const lightsRef = useRef<Group>(null)

	// Two light maps: the one on the plane, and the one a bake accumulates
	// into behind it while the live shadow follows a change. The second is
	// made on first use, so a bake that never follows one never allocates it.
	const lightMaps = useMemo(() => {
		const maps: Array<ProgressiveLightMap | null> = [
			new ProgressiveLightMap(gl, scene, props.resolution),
			null
		]
		return {
			get: (index: number) =>
				(maps[index] ??= new ProgressiveLightMap(gl, scene, props.resolution)),
			dispose: () => maps.forEach((map) => map?.dispose())
		}
	}, [gl, scene, props.resolution])
	useEffect(() => () => lightMaps.dispose(), [lightMaps])

	const [material] = useState(createSoftShadowMaterial)
	useEffect(() => () => material.dispose(), [material])

	// Everything the bake reads, current as of the last render, so the bake
	// steps below never go stale and never re-run because a closure changed.
	const live = useRef({ props, gl, camera, invalidate, lightMaps })
	live.current = { props, gl, camera, invalidate, lightMaps }

	// The bake itself: one instance per mount, every step reading `live`.
	const [bake] = useState(() => {
		const state = {
			count: 0,
			settled: false,
			random: createSeededRandom(BAKE_SEED),
			// Lit-plane brightness of the settled bake, null until measured.
			litBrightness: null as number | null,
			// The map on the plane, and the one the bake accumulates into.
			shown: 0,
			baking: 0,
			// Each map's running-average weight (how much of it is samples rather
			// than the black it was cleared to), and the same average of its
			// samples' `litShare`, which its open ground's brightness follows.
			weight: [0, 0],
			share: [0, 0],
			// The live shadow, which follows changes on the map shown until the
			// inputs hold still, while the bake runs on the other one.
			following: false,
			quiet: 0,
			liveRandom: createSeededRandom(LIVE_SEED),
			// What the last settled bake measured: its weight, and its open
			// ground's brightness per unit of `share`. Null until a bake settles
			// on these maps.
			settledWeight: 1,
			unitLit: null as number | null,
			maps: null as typeof lightMaps | null
		}
		const uniforms = material.uniforms

		/** Accumulates `frameCount` frames into map `index` with `random`. */
		const accumulate = (
			index: number,
			random: () => number,
			frameCount: number,
			blend: number
		) => {
			const plane = planeRef.current
			const lights = lightsRef.current
			if (!plane || !lights) return
			const { props: current, camera: view, lightMaps: maps } = live.current
			const map = maps.get(index)
			map.silenced(() => {
				for (let frame = 0; frame < frameCount; frame++) {
					const positions = jitterLightPositions(random, current.light)
					lights.children.forEach((child, i) =>
						child.position.set(...positions[i])
					)
					map.update(plane, view, blend)
					state.weight[index] += (1 - state.weight[index]) / blend
					state.share[index] +=
						(litShare(positions) - state.share[index]) / blend
				}
			})
			if (index === state.shown) uniforms.map.value = map.texture
		}

		const applyCutoff = () => {
			const { alphaTest: fallback, cutoffScale: trim } = live.current.props
			uniforms.cutoff.value =
				state.litBrightness === null
					? fallback
					: (calibratedAlphaTest(state.litBrightness, trim) ?? fallback)
		}

		/**
		 * Draws the shown map as the live shadow: brightened to the settled
		 * bake's weight, so it reads as dark as the bake does however far its
		 * average has run, and cut off at the brightness its own samples give
		 * open ground, so the few it averages (whose lights fall higher or lower
		 * from frame to frame) never tint the lit ground. Blurred, to smooth the
		 * steps those few samples leave in its penumbrae.
		 */
		const showLive = () => {
			const { props: current, lightMaps: maps } = live.current
			const gain = state.settledWeight / state.weight[state.shown]
			uniforms.map.value = maps.get(state.shown).texture
			uniforms.gain.value = gain
			uniforms.blur.value = LIVE_BLUR_TEXELS / current.resolution
			uniforms.opacity.value = current.opacity
			state.litBrightness =
				gain * (state.unitLit ?? 0) * state.share[state.shown]
			applyCutoff()
		}

		const calibrate = () => {
			const { gl: renderer, lightMaps: maps, props: current } = live.current
			const index = state.baking
			state.litBrightness = measureLitBrightness(
				renderer,
				maps.get(index).texture
			)
			if (state.following) {
				// The live shadow fades out over the bake rather than jumping to it.
				uniforms.fadeMap.value = uniforms.map.value
				uniforms.fadeGain.value = uniforms.gain.value
				uniforms.fadeCutoff.value = uniforms.cutoff.value
				uniforms.fadeBlur.value = uniforms.blur.value
				uniforms.fade.value = 1
			}
			const share = state.share[index]
			state.settledWeight = state.weight[index]
			state.unitLit = share > 0 ? state.litBrightness / share : null
			state.shown = index
			state.following = false
			uniforms.map.value = maps.get(index).texture
			uniforms.gain.value = 1
			uniforms.blur.value = 0
			applyCutoff()
			uniforms.opacity.value = current.opacity
			state.settled = true
			live.current.invalidate()
			current.onSettled?.()
		}

		/** Empties map `index` for a bake from the first seeded sample. */
		const clearForBake = (index: number) => {
			const lights = lightsRef.current
			if (!lights) return
			live.current.lightMaps.get(index).clear(lights)
			state.baking = index
			state.weight[index] = 0
			state.share[index] = 0
			state.random = createSeededRandom(BAKE_SEED)
			state.count = 0
		}

		const restart = () => {
			const lights = lightsRef.current
			if (!lights) return
			const { props: current, lightMaps: maps } = live.current
			if (state.maps !== maps) {
				// New maps hold nothing to follow from, nor to fade out.
				state.maps = maps
				state.unitLit = null
				state.shown = 0
				uniforms.fade.value = 0
				uniforms.fadeMap.value = null
			}
			state.settled = false
			// A shadow is already drawn: it follows the change, and the bake
			// starts once the inputs hold still.
			if (current.temporal && state.unitLit !== null) {
				state.following = true
				state.quiet = 0
				showLive()
				live.current.invalidate()
				return
			}
			state.following = false
			clearForBake(state.shown)
			state.litBrightness = null
			uniforms.opacity.value = 0
			uniforms.cutoff.value = 0
			uniforms.gain.value = 1
			uniforms.blur.value = 0
			uniforms.map.value = maps.get(state.shown).texture
			if (!current.temporal) {
				accumulate(
					state.shown,
					state.random,
					current.frames,
					blendFor(current.frames)
				)
				calibrate()
				return
			}
			live.current.invalidate()
		}

		/**
		 * One live step: the shown map takes this frame's samples into a short
		 * running average, so the shadow moves to the change within
		 * `LIVE_FRAMES` frames. Once the inputs have held still for
		 * `LIVE_QUIET_FRAMES`, the bake starts on the other map.
		 */
		const follow = (samples: number) => {
			accumulate(
				state.shown,
				state.liveRandom,
				samples,
				Math.max(2, samples * LIVE_FRAMES)
			)
			showLive()
			state.quiet += 1
			if (state.quiet === LIVE_QUIET_FRAMES) clearForBake(1 - state.shown)
		}

		/**
		 * One temporal step: accumulate this rendered frame's samples, never
		 * past the bake's frame count, and one alone after a frame that took
		 * longer than `SLOW_BAKE_FRAME_SECONDS`. A bake on the shown map ramps
		 * the plane in as it goes; one behind the live shadow replaces it when
		 * it settles.
		 */
		const step = (delta: number) => {
			const { props: current, invalidate: requestFrame } = live.current
			// Done before anything follows a change: the fading map is cleared
			// for the next bake no sooner than `LIVE_QUIET_FRAMES` from now.
			if (uniforms.fade.value > 0) {
				uniforms.fade.value = Math.max(
					0,
					uniforms.fade.value - 1 / LIVE_FADE_FRAMES
				)
				requestFrame()
			}
			if (!current.temporal || state.settled) return
			const perFrame = current.samplesPerFrame ?? 1
			if (state.following && state.quiet < LIVE_QUIET_FRAMES) {
				follow(
					samplesThisFrame({
						delta,
						samplesPerFrame: perFrame,
						remaining: perFrame
					})
				)
				requestFrame()
				return
			}
			const blend = blendFor(current.frames)
			const samples = samplesThisFrame({
				delta,
				samplesPerFrame: perFrame,
				remaining: current.frames - state.count
			})
			if (!state.following) {
				uniforms.opacity.value = Math.min(
					current.opacity,
					uniforms.opacity.value + (current.opacity * samples) / blend
				)
				uniforms.cutoff.value = Math.min(
					current.alphaTest,
					uniforms.cutoff.value + (current.alphaTest * samples) / blend
				)
			}
			accumulate(state.baking, state.random, samples, blend)
			state.count += samples
			if (state.count >= current.frames) calibrate()
			else requestFrame()
		}

		/** A new trim or opacity, applied without re-baking. */
		const retune = () => {
			if (state.following) showLive()
			else if (state.settled) {
				applyCutoff()
				uniforms.opacity.value = live.current.props.opacity
			} else return
			live.current.invalidate()
		}

		const api: ShadowBakeApi = {
			get settled() {
				return state.settled
			},
			get texture() {
				return live.current.lightMaps.get(state.shown).texture
			},
			get cutoff() {
				return uniforms.cutoff.value as number
			},
			restart
		}
		return { api, restart, step, retune }
	})

	useImperativeHandle(ref, () => bake.api, [bake])

	// Applied live: recoloring or tinting never needs a re-bake.
	useEffect(() => {
		material.uniforms.color.value.set(props.color)
		material.uniforms.blend.value = props.colorBlend
		invalidate()
	}, [material, props.color, props.colorBlend, invalidate])

	// Bake again whenever a bake input changes. A layout effect, so a static
	// bake is complete before the first frame that shows it; the lights' new
	// props are already applied by then, since child commits land first.
	useLayoutEffect(() => {
		bake.restart()
	}, [
		bake,
		lightMaps,
		temporal,
		frames,
		scale,
		light.amount,
		light.sources,
		light.ambient,
		light.distance,
		light.intensity,
		light.bias,
		light.size,
		light.near,
		light.far,
		light.mapSize
	])

	useEffect(() => {
		bake.retune()
	}, [bake, cutoffScale, alphaTest, opacity])

	useFrame((_, delta) => bake.step(delta))

	return (
		<group>
			<group ref={lightsRef} visible={false}>
				{Array.from({ length: light.amount }, (_, index) => (
					<directionalLight
						key={index}
						castShadow
						shadow-bias={light.bias}
						shadow-mapSize={[light.mapSize, light.mapSize]}
						intensity={light.intensity / light.amount}
					>
						<orthographicCamera
							attach="shadow-camera"
							args={[
								-light.size,
								light.size,
								light.size,
								-light.size,
								light.near,
								light.far
							]}
						/>
					</directionalLight>
				))}
			</group>
			<mesh
				ref={planeRef}
				receiveShadow
				scale={scale}
				rotation={[-Math.PI / 2, 0, 0]}
				material={material}
			>
				<planeGeometry />
			</mesh>
		</group>
	)
})

AccumulativeShadowBake.displayName = 'AccumulativeShadowBake'

export default AccumulativeShadowBake
