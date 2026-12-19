/**
 * Follows the pointer over the canvas and reports the material a click there
 * would pick, so the author can see that the model can be picked from before
 * clicking it.
 *
 * - At most one lookup per frame: moves within a frame collapse into the last.
 * - `onChange` runs only when the material under the pointer changes.
 * - A press keeps what is shown, so a plain click does not flicker; a drag
 *   (orbiting the view) clears it, so it does not flash every part it sweeps
 *   over. The next plain move brings it back.
 * - `refresh` looks again where the pointer rests: for a view that moved
 *   under a still pointer (a wheel zoom, a flight), or a lookup that could
 *   not answer before. During a press it clears instead: the view moving
 *   then is an orbit, whose moves the controls capture away from the canvas.
 * - A finger has no hover, so touch is ignored.
 * - Leaving the canvas, or stopping, clears it.
 */
export function trackMaterialHover(
	canvas: HTMLElement,
	{
		placeAt,
		onChange,
		schedule = requestAnimationFrame,
		cancel = cancelAnimationFrame
	}: {
		/** The material's place in the source's list under a client point. */
		placeAt: (clientX: number, clientY: number) => number | null
		onChange: (place: number | null) => void
		schedule?: (run: () => void) => number
		cancel?: (frame: number) => void
	}
): { refresh: () => void; stop: () => void } {
	let current: number | null = null
	/** Where the pointer rests on the canvas, for a lookup; null off it. */
	let point: { x: number; y: number } | null = null
	let frame: number | null = null
	let held = false

	const show = (place: number | null) => {
		if (place === current) return
		current = place
		onChange(place)
	}
	const cancelLookUp = () => {
		if (frame !== null) cancel(frame)
		frame = null
	}
	const lookUp = () => {
		frame = null
		if (point && !held) show(placeAt(point.x, point.y))
	}
	const refresh = () => {
		if (held) {
			cancelLookUp()
			show(null)
		} else if (point) frame ??= schedule(lookUp)
	}

	const onMove = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return
		held = event.buttons !== 0
		point = { x: event.clientX, y: event.clientY }
		if (held) {
			cancelLookUp()
			show(null)
			return
		}
		refresh()
	}
	const onDown = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return
		held = true
		cancelLookUp()
	}
	const onUp = () => {
		held = false
	}
	const onLeave = () => {
		point = null
		cancelLookUp()
		show(null)
	}

	canvas.addEventListener('pointermove', onMove)
	canvas.addEventListener('pointerdown', onDown)
	canvas.addEventListener('pointerleave', onLeave)
	window.addEventListener('pointerup', onUp)
	window.addEventListener('pointercancel', onUp)
	return {
		refresh,
		stop: () => {
			canvas.removeEventListener('pointermove', onMove)
			canvas.removeEventListener('pointerdown', onDown)
			canvas.removeEventListener('pointerleave', onLeave)
			window.removeEventListener('pointerup', onUp)
			window.removeEventListener('pointercancel', onUp)
			onLeave()
		}
	}
}
