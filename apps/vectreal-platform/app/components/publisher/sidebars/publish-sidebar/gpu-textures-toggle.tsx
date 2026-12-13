import { Toggle } from '@shared/components/ui/toggle'
import { useAtomValue, useSetAtom } from 'jotai/react'

import { originalPreset } from '../../../../constants/optimizations'
import { optimizationsMatch } from '../../../../lib/domain/scene/client/optimization-inference'
import { withCompressTexturesForGpu } from '../../../../lib/domain/scene/scene-presentation'
import { documentOptimizationsAtom } from '../../../../lib/stores/scene-optimization-store'
import { presentationAtom } from '../../../../lib/stores/scene-settings-store'
import { useCompressesTexturesForGpu } from '../../optimization/use-publish-size-projection'

/**
 * Whether the published file keeps its textures compressed on the GPU.
 *
 * In the Publish view's Advanced item: it applies only to the published file
 * (Download never uses it), and it is a technical choice most authors leave
 * at its default. Labeled by what it does for a visitor, not by how.
 *
 * `GPU_TEXTURES_LABEL` is shared with the closed item's hint, so the two
 * name it the same way.
 */
export const GPU_TEXTURES_LABEL = 'Faster loading on phones'

export function GpuTexturesToggle() {
	// The settings the document was derived from decide the default, not
	// edits in the drawer that were never applied.
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const isOriginalPreset = optimizationsMatch(optimizations, originalPreset)
	const compressTextures = useCompressesTexturesForGpu()
	const setPresentation = useSetAtom(presentationAtom)

	return (
		<Toggle
			checked={compressTextures}
			onCheckedChange={(compressTexturesForGpu) =>
				setPresentation((previous) =>
					withCompressTexturesForGpu(previous, compressTexturesForGpu, {
						isOriginalPreset
					})
				)
			}
			label={GPU_TEXTURES_LABEL}
			description="The scene appears sooner and uses less memory on a visitor's device. Publishing takes a little longer. Off by default on the Original preset."
		/>
	)
}
