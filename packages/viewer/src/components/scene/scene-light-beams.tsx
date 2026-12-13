import { useEffect, useMemo } from 'react'
import {
	AdditiveBlending,
	Color,
	ConeGeometry,
	DoubleSide,
	FrontSide,
	Quaternion,
	ShaderMaterial,
	SphereGeometry,
	Vector3
} from 'three'

import type { ResolvedLocalLight } from '@vctrl/core'

/** The most a beam adds to a pixel, at full haze: light in air, not a solid. */
const PEAK = 0.5
/** A halo's radius, as a share of its light's reach. */
const HALO_SHARE = 0.35
/** Below this strength a beam fades with its light, so a dark lamp shows none. */
const FULL_STRENGTH = 0.3

const DOWN = new Vector3(0, -1, 0)

/*
  Half a spot's beam, in radians, as `spotHalfAngle` in `scene-lighting.ts`
  works it out for the light itself. Not imported: that module is the
  viewer's own, and importing it here would split it out of the viewer into
  a chunk of its own.
*/
const halfAngle = (beam: number) => ((beam / 2) * Math.PI) / 180

/*
  The air a light passes through, drawn additively and never into depth, so
  it brightens what is behind it and hides nothing. `uFacing` is how much a
  surface faces the viewer: high in the middle of a cone or a halo, low at
  its silhouette, so the edge fades instead of ending in a line.
*/
const VERTEX = /* glsl */ `
	varying float vAlong;
	varying float vFacing;
	uniform float uLength;
	void main() {
		vAlong = uLength > 0.0 ? clamp(-position.y / uLength, 0.0, 1.0) : 0.0;
		vec4 view = modelViewMatrix * vec4(position, 1.0);
		vec3 normal = normalize(normalMatrix * normal);
		vFacing = abs(dot(normal, normalize(-view.xyz)));
		gl_Position = projectionMatrix * view;
	}
`

const FRAGMENT = /* glsl */ `
	varying float vAlong;
	varying float vFacing;
	uniform vec3 uColor;
	uniform float uStrength;
	uniform float uEdge;
	uniform float uCone;
	void main() {
		// A cone thins out toward its reach and starts just past the lamp; a
		// halo is the same all the way round.
		float along = uCone > 0.5
			? pow(1.0 - vAlong, 1.5) * smoothstep(0.0, 0.04, vAlong)
			: 1.0;
		float alpha = uStrength * along * pow(vFacing, uEdge);
		gl_FragColor = vec4(uColor * alpha, alpha);
	}
`

/** The strength a beam is drawn at: haze, fading out with a dark lamp. */
export const beamStrength = (
	light: Pick<ResolvedLocalLight, 'haze' | 'intensity'>
) => PEAK * light.haze * Math.min(1, light.intensity / FULL_STRENGTH)

/**
 * A cone for a beam `beam` degrees wide out to `reach`: its tip at the
 * origin, opening down the -y axis to its rim.
 */
export function coneBeamGeometry(beam: number, reach: number) {
	const cone = new ConeGeometry(
		Math.tan(halfAngle(beam)) * reach,
		reach,
		48,
		1,
		true
	)
	cone.translate(0, -reach / 2, 0)
	return cone
}

/**
 * The turn that points a cone's -y axis from a lamp at `position` to its
 * aim, or null for a lamp aimed at itself, which lights no way at all.
 */
export function beamOrientation(
	[px, py, pz]: readonly [number, number, number],
	[tx, ty, tz]: readonly [number, number, number]
): Quaternion | null {
	const axis = new Vector3(tx - px, ty - py, tz - pz)
	return axis.lengthSq() > 0
		? new Quaternion().setFromUnitVectors(DOWN, axis.normalize())
		: null
}

/** How sharply a cone's or halo's edge fades: a softer light, a softer edge. */
export const beamEdge = (softness: number) => 0.6 + 2.4 * softness

/**
 * The lights the air shows (`beamVisible`), each as the shape its light
 * fills: a soft cone from a lamp shining one way, out to its reach at its
 * beam's width, and a soft halo round a lamp shining all around. Haze sets
 * how much shows; a light's own strength only fades it out as it goes dark.
 *
 * Loaded apart from the viewer, only for a scene with a visible beam, so a
 * page whose scene has none never fetches it.
 */
export default function SceneLightBeams({
	lights
}: {
	lights: ResolvedLocalLight[]
}) {
	return (
		<>
			{lights.map((light) =>
				light.type === 'spot' ? (
					<ConeBeam key={light.id} light={light} />
				) : (
					<HaloBeam key={light.id} light={light} />
				)
			)}
		</>
	)
}

function useBeamMaterial(
	light: ResolvedLocalLight,
	cone: boolean,
	length: number
) {
	const material = useMemo(
		() =>
			new ShaderMaterial({
				vertexShader: VERTEX,
				fragmentShader: FRAGMENT,
				uniforms: {
					uColor: { value: new Color() },
					uStrength: { value: 0 },
					uEdge: { value: 1 },
					uCone: { value: cone ? 1 : 0 },
					uLength: { value: 0 }
				},
				transparent: true,
				depthWrite: false,
				blending: AdditiveBlending,
				// A cone shows from inside too; a halo only from outside, or a
				// view inside it would be one flat wash.
				side: cone ? DoubleSide : FrontSide,
				toneMapped: false
			}),
		[cone]
	)
	useEffect(() => () => material.dispose(), [material])
	const { uniforms } = material
	uniforms.uColor.value.set(light.color)
	uniforms.uStrength.value = beamStrength(light)
	uniforms.uEdge.value = beamEdge(light.softness)
	uniforms.uLength.value = length
	return material
}

/** A cone from the lamp toward its aim, its tip at the lamp. */
function ConeBeam({ light }: { light: ResolvedLocalLight }) {
	const { reach, beam } = light
	const [px, py, pz] = light.position
	const [tx, ty, tz] = light.target
	const geometry = useMemo(() => coneBeamGeometry(beam, reach), [beam, reach])
	useEffect(() => () => geometry.dispose(), [geometry])
	const orientation = useMemo(
		() => beamOrientation([px, py, pz], [tx, ty, tz]),
		[px, py, pz, tx, ty, tz]
	)
	const material = useBeamMaterial(light, true, reach)
	if (!orientation) return null
	return (
		<mesh
			geometry={geometry}
			material={material}
			position={light.position}
			quaternion={orientation}
			renderOrder={2}
			frustumCulled={false}
		/>
	)
}

/** A soft ball of light round a lamp shining all around. */
function HaloBeam({ light }: { light: ResolvedLocalLight }) {
	const geometry = useMemo(() => new SphereGeometry(1, 32, 16), [])
	useEffect(() => () => geometry.dispose(), [geometry])
	const material = useBeamMaterial(light, false, 0)
	return (
		<mesh
			geometry={geometry}
			material={material}
			position={light.position}
			scale={HALO_SHARE * light.reach}
			renderOrder={2}
			frustumCulled={false}
		/>
	)
}
