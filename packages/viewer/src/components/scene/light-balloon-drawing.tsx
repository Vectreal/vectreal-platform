import { useFrame, useThree } from '@react-three/fiber'
import { formatHeight, formatTurn } from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
	Color,
	FrontSide,
	Group,
	PerspectiveCamera,
	ShaderMaterial,
	Sphere,
	Vector3
} from 'three'

import SunIcon from '../assets/sun-icon'
import TurnIcon from '../assets/turn-icon'
import { orbitAtRay, TURN_SNAP_DEGREES } from './camera-handles-geometry'
import { useEditorOverlay } from './camera-limits-drawing'
import { EditorHandle, ScreenDot, worldPerPixel } from './editor-handle'
import { GuideLine } from './guide-line'
import {
	BALLOON_RADIUS_FACTOR,
	BALLOON_RANGE,
	balloonLines,
	caughtPlace,
	latitudePoints,
	lightTurnAt,
	meridianPoints,
	turnAtRay,
	turnGripPoints,
	wrapDegrees,
	type BalloonPlace
} from './light-balloon-geometry'
import { worldBounds } from './model-measurement'
import { pointOnSphere } from './orbit-sphere-geometry'

import type { ClipExtentRegistry } from './clip-extents'
import type { EditorHandleDrag } from './editor-handle'
import type { SceneLightRole } from '@vctrl/core'
import type { Object3D } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/**
 * The balloon's wire and the line to the center: a drawing, in a neutral
 * that reads on either theme's stage, as `--muted-foreground` does.
 */
const NEUTRAL = '#8c8c8c'
const OVERLAY = { depthWrite: false, toneMapped: false } as const
const RADIANS = Math.PI / 180
const DEGREES = 180 / Math.PI
/** A detent catches within this of the knob on screen, and lets go past twice it. */
const DETENT_CATCH_PX = 8
const DETENT_RELEASE_PX = 16
// How far a press travels before it moves the light: a click on a knob opens
// its light and leaves it where it is.
const CLICK_SLOP_PX = 3
const WIRE_OPACITY = 0.18
const SELECTED_OPACITY = 0.8
const SHELL_OPACITY = 0.14
const BRIGHT_SPOT_RADIUS_PX = 9
const BRIGHT_SPOT_OPACITY = 0.3
/** The least change of view, in degrees, that moves the Turn grips. */
const GRIP_STEP_DEGREES = 1

/** A studio light on the balloon: its angles before the environment's turn. */
export interface LightBalloonLight {
	role: SceneLightRole
	/** Its name in the knob's label ("Key light"). */
	name: string
	/** Degrees around the vertical axis, before `rotation`. */
	azimuth: number
	/** Degrees above level. */
	elevation: number
}

/** A place on the balloon, before the environment's turn. */
export interface LightBalloonPlace {
	azimuth: number
	elevation: number
}

/**
 * The light balloon a host draws over the model while its lights are edited:
 * the studio lights on it, in the scene's angles (`lighting.lights`).
 */
export interface LightBalloon {
	/** The studio lights that are on. */
	lights: readonly LightBalloonLight[]
	/** The environment's turn in degrees (`lighting.environment.rotation`). */
	rotation: number
	/** The light whose settings are open: its circle and meridian light up. */
	openRole: SceneLightRole | null
	/** Where the environment is brightest; a knob catches there. */
	brightSpots: readonly LightBalloonPlace[]
	/** Each light's place in the setups on this map; its knob catches there. */
	setupPlaces: Partial<Record<SceneLightRole, readonly LightBalloonPlace[]>>
}

/** A studio light's new angles, before the environment's turn. */
export interface LightBalloonTurn {
	azimuth: number
	elevation: number
}

/** The shell's material: faint, strongest at its rim, as a soap bubble. */
function shellMaterial() {
	return new ShaderMaterial({
		uniforms: {
			color: { value: new Color(NEUTRAL) },
			opacity: { value: SHELL_OPACITY }
		},
		vertexShader: /* glsl */ `
			varying vec3 vNormal;
			varying vec3 vView;
			void main() {
				vec4 world = modelViewMatrix * vec4(position, 1.0);
				vNormal = normalize(normalMatrix * normal);
				vView = normalize(-world.xyz);
				gl_Position = projectionMatrix * world;
			}
		`,
		fragmentShader: /* glsl */ `
			uniform vec3 color;
			uniform float opacity;
			varying vec3 vNormal;
			varying vec3 vView;
			void main() {
				float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
				gl_FragColor = vec4(color, opacity * rim * rim);
			}
		`,
		transparent: true,
		depthWrite: false,
		side: FrontSide
	})
}

