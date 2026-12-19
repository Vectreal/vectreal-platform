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

/**
 * Whether one drawn mesh casts and receives shadows, by its materials' own
 * choices: each material's extras, as glTF-Transform's `getExtras()` or
 * three's `userData` holds them. One mesh is one shadow caster whatever its
 * materials, so it casts if any of them casts, and receives only if all of
 * them receive: a part that opted out of receiving would otherwise be
 * darkened by its neighbor's choice. GLTFLoader draws each glTF primitive as
 * its own mesh, so the bake asks this per primitive and agrees with the
 * live shadow.
 */
export function materialShadows(
	extras: readonly Readonly<Record<string, unknown>>[]
): { cast: boolean; receive: boolean } {
	return {
		cast: extras.some((holder) => chooses(holder, 'castShadow')),
		receive: extras.every((holder) => chooses(holder, 'receiveShadow'))
	}
}

const chooses = (
	holder: Readonly<Record<string, unknown>>,
	choice: keyof VectrealMaterialExtras
): boolean => {
	const stored = holder[MATERIAL_EXTRAS_KEY]
	return !(
		typeof stored === 'object' &&
		stored !== null &&
		Object.entries(stored).some(
			([key, value]) => key === choice && value === false
		)
	)
}
