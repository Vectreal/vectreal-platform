/**
 * The chair story's phone stills (`scripts/capture-home-tour-stills.ts`):
 * one per station of the tour scene and per fabric. Here, so the capture
 * names its files the way the page looks them up.
 */

/** The tour scene's fabrics, as its variants name them. */
export const TOUR_STILL_FABRICS = ['Mango Velvet', 'Peacock Velvet'] as const

export type TourFabric = (typeof TOUR_STILL_FABRICS)[number]

/** The file a station's still in `fabric` is saved to. */
export const tourStillFile = (station: number, fabric: TourFabric) =>
	`tour-${station}-${fabric.toLowerCase().replaceAll(' ', '-')}.webp`