/**
 * The light balloon: a half sphere around the model's bounds center, a
 * little larger than the model, which the studio lights sit on. They are
 * infinitely far, so only their direction counts, and the balloon is where
 * that direction is drawn. A soft shell with a faint wire; the bright spots
 * of the environment as glows on it.
 *
 * - **Knobs** (sun): one per studio light that is on. Drag to move that
 *   light alone, as its Direction and Height sliders do; it catches on a
 *   bright spot and on its place in a setup on this map, which its label
 *   names, and Shift steps 15°. Pressing one opens its light.
 * - **Turn grips**: two, on the base ring at its left and right edge as you
 *   see it. Dragging either turns the environment and every light together,
 *   as the sidebar's globe does.
 * - The open light's circle and meridian are orange, with a dashed neutral
 *   line to the center: it lights from there.
 *
 * Lines are drawings and guides only: no line takes a press. On the editor
 * layer and inside the clip planes, as the camera drawings are.
 */
export function LightBalloonDrawing({
	balloon,
	model,
	clipExtents,
	onLightTurn,
	onLightOpen,
	onTurn
}: {
	balloon: LightBalloon
	model: Object3D
	clipExtents: ClipExtentRegistry
	onLightTurn: (role: SceneLightRole, turn: LightBalloonTurn) => void
	onLightOpen: (role: SceneLightRole) => void
	onTurn: (rotation: number) => void
}) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const group = useRef<Group>(null)
	const { lights, rotation, openRole, brightSpots, setupPlaces } = balloon

	const { center, radius } = useMemo(() => {
		const sphere = worldBounds(model).getBoundingSphere(new Sphere())
		return {
			center: sphere.center,
			radius: (sphere.radius || 1) * BALLOON_RADIUS_FACTOR
		}
	}, [model])
	const wire = useMemo(() => balloonLines(center, radius), [center, radius])
	const shell = useMemo(shellMaterial, [])
	// Passed as a prop, which R3F leaves to its owner to dispose.
	useEffect(() => () => shell.dispose(), [shell])

	// The balloon's extremes, for the clip planes.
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

	// The places a knob catches on, as the scene has them: turned.
	const turned = (place: LightBalloonPlace, name: string): BalloonPlace => ({
		azimuth: wrapDegrees(place.azimuth + rotation),
		elevation: place.elevation,
		name
	})
	const spots = useMemo(
		() =>
			brightSpots.map((spot) => ({
				azimuth: wrapDegrees(spot.azimuth + rotation),
				elevation: spot.elevation,
				name: 'Bright spot'
			})),
		[brightSpots, rotation]
	)
	const spotPoints = useMemo(
		() =>
			spots.map((spot) =>
				pointOnSphere(center, radius, spot.azimuth * RADIANS, spot.elevation)
			),
		[center, radius, spots]
	)

	return (
		<group ref={group}>
			<mesh position={center} material={shell} renderOrder={-1}>
				<sphereGeometry
					args={[radius, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]}
				/>
			</mesh>
			{wire.map((points, index) => (
				<GuideLine
					key={index}
					points={points}
					color={NEUTRAL}
					lineWidth={1}
					transparent
					opacity={WIRE_OPACITY}
					{...OVERLAY}
				/>
			))}
			{spotPoints.map((point, index) => (
				<ScreenDot
					key={index}
					position={point}
					radiusPx={BRIGHT_SPOT_RADIUS_PX}
					opacity={BRIGHT_SPOT_OPACITY}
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
					places={[
						...spots,
						...(setupPlaces[light.role] ?? []).map((place) =>
							turned(place, "Setup's place")
						)
					]}
					isOpen={light.role === openRole}
					occluder={model}
					onLightTurn={onLightTurn}
					onLightOpen={onLightOpen}
				/>
			))}
			<TurnGrips
				center={center}
				radius={radius}
				rotation={rotation}
				onTurn={onTurn}
			/>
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
	occluder,
	onLightTurn,
	onLightOpen
}: {
	light: LightBalloonLight
	rotation: number
	center: Vector3
	radius: number
	places: readonly BalloonPlace[]
	isOpen: boolean
	occluder: Object3D
	onLightTurn: (role: SceneLightRole, turn: LightBalloonTurn) => void
	onLightOpen: (role: SceneLightRole) => void
}) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const azimuth = wrapDegrees(light.azimuth + rotation)
	const position = useMemo(
		() => pointOnSphere(center, radius, azimuth * RADIANS, light.elevation),
		[azimuth, center, light.elevation, radius]
	)
	const circle = useMemo(
		() => latitudePoints(center, radius, light.elevation),
		[center, light.elevation, radius]
	)
	const meridian = useMemo(
		() => meridianPoints(center, radius, azimuth * RADIANS),
		[azimuth, center, radius]
	)

	// The place a drag is caught on, held until it pulls clear.
	const held = useRef<BalloonPlace | null>(null)
	const [caught, setCaught] = useState<BalloonPlace | null>(null)
	const { role } = light

	// Where the press first moved, on the line through the knob, until it
	// has moved far enough to be a drag.
	const pressedAt = useRef<Vector3 | null>(null)
	const isMoving = useRef(false)
	const drag = ({ ray, shiftKey }: EditorHandleDrag) => {
		if (!isMoving.current) {
			const near = ray.closestPointToPoint(position, new Vector3())
			pressedAt.current ??= near
			const movedPx =
				near.distanceTo(pressedAt.current) /
				worldPerPixel(camera, position, viewportHeight)
			if (movedPx < CLICK_SLOP_PX) return
			isMoving.current = true
		}
		// Unstepped here: Shift steps the light's own angles, in `lightTurnAt`.
		const reached = orbitAtRay(ray, center, position, {
			snap: false,
			range: BALLOON_RANGE
		})
		const next = {
			azimuth: reached.azimuth * DEGREES,
			elevation: reached.elevation
		}
		if (!shiftKey) {
			const degreesPerPx =
				(worldPerPixel(camera, position, viewportHeight) / radius) * DEGREES
			held.current = caughtPlace(
				next,
				places,
				DETENT_CATCH_PX * degreesPerPx,
				DETENT_RELEASE_PX * degreesPerPx,
				held.current
			)
		} else {
			held.current = null
		}
		setCaught(held.current)
		onLightTurn(
			role,
			lightTurnAt(held.current ?? next, rotation, shiftKey, TURN_SNAP_DEGREES)
		)
	}

	// Its own Direction and Height, as its sliders read them.
	const label = `${light.name}: ${formatTurn(light.azimuth)}, ${formatHeight(light.elevation)}${caught ? ` · ${caught.name}` : ''}`

	return (
		<group>
			{isOpen && (
				<>
					<GuideLine
						points={circle}
						color={COLOR}
						lineWidth={1}
						transparent
						opacity={SELECTED_OPACITY}
						{...OVERLAY}
					/>
					<GuideLine
						points={meridian}
						color={COLOR}
						lineWidth={1}
						transparent
						opacity={SELECTED_OPACITY}
						{...OVERLAY}
					/>
					<GuideLine
						points={[position, center]}
						color={NEUTRAL}
						lineWidth={1}
						dashed
						dashSize={radius * 0.04}
						gapSize={radius * 0.03}
						{...OVERLAY}
					/>
				</>
			)}
			<EditorHandle
				position={position}
				label={label}
				icon={SunIcon}
				occluder={occluder}
				onDragStart={() => {
					held.current = null
					pressedAt.current = null
					isMoving.current = false
					if (!isOpen) onLightOpen(role)
				}}
				onDrag={drag}
				onDragEnd={() => setCaught(null)}
			/>
		</group>
	)
}

