/**
 * How a camera's place around the point it looks at reads in words, the same
 * wherever it is shown: the Publisher's Position controls and the viewer's
 * in-scene camera handles.
 */

/** Turn around the model, from the front: "Front", "30° right", "Back". */
export function formatTurn(degrees: number): string {
	const rounded = Math.round(degrees)
	if (rounded === 0) return 'Front'
	if (Math.abs(rounded) >= 180) return 'Back'
	return rounded > 0 ? `${rounded}° right` : `${-rounded}° left`
}

/** Height above the model's level: "Level", "15° up", "10° down". */
export function formatHeight(degrees: number): string {
	const rounded = Math.round(degrees)
	if (rounded === 0) return 'Level'
	return rounded > 0 ? `${rounded}° up` : `${-rounded}° down`
}

/** Distance as a multiple of the model's size. */
export const formatDistance = (factor: number) => `${factor.toFixed(1)}×`
