import { useState } from 'react'
import { Object3D } from 'three'

import {
	localLightCandela,
	localLightSlots,
	spotHalfAngle
} from './scene-lighting'

import type { ResolvedLocalLight } from '@vctrl/core'

interface SceneLocalLightsProps {
	/** The lights that are on. */
	lights: ResolvedLocalLight[]
	/** The environment's light on an up-facing surface, at its brightness. */
	environmentLight: number
	/**
	 * Keep a dark slot for every light the scene could hold, so adding,
	 * removing, switching or retyping one never recompiles the materials
	 * (`localLightSlots`). For a host that edits the lights.
	 */
	reserve?: boolean
}

/**
 * The scene's local lights: a point light for each Glow and a spot light for
 * each Spot, where the author placed them.
 *
 * Mounted at the scene root, not under the model's `Center`, because their
 * points are stored in the space hotspots use: after the centering and the
 * normalization scale, which nesting them would apply a second time.
 *
 * They cast no shadow, which keeps the studio lights the owners of every
 * shadow and keeps a point light's six shadow renders off phones. The baked
 * light map does not replace their light: it stands in only for the studio
 * lights.
 *
 * Keyed by slot, so a light keeps its three light object while it stays the
 * same kind, and a reserved slot's object outlives the light in it.
 */
const SceneLocalLights = ({
	lights,
	environmentLight,
	reserve = false
}: SceneLocalLightsProps) => {
	const { glows, spots } = localLightSlots(lights, reserve)
	const intensity = (light: ResolvedLocalLight | null) =>
		light ? localLightCandela(light, environmentLight) : 0
	return (
		<>
			{glows.map((light, slot) => (
				<GlowLight
					key={`glow-${slot}`}
					light={light}
					intensity={intensity(light)}
				/>
			))}
			{spots.map((light, slot) => (
				<SpotLight
					key={`spot-${slot}`}
					light={light}
					intensity={intensity(light)}
				/>
			))}
		</>
	)
}

interface SlotProps {
	/** The light in the slot, or null for a dark reserved one. */
	light: ResolvedLocalLight | null
	intensity: number
}

const GlowLight = ({ light, intensity }: SlotProps) => (
	<pointLight
		position={light?.position}
		color={light?.color}
		intensity={intensity}
		distance={light?.reach}
		decay={2}
	/>
)

const SpotLight = ({ light, intensity }: SlotProps) => {
	const [target] = useState(() => new Object3D())
	return (
		<>
			<primitive object={target} position={light?.target} />
			<spotLight
				position={light?.position}
				target={target}
				color={light?.color}
				intensity={intensity}
				distance={light?.reach}
				decay={2}
				angle={light ? spotHalfAngle(light.beam) : undefined}
				penumbra={light?.softness}
			/>
		</>
	)
}

export default SceneLocalLights
