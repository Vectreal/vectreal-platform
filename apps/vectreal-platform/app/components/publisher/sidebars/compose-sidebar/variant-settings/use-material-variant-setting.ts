import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import { shouldShowMaterialVariantPicker } from '../../../../../lib/domain/scene/scene-presentation'
import {
	materialVariantPreviewAtom,
	stageMaterialVariantsAtom
} from '../../../../../lib/stores/publisher-config-store'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { usePublisherViewerCapture } from '../../../publisher-viewer-capture-context'

import type { ScenePresentationSettings } from '@vctrl/core'

/** The viewer draws its picker for a model with this many variants or more. */
const PICKER_MIN_VARIANTS = 2

/** `presentation` opening on `variant`, or on the model's own materials for null. */
function withOpeningVariant(
	presentation: ScenePresentationSettings,
	variant: string | null
): ScenePresentationSettings {
	const { materialVariant: _previous, ...rest } = presentation
	return variant === null ? rest : { ...rest, materialVariant: variant }
}

/**
 * The scene's say over the model's material variants: the one it opens on
 * (`presentation.materialVariant`) and whether visitors get the viewer's
 * picker (`presentation.showMaterialVariantPicker`). The Variants tool and
 * What visitors see both write through this, so they are the same switch.
 *
 * While the picker is on, the scene opens on one of the variants: turning it
 * on picks the first when the saved one is missing or not in the model.
 */
export function useMaterialVariantSetting() {
	// The names the viewer offers, so the picker this switches is the one
	// visitors get.
	const names = useAtomValue(stageMaterialVariantsAtom).variants
	const [presentation, setPresentation] = useAtom(presentationAtom)
	const setPreview = useSetAtom(materialVariantPreviewAtom)

	const saved = presentation.materialVariant
	const opening = saved !== undefined && names.includes(saved) ? saved : null
	const pickerShown = shouldShowMaterialVariantPicker(presentation)
	const available = names.length >= PICKER_MIN_VARIANTS
	const first = names[0] ?? null

	const { commandExecutor } = usePublisherViewerCapture()
	/*
	  Told to the stage's viewer as well as through its prop: a visitor's
	  picker used on the stage holds its own choice until the prop changes,
	  and the prop does not change when it already names this variant.
	*/
	const tellStage = useCallback(
		(variant: string | null) =>
			commandExecutor.current?.execute({
				type: 'set_material_variant',
				variant
			}),
		[commandExecutor]
	)

	/** Shows `variant` on the stage while the author looks at it, unsaved. */
	const show = useCallback(
		(variant: string | null) => {
			setPreview({ variant })
			tellStage(variant)
		},
		[setPreview, tellStage]
	)

	const setOpening = useCallback(
		(variant: string | null) => {
			setPresentation((previous) => withOpeningVariant(previous, variant))
			// The stage shows what the scene now opens on.
			setPreview(null)
			tellStage(variant)
		},
		[setPresentation, setPreview, tellStage]
	)

	const setPickerShown = useCallback(
		(shown: boolean) => {
			setPresentation((previous) => {
				const next = { ...previous, showMaterialVariantPicker: shown }
				const current = previous.materialVariant
				return shown && !(current !== undefined && names.includes(current))
					? withOpeningVariant(next, first)
					: next
			})
			setPreview(null)
			tellStage(shown && opening === null ? first : opening)
		},
		[setPresentation, setPreview, tellStage, names, first, opening]
	)

	return {
		names,
		opening,
		pickerShown,
		// A picker saved on for a model that cannot have one asks for nothing.
		requiresOpening: pickerShown && available,
		available,
		show,
		setOpening,
		setPickerShown
	}
}
