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

/** One field of a plain object, or undefined for anything else. */
const field = (value: unknown, key: string): unknown =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
		? Object.entries(value).find(([name]) => name === key)?.[1]
		: undefined

/**
 * One shadow choice from a material's extras, as glTF-Transform's
 * `getExtras()`, glTF JSON's `extras` or three's `userData` holds them. Only
 * an explicit `false` is a no, so a model nobody edited, or a source that
 * left something else under the key, casts and receives as before.
 */
export const shadowChoice = (
	extras: unknown,
	choice: keyof VectrealMaterialExtras
): boolean => field(field(extras, MATERIAL_EXTRAS_KEY), choice) !== false

/**
 * Whether one drawn mesh casts and receives shadows, by its materials' own
 * choices (`shadowChoice`). One mesh is one shadow caster whatever its
 * materials, so it casts if any of them casts, and receives only if all of
 * them receive: a part that opted out of receiving would otherwise be
 * darkened by its neighbor's choice. GLTFLoader draws each glTF primitive as
 * its own mesh, so the bake asks this per primitive and agrees with the
 * live shadow.
 */
export function materialShadows(extras: readonly unknown[]): {
	cast: boolean
	receive: boolean
} {
	return {
		cast: extras.some((holder) => shadowChoice(holder, 'castShadow')),
		receive: extras.every((holder) => shadowChoice(holder, 'receiveShadow'))
	}
}
