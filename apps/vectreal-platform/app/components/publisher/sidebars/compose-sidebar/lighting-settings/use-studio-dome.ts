import {
	ENVIRONMENT_LIGHTS,
	litLights,
	resolveLighting,
	type SceneLightRole
} from '@vctrl/core'
import { useAtom, useAtomValue } from 'jotai/react'
import { useCallback, useMemo } from 'react'

import {
	isStudioDomeShownAtom,
	lightingToolPathAtom
} from '../../../../../lib/stores/publisher-config-store'
import { LIGHT_LABELS, lightViewId } from './light-views'
import { LIGHT_ROLES, withLight } from './lighting-edits'
import { useLightingDraft } from './use-lighting-draft'

import type { StudioDome, StudioLightTurn } from '@vctrl/viewer'

/**
 * The studio dome the editor draws while the Lighting tool is open
 * (`studioDome` on the viewer), and what its knobs do.
 *
 * The knobs follow a draft of the lighting, as the sliders do, and the scene
 * catches up once a drag pauses (`useLightingDraft`): a lighting change
 * restarts the ground bake, so a drag that reached the scene each move would
 * show a ground that never settles. A knob writes only its own light's
 * angles, as its Direction and Height sliders do, and the scene's undo takes
 * one drag as one step.
 *
 * Pressing a light's knob opens that light's view in the Lighting tool.
 */
export function useStudioDome(): {
	studioDome: StudioDome | null
	onStudioLightTurn: (role: SceneLightRole, turn: StudioLightTurn) => void
	onStudioLightOpen: (role: SceneLightRole) => void
} {
	const isShown = useAtomValue(isStudioDomeShownAtom)
	const [path, setPath] = useAtom(lightingToolPathAtom)
	const { lighting, preview } = useLightingDraft()

	const view = path[0]
	const studioDome = useMemo(() => {
		if (!isShown) return null
		const { lights, environment } = resolveLighting({ lighting })
		return {
			// The lights the globe shows: those that give light.
			lights: litLights({ lights }).map(({ role, azimuth, elevation }) => ({
				role,
				name: LIGHT_LABELS[role],
				azimuth,
				elevation
			})),
			rotation: environment.rotation,
			openRole: LIGHT_ROLES.find((role) => view === lightViewId(role)) ?? null,
			brightSpots: ENVIRONMENT_LIGHTS[environment.map]
		}
	}, [isShown, lighting, view])

	const onStudioLightTurn = useCallback(
		(role: SceneLightRole, turn: StudioLightTurn) =>
			preview((prev) => withLight(prev, role, turn)),
		[preview]
	)
	const onStudioLightOpen = useCallback(
		(role: SceneLightRole) => setPath([lightViewId(role)]),
		[setPath]
	)
	return { studioDome, onStudioLightTurn, onStudioLightOpen }
}
