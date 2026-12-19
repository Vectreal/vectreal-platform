import { describe, expect, it } from 'vitest'

import { fromHex, toHex } from './material-color'

describe('material colors', () => {
	// glTF stores color linear; a color input shows sRGB, so mid-gray in the
	// picker is about 0.21 in the file.
	it('reads a picked color as linear and shows a linear one as picked', () => {
		const [r] = fromHex('#808080')
		expect(r).toBeCloseTo(0.2159, 3)
		expect(toHex(fromHex('#808080'))).toBe('#808080')
		expect(toHex([1, 0, 0])).toBe('#ff0000')
	})
})
