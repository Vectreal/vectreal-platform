import {
	ENVIRONMENT_LIGHTS,
	LIGHTING_SETUPS,
	litLights,
	resolveLighting,
	type LightingSettings,
	type SceneLightRole
} from '@vctrl/core'
import { atom } from 'jotai'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { selectAtom } from 'jotai/utils'
import { useCallback, useEffect } from 'react'

import {
	balloonLightOpenAtom,
	balloonLightTurnAtom,
	balloonTurnAtom,
	isLightBalloonShownAtom,
	lightingPanelStateAtom
} from '../../../../../lib/stores/publisher-config-store'
import { LIGHT_LABELS } from './light-views'
import { withLight } from './lighting-edits'

import type { useLightingDraft } from './use-lighting-draft'
import type { LightBalloon, LightBalloonTurn } from '@vctrl/viewer'

type LightingDraft = ReturnType<typeof useLightingDraft>

/**
 * The Lighting panel's side of the light balloon: it tells the balloon what
 * to draw (its draft and the open studio light, `lightingPanelStateAtom`)
 * and applies what the balloon asks.
 *
 * A knob's drag goes through the draft's `preview`, as the Turn and Height
 * sliders do: a studio light change restarts the ground bake, so the scene
 * catches up once the drag pauses, while the balloon, drawn from the draft,
 * follows the pointer. A knob writes only its own light's angles; a grip
 * turns everything through `turn`, as the globe does. A pressed knob opens
 * its light through `open`, the panel's own navigation.
 */
export function useLightBalloonState({
	lighting,
	preview,
	openRole,
	open,
	turn: turnEverything
}: Pick<LightingDraft, 'lighting' | 'preview'> & {
	/** The studio light whose view is open, if any. */
	openRole: SceneLightRole | null
	/** Opens a studio light's view. */
	open: (role: SceneLightRole) => void
	/** Turns everything around the model to a rotation, as the globe does. */
	turn: (rotation: number) => void
}) {
	const setPanelState = useSetAtom(lightingPanelStateAtom)
	useEffect(() => {
		setPanelState({ lighting, openRole })
	}, [lighting, openRole, setPanelState])
	useEffect(() => () => setPanelState(null), [setPanelState])

	const [lightTurn, setLightTurn] = useAtom(balloonLightTurnAtom)
	useEffect(() => {
		if (!lightTurn) return
		setLightTurn(null)
		preview((prev) => withLight(prev, lightTurn.role, lightTurn.turn))
	}, [lightTurn, preview, setLightTurn])

	const [turn, setTurn] = useAtom(balloonTurnAtom)
	useEffect(() => {
		if (turn === null) return
		setTurn(null)
		turnEverything(turn)
	}, [setTurn, turn, turnEverything])

	const [opening, setOpening] = useAtom(balloonLightOpenAtom)
	useEffect(() => {
		if (!opening) return
		setOpening(null)
		open(opening)
	}, [open, opening, setOpening])

	// Nothing left waiting once the panel goes.
	useEffect(
		() => () => {
			setLightTurn(null)
			setTurn(null)
			setOpening(null)
		},
		[setLightTurn, setOpening, setTurn]
	)
}

/**
 * Each studio light's place in the setups on `map`, which its knob catches
 * on ("Setup's place"): the setups that use the scene's map, since turning or
 * moving a light leaves the setup it came from.
 */
export function setupPlacesOn(map: string): LightBalloon['setupPlaces'] {
	const cached = setupPlacesByMap.get(map)
	if (cached) return cached
	const places: Partial<
		Record<SceneLightRole, { azimuth: number; elevation: number }[]>
	> = {}
	for (const setup of LIGHTING_SETUPS) {
		const { environment, lights } = resolveLighting({
			lighting: setup.lighting
		})
		if (environment.map !== map) continue
		for (const { role, azimuth, elevation } of lights) {
			;(places[role] ??= []).push({ azimuth, elevation })
		}
	}
	setupPlacesByMap.set(map, places)
	return places
}

/** The setups are constant, so each map's places are worked out once. */
const setupPlacesByMap = new Map<string, LightBalloon['setupPlaces']>()

/** What the balloon draws for `lighting`, with `openRole`'s light open. */
export function lightBalloonOf(
	lighting: LightingSettings,
	openRole: SceneLightRole | null
): LightBalloon {
	const resolved = resolveLighting({ lighting })
	const { environment } = resolved
	return {
		// The lights the globe shows: those that give light.
		lights: litLights(resolved).map(({ role, azimuth, elevation }) => ({
			role,
			name: LIGHT_LABELS[role],
			azimuth,
			elevation
		})),
		rotation: environment.rotation,
		openRole,
		brightSpots: ENVIRONMENT_LIGHTS[environment.map],
		setupPlaces: setupPlacesOn(environment.map)
	}
}

/** Whether two balloons draw the same: lights, turn, open light and map. */
const sameBalloon = (a: LightBalloon | null, b: LightBalloon | null) =>
	a === b ||
	(a !== null &&
		b !== null &&
		a.rotation === b.rotation &&
		a.openRole === b.openRole &&
		a.brightSpots === b.brightSpots &&
		a.setupPlaces === b.setupPlaces &&
		a.lights.length === b.lights.length &&
		a.lights.every((light, index) => {
			const other = b.lights[index]
			return (
				light.role === other.role &&
				light.azimuth === other.azimuth &&
				light.elevation === other.elevation
			)
		}))

/**
 * The balloon as the editor draws it, kept the same while nothing it draws
 * changes: the panel's draft changes with every slider move (Strength,
 * Color), which would otherwise render the whole Publisher and its viewer.
 */
const lightBalloonAtom = selectAtom(
	atom((get) => {
		const panel = get(lightingPanelStateAtom)
		return get(isLightBalloonShownAtom) && panel
			? lightBalloonOf(panel.lighting, panel.openRole)
			: null
	}),
	(balloon) => balloon,
	sameBalloon
)

/**
 * The light balloon the editor draws (`lightBalloon` on the viewer), and
 * what its knobs and grips report: requests the Lighting panel applies
 * (`useLightBalloonState`). Drawn while the Lighting tool is open, outside
 * Preview and Look through.
 */
export function useLightBalloon(): {
	lightBalloon: LightBalloon | null
	onBalloonLightTurn: (role: SceneLightRole, turn: LightBalloonTurn) => void
	onBalloonLightOpen: (role: SceneLightRole) => void
	onBalloonTurn: (rotation: number) => void
} {
	const lightBalloon = useAtomValue(lightBalloonAtom)
	const setLightTurn = useSetAtom(balloonLightTurnAtom)
	const setOpening = useSetAtom(balloonLightOpenAtom)
	const setTurn = useSetAtom(balloonTurnAtom)
	return {
		lightBalloon,
		onBalloonLightTurn: useCallback(
			(role: SceneLightRole, turn: LightBalloonTurn) =>
				setLightTurn({ role, turn }),
			[setLightTurn]
		),
		onBalloonLightOpen: setOpening,
		onBalloonTurn: setTurn
	}
}
