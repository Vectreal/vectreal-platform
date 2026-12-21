import { applyMaterialVariant, listMaterialVariants } from '@vctrl/core'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type {
	SetMaterialVariantViewerCommand,
	ViewerInteractionEvent
} from '../types/viewer-interactions'
import type { Object3D } from 'three'

interface UseMaterialVariantsOptions {
	model?: Object3D
	/**
	 * Another rendition of `model` drawn in its place. It shows the same
	 * variant where it lists that name, and its own materials where it does not.
	 */
	displayedModel?: Object3D
	/** The host's variant: null or absent for the file's own materials. */
	variant?: null | string
	/** Receives `material_variant_changed`. */
	onInteractionEvent?: (event: ViewerInteractionEvent) => void
	/** Draws again after the materials change, which moves nothing on screen. */
	redraw: () => void
}

export interface MaterialVariantsRuntime {
	/** The variants the model on screen can show, by name. */
	variants: string[]
	/** The variant on screen, or null for the drawn model's own materials. */
	shown: null | string
	execute: (command: SetMaterialVariantViewerCommand) => void
}

/*
  A command's choice, for the model it was made on. It holds until the host
  picks a variant again or another model arrives; one made while no model is
  shown holds for the next model to arrive.
*/
interface Override {
	model: null | Object3D
	variant: null | string
}

interface Announced {
	model: Object3D
	shown: null | string
	variants: string[]
}

/**
 * Holds the viewer root's material variant wiring: which variant the model
 * shows, from the host's `variant` and the `set_material_variant` command,
 * put on the model before the frame that draws it.
 */
export function useMaterialVariants({
	model,
	displayedModel,
	variant = null,
	onInteractionEvent,
	redraw
}: UseMaterialVariantsOptions): MaterialVariantsRuntime {
	const modelVariants = useMemo(
		() => (model ? listMaterialVariants(model) : []),
		[model]
	)
	/*
	  Everything said about variants is said of the model on screen, so a
	  rendition drawn in `model`'s place answers for what it can show.
	*/
	const drawn = displayedModel ?? model
	const variants = useMemo(
		() =>
			drawn === model
				? modelVariants
				: drawn
					? listMaterialVariants(drawn)
					: [],
		[drawn, model, modelVariants]
	)
	const [override, setOverride] = useState<Override | null>(null)
	// Adjusted while rendering, so the frame that brings the change shows it.
	const [seen, setSeen] = useState({ model, variant })
	if (seen.model !== model || seen.variant !== variant) {
		setSeen({ model, variant })
		const heldForFirst =
			seen.variant === variant && override?.model === null && model
		setOverride(heldForFirst ? { model, variant: override.variant } : null)
	}
	const wanted =
		override?.model === (model ?? null) ? override.variant : variant
	// A host's name the model does not list shows the file's own materials.
	const chosen =
		wanted !== null && modelVariants.includes(wanted) ? wanted : null
	// A rendition without that name draws its own materials, not the last.
	const shown = chosen !== null && variants.includes(chosen) ? chosen : null

	const live = useRef({ onInteractionEvent, redraw, model })
	live.current = { onInteractionEvent, redraw, model }
	const announced = useRef<Announced | null>(null)

	useLayoutEffect(() => {
		if (!model) return
		const last = announced.current
		if (modelVariants.length === 0 && variants.length === 0) {
			// Once a host has heard of variants, it hears that they are gone.
			if (!last?.variants.length) return
		} else {
			/*
			  Before SceneModel's and SceneLights' own layout effects see the
			  new variant: the canvas is a renderer of its own, and commits
			  after this one. The model keeps the choice while a rendition
			  stands in for it, so it shows again when the rendition goes.
			*/
			applyMaterialVariant(model, chosen)
			if (displayedModel && displayedModel !== model) {
				applyMaterialVariant(displayedModel, shown)
			}
			live.current.redraw()
		}

		if (
			last?.model === model &&
			last.shown === shown &&
			last.variants.join('\n') === variants.join('\n')
		) {
			return
		}
		announced.current = { model, shown, variants }
		live.current.onInteractionEvent?.({
			type: 'material_variant_changed',
			variant: shown,
			variants
		})
	}, [model, displayedModel, modelVariants, variants, chosen, shown])

	// Stable, so the viewer's command executor keeps its identity.
	const execute = useCallback(
		({ variant: next }: SetMaterialVariantViewerCommand) => {
			const { model: current } = live.current
			if (
				current &&
				next !== null &&
				!listMaterialVariants(current).includes(next)
			) {
				return
			}
			setOverride({ model: current ?? null, variant: next })
		},
		[]
	)

	return { variants, shown, execute }
}
