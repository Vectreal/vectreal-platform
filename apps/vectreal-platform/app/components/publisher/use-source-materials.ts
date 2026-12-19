import { describeGlbMaterials } from '@vctrl/core/material-overrides'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue } from 'jotai/react'
import { useMemo } from 'react'

import { optimizationAtom } from '../../lib/stores/scene-optimization-store'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

/**
 * The materials of the model's source, as an edit starts from them: the
 * upload, or the kept original once it is the source. For a scene saved
 * without its original, the saved model, which already carries its edits,
 * so its materials digest as edited and edits are found without the digest,
 * as a pass finds them.
 * Read from the source's JSON alone, so a large model lists at once.
 */
export function useSourceMaterials(): {
	materials: MaterialDescription[]
	byFingerprint: boolean
} {
	const { optimizer } = useModelContext(true)
	const source = optimizer.getSource()
	const carriesEdits = useAtomValue(optimizationAtom).sourceMaterials.length > 0
	const materials = useMemo(
		() => (source ? describeGlbMaterials(source) : []),
		[source]
	)
	return { materials, byFingerprint: !carriesEdits }
}
