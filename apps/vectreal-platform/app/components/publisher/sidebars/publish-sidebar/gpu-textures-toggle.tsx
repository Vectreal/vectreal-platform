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
 * On the sidebar root, beside the optimization: it changes the size the
 * Delivery summary above reports, so it sits where what ships is decided,
 * not among the viewer's settings.
 */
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
			label="GPU-compressed textures"
			description="Keeps textures compressed on the GPU, so the scene appears sooner and uses less memory, most of all on phones. Publishing takes longer. Off by default on the Original preset."
		/>
	)
}
