import { patchOf, sourceValue } from './material-edit'

import type { MaterialField, MaterialPatch } from './material-edit'
import type { MaterialOverride } from '@vctrl/core'
import type { MaterialDescription } from '@vctrl/core/material-overrides'

type Rgb = [number, number, number]

/** An 8-bit sRGB level as the linear value glTF stores. */
const linear = (srgb8: number) => ((srgb8 / 255 + 0.055) / 1.055) ** 2.4

/*
  Bounds from the PBR references (Adobe's PBR guide, Filament's material
  notes), at their tolerant ends so a warning means a value is plainly off:
  a non-metal's color between 30 and 240 sRGB, a metal's at least 170.
*/
const DIELECTRIC_DARKEST = linear(30)
const DIELECTRIC_BRIGHTEST = linear(240)
const METAL_DARKEST = linear(170)
/** Where a fix puts a color: inside the bounds, at their strict ends. */
const DIELECTRIC_DARK_FIX = linear(50)
const DIELECTRIC_BRIGHT_FIX = linear(230)
const METAL_LIGHT_FIX = linear(190)
/** Below this a metal is smoother than polished chrome (about 0.05). */
const MIRROR_ROUGHNESS = 0.03
/** Metallic between these is a blend real surfaces rarely are. */
const PARTIAL_METALLIC = [0.1, 0.9] as const
/** Opacity under which a blended or cut-out material draws nothing. */
const INVISIBLE_OPACITY = 0.02
/** Under this a blended material is see-through, so glass rather than solid. */
const SEE_THROUGH = 0.9

const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/**
 * `color` at `target` luminance: scaled with its hue kept, each channel at
 * most 1, then mixed toward white for what scaling alone cannot reach (a
 * saturated red tops out at 0.21).
 */
const scaledTo = (color: Rgb, target: number): Rgb => {
	const now = luminance(color)
	const scaled =
		now > 0 ? color.map((c) => Math.min(1, (c * target) / now)) : [0, 0, 0]
	const [r, g, b] = scaled
	const reached = luminance([r, g, b])
	const toWhite = reached < target ? (target - reached) / (1 - reached) : 0
	const [x, y, z] = [r, g, b].map((c) =>
		Number((c + (1 - c) * toWhite).toFixed(4))
	)
	return [x, y, z]
}

export type MaterialWarningKind =
	| 'albedo-dark'
	| 'albedo-bright'
	| 'metallic-partial'
	| 'metallic-default'
	| 'metal-mirror'
	| 'metal-dark'
	| 'invisible'

/** One way to put a warning right, as its button names it. */
export interface MaterialFix {
	label: string
	patch: MaterialPatch
}

/** The value each warning names, beside which the panel shows it. */
const WARNING_FIELDS: { [K in MaterialWarningKind]: MaterialField } = {
	'albedo-dark': 'baseColor',
	'albedo-bright': 'baseColor',
	'metal-dark': 'baseColor',
	'metallic-partial': 'metallic',
	'metallic-default': 'metallic',
	'metal-mirror': 'roughness',
	invisible: 'opacity'
}

export interface MaterialWarning {
	kind: MaterialWarningKind
	/** The value the warning names. */
	field: MaterialField
	/** Why the value looks wrong, in one line. */
	reason: string
	/** What Apply sets: values a real surface of the kind would have. */
	fixes: MaterialFix[]
}

