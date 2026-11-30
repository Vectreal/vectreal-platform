import { useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Sphere, Vector3, type Group, type PerspectiveCamera } from 'three'

import { DOME } from './camera-handles-geometry'
import { ScreenDot } from './editor-handle'
import { useEditorOverlay } from './editor-overlay'
import { worldBounds } from './model-measurement'
import { OrbitKnobHandles } from './orbit-knob-handles'
import { pointOnSphere } from './orbit-sphere-geometry'

import type { ClipExtentRegistry } from './clip-extents'
import type { SceneLightRole } from '@vctrl/core'
import type { OrbitAnchor } from '@vctrl/core/scene-camera'
import type { Object3D } from 'three'

const RADIANS = Math.PI / 180
/**
 * The dome's radius, in multiples of the model's bounding radius: just
 * outside the model at any size. Display only: studio lights are infinitely
 * far, and only their direction reaches the scene.
 */
export const DOME_RADIUS_FACTOR = 1.35
const BRIGHT_SPOT_RADIUS_PX = 4
const BRIGHT_SPOT_OPACITY = 0.3
/** What a knob caught on a bright spot adds to its label. */
const BRIGHT_SPOT_NAME = 'Bright spot'
/** No heights to catch on: the dome's base is the only level a light has. */
const NO_HEIGHTS: readonly number[] = []

/** A studio light on the dome: its angles before the environment's turn. */
export interface StudioDomeLight {
	role: SceneLightRole
	/** Its name in the knob's label ("Key light"). */
	name: string
	/** Degrees around the vertical axis, before `rotation`. */
	azimuth: number
	/** Degrees above the horizon. */
	elevation: number
}

/**
 * The studio lights a host draws on a dome over the model, to move them.
 * Angles are the scene's (`lighting.lights`), before the environment's turn.
 */
export interface StudioDome {
	/** The lights that are on. */
	lights: readonly StudioDomeLight[]
	/** The environment's turn in degrees (`lighting.environment.rotation`). */
	rotation: number
	/** The light whose settings are open: its knob shows its guides. */
	openRole: SceneLightRole | null
	/** Where the environment glows, before its turn; a knob catches on them. */
	brightSpots: readonly { azimuth: number; elevation: number }[]
}

/** A studio light's new angles, before the environment's turn. */
export interface StudioLightTurn {
	azimuth: number
	elevation: number
}

/** Degrees wrapped to [-180, 180). */
const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180

/**
 * The studio lights on a dome over the model, each a knob on the orbit
 * sphere every knob in the scene shares (`OrbitKnobHandles`). The open light
 * shows its height circle, turn arc and, on hover, the dome; the others show
 * their knob alone. Pressing a knob opens its light, and the same press drags
 * it. A drag catches on the environment's bright spots, drawn faintly on the
 * dome.
 *
 * On the editor layer and inside the clip planes, as the camera drawings are.
 */
export function StudioDomeDrawing({
	dome,
	model,
	clipExtents,
	onTurn,
	onOpen
}: {
	dome: StudioDome
	model: Object3D
	clipExtents: ClipExtentRegistry
	onTurn: (role: SceneLightRole, turn: StudioLightTurn) => void
	onOpen: (role: SceneLightRole) => void
}) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const group = useRef<Group>(null)
	const { lights, rotation, openRole, brightSpots } = dome

	const { center, radius } = useMemo(() => {
		const sphere = worldBounds(model).getBoundingSphere(new Sphere())
		return {
			center: sphere.center,
			radius: sphere.radius * DOME_RADIUS_FACTOR
		}
	}, [model])
	// The dome's extremes, for the clip planes.
	const extent = useMemo(
		() => [
			center.clone().add(new Vector3(radius, 0, 0)),
			center.clone().add(new Vector3(-radius, 0, 0)),
			center.clone().add(new Vector3(0, 0, radius)),
			center.clone().add(new Vector3(0, 0, -radius)),
			center.clone().add(new Vector3(0, radius, 0))
		],
		[center, radius]
	)
	useEditorOverlay(group, camera, extent, clipExtents)

	// The bright spots as the scene has them: turned with the environment.
	const places = useMemo(
		() =>
			brightSpots.map((spot) => ({
				azimuth: (spot.azimuth + rotation) * RADIANS,
				elevation: spot.elevation,
				name: BRIGHT_SPOT_NAME
			})),
		[brightSpots, rotation]
	)
	const spotPoints = useMemo(
		() =>
			places.map((place) =>
				pointOnSphere(center, radius, place.azimuth, place.elevation)
			),
		[center, places, radius]
	)

	return (
		<group ref={group}>
			{spotPoints.map((point, index) => (
				<ScreenDot
					key={index}
					position={point}
					radiusPx={BRIGHT_SPOT_RADIUS_PX}
					opacity={BRIGHT_SPOT_OPACITY}
					hideBehindModel
				/>
			))}
			{lights.map((light) => (
				<StudioLightKnob
					// By role, so opening a light keeps the press that opened it.
					key={light.role}
					light={light}
					rotation={rotation}
					center={center}
					radius={radius}
					places={places}
					isOpen={light.role === openRole}
					onTurn={onTurn}
					onOpen={onOpen}
				/>
			))}
		</group>
	)
}

function StudioLightKnob({
	light,
	rotation,
	center,
	radius,
	places,
	isOpen,
	onTurn,
	onOpen
}: {
	light: StudioDomeLight
	rotation: number
	center: Vector3
	radius: number
	places: readonly { azimuth: number; elevation: number; name: string }[]
	isOpen: boolean
	onTurn: (role: SceneLightRole, turn: StudioLightTurn) => void
	onOpen: (role: SceneLightRole) => void
}) {
	const position = useMemo(
		() =>
			pointOnSphere(
				center,
				radius,
				(light.azimuth + rotation) * RADIANS,
				light.elevation
			),
		[center, light.azimuth, light.elevation, radius, rotation]
	)
	const { role } = light
	return (
		<OrbitKnobHandles
			center={center}
			position={position}
			label={light.name}
			range={DOME}
			heightDetents={NO_HEIGHTS}
			places={places}
			guides={isOpen}
			onDragStart={() => {
				if (!isOpen) onOpen(role)
			}}
			onAnchor={(anchor: OrbitAnchor) =>
				onTurn(role, {
					azimuth: wrap(anchor.azimuth / RADIANS - rotation),
					elevation: anchor.elevation
				})
			}
		/>
	)
}
