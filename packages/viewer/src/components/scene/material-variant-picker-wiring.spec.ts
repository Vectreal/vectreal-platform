/**
 * The viewer draws its variant picker where the host asks and the model has
 * something to choose, and a press goes through the same command a host
 * sends, so `material_variant_changed` follows it. A source guard, like
 * `camera-controls-wiring.spec.ts`: the overlay needs a loaded scene.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const viewer = readFileSync(
	join(import.meta.dirname, '../../vectreal-viewer.tsx'),
	'utf8'
)
const picker = readFileSync(
	join(import.meta.dirname, '../material-variant-picker.tsx'),
	'utf8'
)

describe('the material variant picker in the viewer', () => {
	it('is off unless the host turns it on, and needs two variants', () => {
		expect(viewer).toContain('showMaterialVariantPicker = false,')
		expect(viewer).toMatch(
			/const showVariantPicker =\s+showMaterialVariantPicker && materialVariants\.variants\.length > 1/
		)
	})

	it('puts the camera switcher in the shared column with a class that takes presses', () => {
		expect(viewer).toMatch(
			/<CameraControls\s+className=\{CHROME_PLACEMENT\.cameraControls\}/
		)
	})

	it('shows what the viewer shows, with its swatches, and chooses through the command', () => {
		expect(viewer).toMatch(
			/showVariantPicker \? \(\s*<MaterialVariantPicker\s+variants=\{materialVariants\.variants\}\s+shown=\{materialVariants\.shown\}\s+swatches=\{variantSwatches\}\s+onSelect=\{selectMaterialVariant\}/
		)
		expect(viewer).toMatch(
			/executeMaterialVariant\(\{ type: 'set_material_variant', variant \}\)/
		)
	})

	it('draws swatches of the model on screen, and only while the picker shows', () => {
		expect(viewer).toMatch(
			/useVariantSwatches\(\s*displayedModel \?\? model,\s*showVariantPicker\s*\)/
		)
	})

	it('fades every switch through the canvas, the picker’s, the host’s and the embed’s alike', () => {
		// One path: the hook gates what it shows on `fade`, whoever asked.
		expect(viewer).toMatch(
			/useMaterialVariants\(\{[^}]*redraw: redrawScene,\s*fade: fadeVariant\s*\}\)/
		)
		expect(viewer).toMatch(
			/<VariantFadeCapture\s+fade=\{variantFade\}\s+holder=\{variantFadeHolder\}\s*\/>/
		)
		expect(viewer).toMatch(/<div\s+ref=\{variantFadeHolder\}/)
	})

	it('falls back to the camera switcher’s stepper, never a picker of its own', () => {
		expect(picker).toContain("import ChoiceStepper from './choice-stepper'")
		expect(picker).toMatch(/<ChoiceStepper\s+options=\{options\}/)
	})
})
