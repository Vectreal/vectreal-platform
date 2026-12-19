import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'

/** The cursors claimed on each canvas, latest last. */
const claims = new WeakMap<HTMLElement, Array<{ cursor: string }>>()

const show = (canvas: HTMLElement) => {
	canvas.style.cursor = claims.get(canvas)?.at(-1)?.cursor ?? ''
}

/**
 * Claims the canvas's cursor until the returned release is called. The latest
 * live claim shows, and a release takes back only its own, so a handle that
 * stops being hovered never resets the cursor another control still wants.
 * Every writer of a canvas's cursor goes through here; one that set
 * `style.cursor` itself would clear the others' on its way out.
 */
export function claimCanvasCursor(
	canvas: HTMLElement,
	cursor: string
): () => void {
	const claim = { cursor }
	const list = claims.get(canvas) ?? []
	claims.set(canvas, list)
	list.push(claim)
	show(canvas)
	return () => {
		const at = list.indexOf(claim)
		if (at >= 0) list.splice(at, 1)
		show(canvas)
	}
}

/** The viewer canvas's cursor while `cursor` is set; null claims nothing. */
export function useCanvasCursor(cursor: string | null): void {
	const canvas = useThree((state) => state.gl.domElement)
	useEffect(
		() => (cursor === null ? undefined : claimCanvasCursor(canvas, cursor)),
		[canvas, cursor]
	)
}
