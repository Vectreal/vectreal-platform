/**
 * Every material preset has its sphere.
 *
 * The Materials tool shows each preset as a sphere rendered once and
 * committed. A preset added without rerunning
 * `render-lighting-thumbnails materials` would show a broken image. The URLs
 * come from an `import.meta.glob` over the committed files, so a missing file
 * has no URL at all.
 */
import { describe, expect, it } from 'vitest'

import { MATERIAL_PRESETS } from '../app/lib/domain/scene/material-edit'
import { materialPresetThumbnail } from '../app/lib/domain/scene/material-preset-thumbnails'

describe('material preset thumbnails', () => {
	it.each(MATERIAL_PRESETS.map(({ id }) => id))('preset %s has one', (id) => {
		expect(materialPresetThumbnail(id)).toMatch(
			new RegExp(`/presets/${id}\\.webp`)
		)
	})
})
