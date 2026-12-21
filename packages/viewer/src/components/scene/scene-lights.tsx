import { useEnvironment } from '@react-three/drei'
import {
	applyBakedLights,
	drawnLightsSignature,
	ENVIRONMENT_MAP_ROOT
} from '@vctrl/core'
import { lazy, memo, Suspense, useLayoutEffect, useMemo, useState } from 'react'
import { Object3D } from 'three'

import LoadFailureBoundary from '../load-failure-boundary'
import { useCanvasEnvironmentFiles } from './scene-environment'
import {
	LIGHT_DISTANCE_FACTOR,
	lightDirection,
	litLights,
	drawnLocalLights,
	sceneIrradiance,
	shadowFilterRadius,
	studioLightSlots
} from './scene-lighting'
import SceneLocalLights from './scene-local-lights'
import { useModelMetrics } from './scene-shadows'

import type {
	EnvironmentKey,
	NormalizationOptions,
	ResolvedLighting,
	ResolvedSceneLight
} from '@vctrl/core'

/** Shadow-map resolution for a light that shadows the model. */
const SHADOW_MAP_SIZE = 2048

/** Half-extent of each light's shadow camera, in model radii. */
const SHADOW_CAMERA_FACTOR = 1.2

/**
 * The irradiance the lights are measured against while the environment's own
 * map is unavailable and a local room lights the scene instead: a uniform sky
 * of radiance 1.
 */
const FALLBACK_IRRADIANCE = Math.PI

interface SceneLightsProps {
	lighting: ResolvedLighting
	/** The environment map the lights' strength is relative to. */
	environmentFiles: string | string[]
	/**
	 * The hosted map `environmentFiles` load, for its measured light when its
	 * pixels cannot be read; null for a scene's own files.
	 */
	environmentMap: EnvironmentKey | null
	/** The model the lights aim at and shadow; sizes their shadow cameras. */
	model?: Object3D
	/**
	 * What the scene draws in place of `model`, if anything. Whichever is drawn
	 * has its baked lights applied.
	 */
	displayedModel?: Object3D
	/**
	 * The material variant the drawn model shows. A variant puts other
	 * materials on it, and baked lights are applied per material, so a new one
	 * applies them again.
	 */
	materialVariant?: null | string
	/** Re-measures the model when normalization rescales it. */
	normalizationOptions?: NormalizationOptions
	/**
	 * Keep a dark slot for every light the scene could hold, studio and
	 * local, for a host that edits them (`studioLightSlots`,
	 * `localLightSlots`): mounted from the start, so not even the first light
	 * added recompiles the materials.
	 */
	reserveLights?: boolean
}

interface LightRigProps extends Omit<
	SceneLightsProps,
	'environmentFiles' | 'environmentMap'
> {
	/** The environment's light on an up-facing surface, before its intensity. */
	irradiance: number
}

/**
 * The scene's lights. The studio lights: one directional light per light that
 * is on, lighting the model, giving it highlights and shadowing it; the
 * ground's shadow is baked from the same lights by `SceneShadows`. And the
 * local lights placed in the scene, which shadow nothing.
 *
 * A light's strength is relative to the environment, so it is measured
 * against the environment map's own light. The measurement waits for the map,
 * which the scene waits for anyway, and falls back to a uniform sky when the
 * map cannot load.
 */
const SceneLights = memo(
	({ environmentFiles, environmentMap, ...props }: SceneLightsProps) => {
		const isLit = litLights(props.lighting).length > 0
		const hasLocalLights = drawnLocalLights(props.lighting).length > 0
		const drawn = props.displayedModel ?? props.model
		const { materialVariant } = props
		// No studio light is on, so no map matches the lighting: each turns off.
		useLayoutEffect(() => {
			if (!isLit && drawn) applyBakedLights(drawn, '', 0)
		}, [isLit, drawn, materialVariant])

		if (!isLit && !hasLocalLights && !props.reserveLights) return null
		return (
			<LoadFailureBoundary
				key={String(environmentFiles)}
				onError={() => undefined}
				fallback={<LightRig {...props} irradiance={FALLBACK_IRRADIANCE} />}
			>
				<Suspense fallback={null}>
					<MeasuredLightRig
						{...props}
						environmentFiles={environmentFiles}
						environmentMap={environmentMap}
					/>
				</Suspense>
			</LoadFailureBoundary>
		)
	}
)

SceneLights.displayName = 'SceneLights'

/**
 * Reads the environment map from the loader cache `SceneEnvironment` fills, so
 * measuring it downloads nothing twice.
 */
const MeasuredLightRig = ({
	environmentFiles,
	environmentMap,
	...props
}: SceneLightsProps) => {
	const texture = useEnvironment({
		files: useCanvasEnvironmentFiles(environmentFiles)
	})
	// The table describes the hosted maps only, not a scene's own files.
	const hostedMap = String(environmentFiles).startsWith(ENVIRONMENT_MAP_ROOT)
		? environmentMap
		: null
	const irradiance = useMemo(
		() => sceneIrradiance(texture, hostedMap) ?? FALLBACK_IRRADIANCE,
		[texture, hostedMap]
	)
	return <LightRig {...props} irradiance={irradiance} />
}