/**
 * The two Turn grips, at the base ring's left and right edge as the view
 * sees it. They move only when the view has turned a degree, so the scene
 * renders nothing new while it holds still.
 */
function TurnGrips({
	center,
	radius,
	rotation,
	onTurn
}: {
	center: Vector3
	radius: number
	rotation: number
	onTurn: (rotation: number) => void
}) {
	const camera = useThree((state) => state.camera)
	const turnOf = (eye: Vector3) =>
		Math.round(Math.atan2(eye.x - center.x, eye.z - center.z) * DEGREES)
	// Read at once, so the grips mount with the rest of the balloon and its
	// overlay puts them on the editor layer.
	const [viewTurn, setViewTurn] = useState(() => turnOf(camera.position))
	useFrame(({ camera }) => {
		const turn = turnOf(camera.position)
		if (Math.abs(turn - viewTurn) >= GRIP_STEP_DEGREES) setViewTurn(turn)
	})
	const grips = useMemo(() => {
		const eye = pointOnSphere(center, 1, viewTurn * RADIANS, 0)
		return turnGripPoints(center, radius, eye)
	}, [center, radius, viewTurn])

	// Where a drag began: the turn under the pointer and the scene's then.
	const start = useRef<{ pointer: number; rotation: number } | null>(null)
	const drag = ({ ray }: EditorHandleDrag) => {
		const pointer = turnAtRay(ray, center)
		start.current ??= { pointer, rotation }
		onTurn(
			wrapDegrees(
				start.current.rotation + wrapDegrees(pointer - start.current.pointer)
			)
		)
	}
	const label = `Turn everything: ${Math.round(wrapDegrees(rotation))}°`

	return (
		<>
			{grips.map((grip, index) => (
				<EditorHandle
					key={index}
					position={grip}
					label={label}
					icon={TurnIcon}
					secondary
					onDragStart={() => {
						start.current = null
					}}
					onDrag={drag}
				/>
			))}
		</>
	)
}
