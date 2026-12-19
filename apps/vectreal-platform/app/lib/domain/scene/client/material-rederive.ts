import { originalPreset } from '../../../../constants/optimizations'
import { materialEditsMatch } from '../material-edits'
import { optimizationsMatch } from './optimization-inference'

import type { MaterialOverride, Optimizations } from '@vctrl/core'

/**
 * The optimizations to derive the document with so it comes to carry the
 * scene's material edits, or null when nothing needs to run.
 *
 * - A derive still on its way decides: if it carries these edits, wait for
 *   it; if not, derive again with its settings, so a preset on its way is
 *   kept.
 * - Otherwise the document keeps the optimizations it has: none when it is
 *   just its source, since every pass starts from the source, else the ones
 *   it was derived from. Never the panel's unapplied settings.
 * - Edits a pass on this scene failed on are not asked for again.
 */
export const materialRederiveSettings = ({
	materials,
	derivedMaterials,
	derivedFrom,
	sourceSettings,
	pending,
	failedMaterials
}: {
	materials: readonly MaterialOverride[]
	derivedMaterials: readonly MaterialOverride[]
	derivedFrom: Optimizations
	sourceSettings: Optimizations
	pending: {
		settings: Optimizations
		materials: readonly MaterialOverride[]
	} | null
	failedMaterials: readonly MaterialOverride[] | null
}): Optimizations | null => {
	if (pending) {
		return materialEditsMatch(materials, pending.materials)
			? null
			: pending.settings
	}
	if (materialEditsMatch(materials, derivedMaterials)) return null
	if (failedMaterials && materialEditsMatch(materials, failedMaterials)) {
		return null
	}
	return optimizationsMatch(derivedFrom, sourceSettings)
		? originalPreset
		: derivedFrom
}
