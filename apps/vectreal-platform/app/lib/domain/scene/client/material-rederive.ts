import { originalPreset } from '../../../../constants/optimizations'
import { materialEditsMatch } from '../material-edits'
import { optimizationsMatch } from './optimization-inference'

import type { MaterialOverride, Optimizations } from '@vctrl/core'

/**
 * The optimizations to re-derive the document with so it carries the scene's
 * material edits, or null when it already does or those edits were asked for
 * already (a pass that failed would fail the same way again).
 *
 * The document keeps the optimizations it has: none when it is just its
 * source, since every pass starts from the source, otherwise the ones it was
 * derived from. Never the panel's unapplied settings.
 */
export const materialRederiveSettings = ({
	materials,
	derivedMaterials,
	derivedFrom,
	sourceSettings,
	alreadyRequested
}: {
	materials: readonly MaterialOverride[]
	derivedMaterials: readonly MaterialOverride[]
	derivedFrom: Optimizations
	sourceSettings: Optimizations
	alreadyRequested: boolean
}): Optimizations | null => {
	if (alreadyRequested || materialEditsMatch(materials, derivedMaterials)) {
		return null
	}
	return optimizationsMatch(derivedFrom, sourceSettings)
		? originalPreset
		: derivedFrom
}
