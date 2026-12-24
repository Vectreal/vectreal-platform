import { useSetAtom } from 'jotai/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
	NO_STAGE_MATERIAL_VARIANTS,
	stageMaterialVariantsAtom
} from '../../lib/stores/publisher-config-store'

import type { ViewerInteractionEvent } from '@vctrl/viewer'
import type { Object3D } from 'three'

type MaterialVariantChangedInteractionEvent = Extract<
	ViewerInteractionEvent,
	{ type: 'material_variant_changed' }
>

/**
 * Keeps `stageMaterialVariantsAtom` on what the stage's viewer reports for
 * `model`, the model it is given. A report belongs to the model it came
 * with: the viewer reports nothing for a model without variants, so after
 * another model arrives the last one's names must not stay listed.
 *
 * Returns the handler for the viewer's `material_variant_changed`.
 */
export function useStageMaterialVariants(model: Object3D | undefined) {
	const setStage = useSetAtom(stageMaterialVariantsAtom)
	const [report, setReport] = useState<{
		model: Object3D | undefined
		event: MaterialVariantChangedInteractionEvent
	} | null>(null)

	const stage = useMemo(
		() =>
			report && report.model === model
				? { variant: report.event.variant, variants: report.event.variants }
				: NO_STAGE_MATERIAL_VARIANTS,
		[report, model]
	)
	useEffect(() => setStage(stage), [stage, setStage])

	return useCallback(
		(event: MaterialVariantChangedInteractionEvent) =>
			setReport({ model, event }),
		[model]
	)
}
