/**
 * The Materials tool's preset thumbnails: a sphere of each preset, rendered
 * through the viewer by `scripts/render-lighting-thumbnails.ts materials` and
 * committed under `app/assets/materials/presets`.
 * `tests/material-preset-thumbnails.spec.ts` fails while any preset has none.
 *
 * Imported, as the lighting thumbnails are, so each URL is named for its
 * content and served immutable.
 */
const THUMBNAILS = import.meta.glob<string>(
	'../../../assets/materials/presets/*.webp',
	{ eager: true, query: '?url', import: 'default' }
)

/** A preset's sphere. */
export const materialPresetThumbnail = (id: string) =>
	THUMBNAILS[`../../../assets/materials/presets/${id}.webp`]
