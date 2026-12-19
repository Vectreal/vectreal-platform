import { describeGlbMaterials } from '@vctrl/core/material-overrides'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useMemo } from 'react'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

/**
 * The materials of the model's source, as an edit starts from them: the
 * upload, or the kept original once it is the source. For a scene saved
 * without its original, the saved model, which already carries its edits.
 * Read from the source's JSON alone, so a large model lists at once.
 */
export function useSourceMaterials(): MaterialDescription[] {
	const { optimizer } = useModelContext(true)
	const source = optimizer.getSource()
	return useMemo(() => (source ? describeGlbMaterials(source) : []), [source])
}
