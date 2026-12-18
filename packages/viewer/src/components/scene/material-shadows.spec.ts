import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three'
import { Group } from 'three'
import { describe, expect, it } from 'vitest'

import {
	hideForRender,
	meshShadows,
	nonCastingMeshes
} from './material-shadows'

const material = (vectreal?: object) => {
	const result = new MeshStandardMaterial()
	if (vectreal) result.userData.vectreal = vectreal
	return result
}

describe('meshShadows', () => {
	it('casts and receives when no material says otherwise', () => {
		expect(meshShadows(new Mesh(new BoxGeometry(), material()))).toEqual({
			cast: true,
			receive: true
		})
	})

	it("follows one material's choice", () => {
		const glass = material({ castShadow: false, receiveShadow: false })
		expect(meshShadows(new Mesh(new BoxGeometry(), glass))).toEqual({
			cast: false,
			receive: false
		})
	})

	it('casts if any material casts, receives only if all receive', () => {
		const mesh = new Mesh(new BoxGeometry(), [
			material({ castShadow: false, receiveShadow: false }),
			material()
		])
		expect(meshShadows(mesh)).toEqual({ cast: true, receive: false })
	})
})

describe('a material that casts no shadow', () => {
	const model = () => {
		const group = new Group()
		const body = new Mesh(new BoxGeometry(), material())
		const glass = new Mesh(new BoxGeometry(), material({ castShadow: false }))
		group.add(body, glass)
		return { group, body, glass }
	}

	it('is hidden for the contact shadow, then put back as it was', () => {
		const { group, glass } = model()
		const hidden = new Mesh(new BoxGeometry(), material({ castShadow: false }))
		hidden.visible = false
		group.add(hidden)

		const meshes = nonCastingMeshes(group)
		expect(meshes).toEqual([glass, hidden])
		hideForRender(meshes, true)
		// A frame that threw before its restore hides them again.
		hideForRender(meshes, true)
		expect(glass.visible).toBe(false)
		hideForRender(meshes, false)
		expect([glass.visible, hidden.visible]).toEqual([true, false])
	})
})

describe('the contact shadow and non-casting materials', () => {
	it('draws between hiding them and putting them back', async () => {
		const { readFileSync } = await import('node:fs')
		const source = readFileSync(
			new URL('./scene-shadows.tsx', import.meta.url),
			'utf8'
		)
		expect(source).toMatch(
			/<NonCasters meshes=\{nonCasters\} hide \/>\s*<ContactShadows[\s\S]*?\/>\s*<NonCasters meshes=\{nonCasters\} hide=\{false\} \/>/
		)
	})

	it('counts them into the bake basis and signature', async () => {
		const { readFileSync } = await import('node:fs')
		const source = readFileSync(
			new URL('./scene-shadows.tsx', import.meta.url),
			'utf8'
		)
		expect(source).toMatch(
			/const nonCasting = measured \? nonCasters\.length : 0/
		)
		expect(source).toMatch(
			/\.\.\.\(nonCasting > 0 \? \{ nonCasting \} : \{\}\)/
		)
		expect(source).toMatch(/vertexCount,\s*nonCasting\s*\)/)
	})
})
