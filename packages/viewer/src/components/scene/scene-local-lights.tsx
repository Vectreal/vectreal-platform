import { useState } from 'react'
import { Object3D } from 'three'

import { localLightCandela, spotHalfAngle } from './scene-lighting'

import type { ResolvedLocalLight } from '@vctrl/core'

interface SceneLocalLightsProps {
	/** The lights that are on. */
	lights: ResolvedLocalLight[]
	/** The environment's light on an up-facing surface, at its brightness. */
	environmentLight: number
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
 */
const SceneLocalLights = ({
	lights,
	environmentLight
}: SceneLocalLightsProps) => (
	<>
		{lights.map((light) => (
			<SceneLocalLight
				key={light.id}
				light={light}
				intensity={localLightCandela(light, environmentLight)}
			/>
		))}
	</>
)

const SceneLocalLight = ({
	light,
	intensity
}: {
	light: ResolvedLocalLight
	intensity: number
}) => {
	const [target] = useState(() => new Object3D())

	if (light.type === 'glow') {
		return (
			<pointLight
				position={light.position}
				color={light.color}
				intensity={intensity}
				distance={light.reach}
				decay={2}
			/>
		)
	}
	return (
		<>
			<primitive object={target} position={light.target} />
			<spotLight
				position={light.position}
				target={target}
				color={light.color}
				intensity={intensity}
				distance={light.reach}
				decay={2}
				angle={spotHalfAngle(light.beam)}
				penumbra={light.softness}
			/>
		</>
	)
}

export default SceneLocalLights
