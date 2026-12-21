import {
	describeGlbMaterialVariants,
	describeGlbMaterials,
	describeGlbTextures
} from '@vctrl/core/material-overrides'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue } from 'jotai/react'
import { useMemo } from 'react'

import { optimizationAtom } from '../../lib/stores/scene-optimization-store'

import type {
	GlbMaterialVariants,
	MaterialDescription,
	MaterialTextureInfo
} from '@vctrl/core/material-overrides'

/**
 * The materials of the model's source, as an edit starts from them: the
 * upload, or the kept original once it is the source. For a scene saved
 * without its original, the saved model, which already carries its edits,
 * so its materials digest as edited and edits are found without the digest,
 * as a pass finds them.
 * Read from the source's JSON alone, so a large model lists at once, with
 * the images each material's slots read, by the same place in the list.
 */
export function useSourceMaterials(): {
	materials: MaterialDescription[]
	textures: MaterialTextureInfo[]
	/** The source itself, for its images. */
	source: Uint8Array | null
	byFingerprint: boolean
} {
	const { optimizer } = useModelContext(true)
	const source = optimizer.getSource()
	const carriesEdits = useAtomValue(optimizationAtom).sourceMaterials.length > 0
	const materials = useMemo(
		() => (source ? describeGlbMaterials(source) : []),
		[source]
	)
	const textures = useMemo(
		() => (source ? describeGlbTextures(source) : []),
		[source]
	)
	return {
		materials,
		textures,
		source: source ?? null,
		byFingerprint: !carriesEdits
	}
}

/**
 * The source's material variants, read from its JSON as its materials are,
 * so a place in the list is a material's index in both. Null for a model
 * that declares none.
 */
export function useSourceMaterialVariants(): GlbMaterialVariants | null {
	const { optimizer } = useModelContext(true)
	const source = optimizer.getSource()
	return useMemo(
		() => (source ? describeGlbMaterialVariants(source) : null),
		[source]
	)
}
