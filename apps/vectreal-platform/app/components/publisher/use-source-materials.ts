import { describeGlbMaterials } from '@vctrl/core/material-overrides'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue } from 'jotai/react'
import { useMemo } from 'react'

import { optimizationAtom } from '../../lib/stores/scene-optimization-store'

import type { MaterialMatch } from '../../lib/domain/scene/material-edit'
import type { MaterialDescription } from '@vctrl/core/material-overrides'

/**
 * The materials of the model's source, as an edit starts from them: the
 * upload, or the kept original once it is the source. For a scene saved
 * without its original, the saved model, which already carries its edits,
 * so an edit is found by name there, as a pass finds it.
 * Read from the source's JSON alone, so a large model lists at once.
 */
export function useSourceMaterials(): {
	materials: MaterialDescription[]
	match: MaterialMatch
} {
	const { optimizer } = useModelContext(true)
	const source = optimizer.getSource()
	const carriesEdits = useAtomValue(optimizationAtom).sourceMaterials.length > 0
	const materials = useMemo(
		() => (source ? describeGlbMaterials(source) : []),
		[source]
	)
	return { materials, match: carriesEdits ? 'name' : 'place' }
}
