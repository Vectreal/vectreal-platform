import { useAtomValue } from 'jotai/react'

import { inferOptimizationPreset } from '../../../lib/domain/scene'
import { documentOptimizationsAtom } from '../../../lib/stores/scene-optimization-store'
import { listEnabledKeys } from './model'
import { PRESET_META } from './panels/preset-panel'

/**
 * What the scene is optimized with, in one line: the preset and how many
 * steps it runs, or Off. Read from the document, not the drawer's settings,
 * which can hold edits that were never applied.
 */
export const useOptimizationSummary = (): string => {
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const stepCount = listEnabledKeys(optimizations).length
	if (stepCount === 0) return 'Off'
	const preset = inferOptimizationPreset(optimizations)
	const label = preset === 'custom' ? 'Custom' : PRESET_META[preset].label
	return `${label} · ${stepCount} ${stepCount === 1 ? 'step' : 'steps'}`
}
