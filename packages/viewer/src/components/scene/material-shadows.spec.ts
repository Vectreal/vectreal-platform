import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'

import { meshShadows } from './material-shadows'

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
