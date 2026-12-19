import { describe, expect, it } from 'vitest'

import { materialShadows } from './material-extras'

describe('materialShadows', () => {
	it('casts and receives when no material says otherwise', () => {
		expect(materialShadows([{}])).toEqual({ cast: true, receive: true })
		expect(
			materialShadows([{ vectreal: { castShadow: true, receiveShadow: true } }])
		).toEqual({ cast: true, receive: true })
	})

	it("follows one material's choice", () => {
		expect(
			materialShadows([
				{ vectreal: { castShadow: false, receiveShadow: false } }
			])
		).toEqual({ cast: false, receive: false })
	})

	it('casts if any material casts, receives only if all receive', () => {
		expect(
			materialShadows([
				{ vectreal: { castShadow: false, receiveShadow: false } },
				{}
			])
		).toEqual({ cast: true, receive: false })
	})

	it('reads only an explicit no, so a source that left something else there is unchanged', () => {
		expect(
			materialShadows([
				{ vectreal: 'yes' },
				{ vectreal: null },
				{ vectreal: { castShadow: undefined, receiveShadow: 0 } }
			])
		).toEqual({ cast: true, receive: true })
	})
})
