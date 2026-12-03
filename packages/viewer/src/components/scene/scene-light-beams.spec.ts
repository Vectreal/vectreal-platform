/**
 * A scene light's beam in the air: how strongly it shows, and that it loads
 * only for a scene that has one. The drawing needs a WebGL context this
 * package's runner does not have, so its loading is a source guard.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	beamEdge,
	beamOrientation,
	beamStrength,
	coneBeamGeometry
} from './scene-light-beams'

const SRC = join(import.meta.dirname, '..', '..')
const sources = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const file = join(dir, name)
		if (statSync(file).isDirectory()) return sources(file)
		return /\.tsx?$/.test(name) && !/\.(spec|stories)\.tsx?$/.test(name)
			? [file]
			: []
	})

describe('a scene light’s beam', () => {
	it('shows as much as the haze, whatever the light’s strength', () => {
		const bright = beamStrength({ haze: 0.5, intensity: 3 })
		expect(beamStrength({ haze: 0.5, intensity: 1 })).toBe(bright)
		expect(beamStrength({ haze: 1, intensity: 1 })).toBe(2 * bright)
		expect(beamStrength({ haze: 0, intensity: 3 })).toBe(0)
	})

	it('fades out only as its light goes dark', () => {
		expect(beamStrength({ haze: 1, intensity: 0 })).toBe(0)
		expect(beamStrength({ haze: 1, intensity: 0.15 })).toBeCloseTo(
			beamStrength({ haze: 1, intensity: 1 }) / 2
		)
	})

	it('has a softer edge for a softer light', () => {
		expect(beamEdge(1)).toBeGreaterThan(beamEdge(0))
	})

	it('is a cone with its tip at the lamp, as wide as the beam at its reach', () => {
		const cone = coneBeamGeometry(90, 2)
		cone.computeBoundingBox()
		const box = cone.boundingBox!
		expect(box.max.y).toBeCloseTo(0)
		expect(box.min.y).toBeCloseTo(-2)
		// 90° across: as wide as it is long, either side.
		expect(box.max.x).toBeCloseTo(2)
	})

	it('points the cone from the lamp to its aim', () => {
		const turn = beamOrientation([0, 2, 0], [2, 2, 0])
		const axis = new Vector3(0, -1, 0).applyQuaternion(turn!)
		expect(axis.x).toBeCloseTo(1)
		expect(axis.y).toBeCloseTo(0)
		expect(axis.z).toBeCloseTo(0)
	})

	it('draws no cone for a lamp aimed at itself', () => {
		expect(beamOrientation([1, 1, 1], [1, 1, 1])).toBeNull()
	})

	it('loads apart from the viewer, only for a light whose beam shows', () => {
		const lights = readFileSync(
			join(import.meta.dirname, 'scene-lights.tsx'),
			'utf8'
		)
		expect(lights).toMatch(
			/const SceneLightBeams = lazy\(\(\) => import\('\.\/scene-light-beams'\)\)/
		)
		expect(lights).toMatch(
			/const beams = localLights\.filter\(\(light\) => light\.beamVisible\)/
		)
		// Behind its own boundary: a chunk that fails leaves the lights alone.
		expect(lights).toMatch(
			/\{beams\.length > 0 && \(\s*<LoadFailureBoundary onError=\{\(\) => undefined\}>\s*<Suspense/
		)
		// No module bundles it eagerly.
		const eager = sources(SRC)
			.filter((file) =>
				/^\s*(?:import|export)\s+(?!type\b)[^;]*['"][^'"]*scene-light-beams['"]/m.test(
					readFileSync(file, 'utf8')
				)
			)
			.map((file) => relative(SRC, file))
		expect(eager).toEqual([])
	})
})