/*
  A light's beam in the air loads on demand: only a scene that shows a beam
  fetches it, so an embed of a scene without one pays nothing for it.
*/
const SceneLightBeams = lazy(() => import('./scene-light-beams'))

/**
 * Every light that is on, at the environment's light. The local lights are
 * measured against the same figure as the studio lights, so they keep their
 * balance when the environment changes.
 */
const LightRig = ({
	lighting,
	irradiance,
	reserveLights = false,
	...props
}: LightRigProps) => {
	const localLights = drawnLocalLights(lighting)
	const beams = localLights.filter((light) => light.beamVisible)
	return (
		<>
			{(reserveLights || litLights(lighting).length > 0) && (
				<StudioLightRig
					{...props}
					lighting={lighting}
					irradiance={irradiance}
					reserveLights={reserveLights}
				/>
			)}
			<SceneLocalLights
				lights={localLights}
				environmentLight={irradiance * lighting.environment.intensity}
				reserve={reserveLights}
			/>
			{/* A beam that cannot load leaves the lights as they are. */}
			{beams.length > 0 && (
				<LoadFailureBoundary onError={() => undefined}>
					<Suspense fallback={null}>
						<SceneLightBeams lights={beams} />
					</Suspense>
				</LoadFailureBoundary>
			)}
		</>
	)
}

const StudioLightRig = ({
	lighting,
	model,
	displayedModel,
	materialVariant,
	normalizationOptions,
	irradiance,
	reserveLights = false
}: LightRigProps) => {
	const { radius, height } = useModelMetrics(model, normalizationOptions)
	const slots = studioLightSlots(lighting, reserveLights)
	// With no light lit, `SceneLights` turns the baked lights off.
	const isLit = litLights(lighting).length > 0
	useBakedLights(
		isLit ? (displayedModel ?? model) : undefined,
		lighting,
		irradiance * lighting.environment.intensity,
		materialVariant
	)
	// The model sits on the ground, centered under the origin, so its center
	// is half its height up.
	const center = useMemo<[number, number, number]>(
		() => [0, height / 2, 0],
		[height]
	)
	const [target] = useState(() => new Object3D())

	return (
		<>
			<primitive object={target} position={center} />
			{slots.map((light, slot) =>
				light ? (
					<SceneLight
						// By slot while reserving, so a lit slot keeps its three light
						// and shadow map whichever light it holds; by role otherwise.
						key={reserveLights ? slot : light.role}
						light={light}
						rotation={lighting.environment.rotation}
						intensity={
							light.intensity * irradiance * lighting.environment.intensity
						}
						center={center}
						radius={radius}
						target={target}
					/>
				) : (
					<EmptyLightSlot key={slot} center={center} target={target} />
				)
			)}
		</>
	)
}

/**
 * Applies the drawn model's baked lights for `lighting`, at `intensity`,
 * before the frame that shows them.
 */
function useBakedLights(
	drawn: Object3D | undefined,
	lighting: ResolvedLighting,
	intensity: number,
	materialVariant: null | string | undefined
) {
	const signature = useMemo(() => drawnLightsSignature(lighting), [lighting])
	useLayoutEffect(() => {
		if (drawn) applyBakedLights(drawn, signature, intensity)
	}, [drawn, signature, intensity, materialVariant])
}

interface SceneLightProps {
	light: ResolvedSceneLight
	rotation: number
	/** In three's units: what the light delivers to a surface facing it. */
	intensity: number
	center: [number, number, number]
	radius: number
	target: Object3D
}

const SceneLight = ({
	light,
	rotation,
	intensity,
	center,
	radius,
	target
}: SceneLightProps) => {
	const [x, y, z] = lightDirection(light, rotation)
	const distance = LIGHT_DISTANCE_FACTOR * radius
	const extent = SHADOW_CAMERA_FACTOR * radius

	return (
		<directionalLight
			position={[
				center[0] + x * distance,
				center[1] + y * distance,
				center[2] + z * distance
			]}
			target={target}
			color={light.color}
			intensity={intensity}
			castShadow
			shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
			shadow-radius={shadowFilterRadius(light.size)}
			// In world units, so it scales with the model: enough to keep curved
			// surfaces from shadowing themselves in stripes.
			shadow-normalBias={radius * 0.004}
			shadow-bias={-0.0002}
		>
			<orthographicCamera
				attach="shadow-camera"
				args={[
					-extent,
					extent,
					extent,
					-extent,
					distance - extent * 1.5,
					distance + extent * 1.5
				]}
			/>
		</directionalLight>
	)
}

/**
 * A reserved studio light with no light in it: dark, and casting a shadow
 * only so three's count of shadows stays put. Its shadow map is drawn once,
 * at a single texel, so three has a map to bind, and never again. A light
 * that fills the slot mounts in its place with a shadow of its own, since
 * three never resizes a shadow map it has drawn.
 */
const EmptyLightSlot = ({
	center,
	target
}: Pick<SceneLightProps, 'center' | 'target'>) => (
	<directionalLight
		position={center}
		target={target}
		intensity={0}
		castShadow
		shadow-mapSize={[1, 1]}
		shadow-autoUpdate={false}
		shadow-needsUpdate
	/>
)

export default SceneLights
