/**
 * Where a material carries the Publisher's shadow choices: its glTF
 * `extras.vectreal`, which GLTFLoader copies to `material.userData`. Kept
 * apart from the override code so the viewer reads it without loading
 * glTF-Transform.
 */
export const MATERIAL_EXTRAS_KEY = 'vectreal'

/** What a material's `extras.vectreal` may carry. Absent means yes. */
export interface VectrealMaterialExtras {
	castShadow?: boolean
	receiveShadow?: boolean
}