/** The rules alone; see `materialWarnings`. */
function rawWarnings(
	material: MaterialDescription,
	edit: MaterialOverride | undefined
): Omit<MaterialWarning, 'field'>[] {
	const value = <F extends MaterialField>(field: F) =>
		edit?.[field] ?? sourceValue(material, field)
	const metallic = value('metallic')
	const roughness = value('roughness')
	const color = value('baseColor')
	const alphaMode = value('alphaMode')
	// What the material reads once edited: a replaced texture no longer.
	const textured = {
		...material.textures,
		metallicRoughness:
			material.textures.metallicRoughness &&
			!value('removeTextures').includes('metallicRoughness')
	}
	// Blended and see-through; exporters also write solid parts as BLEND.
	const isGlass =
		material.transmission > 0 ||
		(alphaMode === 'BLEND' &&
			(value('opacity') < SEE_THROUGH || textured.baseColor))
	const isMetal = metallic >= PARTIAL_METALLIC[1]
	const lum = luminance(color)
	const darkForMetal = !textured.baseColor && lum < METAL_DARKEST
	const warnings: Omit<MaterialWarning, 'field'>[] = []
	const nonMetal: MaterialFix = {
		label: 'Make it non-metal',
		patch: patchOf('metallic', 0)
	}

	if (!textured.metallicRoughness) {
		if (metallic === 1 && roughness === 1) {
			warnings.push({
				kind: 'metallic-default',
				reason:
					'Metallic and roughness are both 1, glTF’s defaults: the exporter likely wrote no value for this material.',
				fixes: [
					nonMetal,
					// A rough metal it may be: any roughness under 1 says so.
					{ label: 'Keep it metal', patch: patchOf('roughness', 0.9) }
				]
			})
		} else if (
			metallic > PARTIAL_METALLIC[0] &&
			metallic < PARTIAL_METALLIC[1] &&
			// Metallic-flake paint is a blend under a clear coat.
			value('clearcoat') === 0
		) {
			// A dark surface is no metal, whatever it rounds to.
			const nearer = metallic >= 0.5 && !darkForMetal ? 1 : 0
			warnings.push({
				kind: 'metallic-partial',
				reason: `Metallic is ${metallic.toFixed(2)}: a surface is metal or not, so values between are rarely right.`,
				fixes: [
					nearer === 1
						? { label: 'Make it metal', patch: patchOf('metallic', 1) }
						: nonMetal
				]
			})
		}
		if (isMetal && roughness < MIRROR_ROUGHNESS) {
			warnings.push({
				kind: 'metal-mirror',
				reason: `Roughness is ${roughness.toFixed(2)} on a metal, smoother than polished chrome.`,
				fixes: [{ label: 'Roughen to 0.2', patch: patchOf('roughness', 0.2) }]
			})
		}
	}

	if (!textured.baseColor && !isGlass) {
		if (isMetal && darkForMetal) {
			warnings.push({
				kind: 'metal-dark',
				reason:
					'Too dark for a metal: every real metal reflects most light. Dark paint or rubber is a non-metal.',
				fixes: [
					{
						label: 'Lighten it',
						patch: patchOf('baseColor', scaledTo(color, METAL_LIGHT_FIX))
					},
					nonMetal
				]
			})
		} else if (!isMetal && lum < DIELECTRIC_DARKEST) {
			warnings.push({
				kind: 'albedo-dark',
				reason:
					'Darker than anything real, even charcoal: it will look like a hole under light.',
				fixes: [
					{
						label: 'Lighten it',
						patch: patchOf('baseColor', scaledTo(color, DIELECTRIC_DARK_FIX))
					}
				]
			})
		} else if (!isMetal && lum > DIELECTRIC_BRIGHTEST) {
			warnings.push({
				kind: 'albedo-bright',
				reason:
					'Brighter than anything real, even fresh snow: it will glow flat under light.',
				fixes: [
					{
						label: 'Darken it',
						patch: patchOf('baseColor', scaledTo(color, DIELECTRIC_BRIGHT_FIX))
					}
				]
			})
		}
	}

	// The opacity factor scales a texture's alpha too, so a texture is no excuse.
	const drawsNothing =
		(alphaMode === 'BLEND' && value('opacity') < INVISIBLE_OPACITY) ||
		(alphaMode === 'MASK' && value('opacity') < material.alphaCutoff)
	if (drawsNothing && material.transmission === 0) {
		warnings.push({
			kind: 'invisible',
			reason:
				alphaMode === 'MASK'
					? 'Opacity is under the cutout threshold, so this material draws nothing.'
					: 'Opacity is about 0 with transparency on, so this material draws nothing.',
			fixes: [{ label: 'Make it solid', patch: patchOf('alphaMode', 'OPAQUE') }]
		})
	}

	return warnings
}

/** How many warnings one fix may settle on its way; each changes a field. */
const SETTLE_LIMIT = 6

/**
 * `patch` with the warnings it would raise put right too, by each one's
 * first fix, so a fix never lands the material in a new warning: making a
 * white metal non-metal also darkens it out of too-bright. A warning already
 * there before is left to the author, whose choice it is, and nothing the
 * fix itself sets is changed on the way.
 */
function settled(
	material: MaterialDescription,
	edit: MaterialOverride | undefined,
	patch: MaterialPatch
): MaterialPatch {
	const before = new Set(rawWarnings(material, edit).map(({ kind }) => kind))
	let next = patch
	for (let i = 0; i < SETTLE_LIMIT; i++) {
		const raised = rawWarnings(material, {
			...base(material, edit),
			...next
		}).find(({ kind }) => !before.has(kind))
		// Never by changing a field set so far: "Make it metal" stays metal.
		const keeps = raised?.fixes.find((fix) =>
			Object.keys(fix.patch).every((field) => !(field in next))
		)
		if (!keeps) break
		next = { ...next, ...keeps.patch }
	}
	return next
}

/** The edit `patch` goes on top of, as an override a rule can read. */
const base = (
	material: MaterialDescription,
	edit: MaterialOverride | undefined
): MaterialOverride =>
	edit ?? {
		name: material.name,
		index: material.index,
		fingerprint: material.fingerprint
	}

/**
 * What looks implausible about one source material as it now stands (its
 * values with the author's `edit` on top): values a real surface does not
 * have, which an exporter left or a model was authored with. A value drawn
 * from a texture is not judged, since its factor only scales the texture,
 * and glass (transmission) is not held to the rules for opaque color.
 */
export function materialWarnings(
	material: MaterialDescription,
	edit: MaterialOverride | undefined
): MaterialWarning[] {
	return rawWarnings(material, edit).map((warning) => ({
		...warning,
		field: WARNING_FIELDS[warning.kind],
		fixes: warning.fixes.map((fix) => ({
			...fix,
			patch: settled(material, edit, fix.patch)
		}))
	}))
}

/** How many warnings a material has, without working out their fixes. */
export const materialWarningCount = (
	material: MaterialDescription,
	edit: MaterialOverride | undefined
) => rawWarnings(material, edit).length
