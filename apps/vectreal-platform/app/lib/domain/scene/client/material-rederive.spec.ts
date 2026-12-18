import { describe, expect, it } from 'vitest'

import {
	balancedPreset,
	originalPreset,
	smallestPreset
} from '../../../../constants/optimizations'
import { materialRederiveSettings } from './material-rederive'

import type { MaterialOverride } from '@vctrl/core'

const disc: MaterialOverride = {
	name: 'BrakeDisc',
	index: 0,
	fingerprint: 'a1',
	metallic: 0
}
const rougher: MaterialOverride = { ...disc, roughness: 0.6 }

const ask = (
	overrides: Partial<Parameters<typeof materialRederiveSettings>[0]>
) =>
	materialRederiveSettings({
		materials: [disc],
		derivedMaterials: [],
		derivedFrom: originalPreset,
		sourceSettings: originalPreset,
		alreadyRequested: false,
		...overrides
	})

describe('materialRederiveSettings', () => {
	it('derives an edit onto a document that is its source, with no steps', () => {
		expect(ask({})).toBe(originalPreset)
	})

	it('keeps the optimizations the document was derived with', () => {
		expect(ask({ derivedFrom: balancedPreset })).toBe(balancedPreset)
	})

	it('runs no steps over a saved, optimized source it is still equal to', () => {
		expect(
			ask({ derivedFrom: smallestPreset, sourceSettings: smallestPreset })
		).toBe(originalPreset)
	})

	// An undo or redo puts other edits in the settings than the document has.
	it('derives again when an undo changes the edits back', () => {
		expect(ask({ materials: [disc], derivedMaterials: [rougher] })).toBe(
			originalPreset
		)
	})

	it('derives nothing for edits the document carries, in any field order', () => {
		const reordered = {
			metallic: 0,
			fingerprint: 'a1',
			index: 0,
			name: 'BrakeDisc'
		}
		expect(ask({ derivedMaterials: [reordered] })).toBeNull()
	})

	it('asks for the same edits once', () => {
		expect(ask({ alreadyRequested: true })).toBeNull()
	})
})
