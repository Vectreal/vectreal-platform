import { useEffect, useRef, useState } from 'react'

import { LastFrameCapture } from './last-frame'
import { prefersReducedMotion } from './scene/reduced-motion'

/** Puts a switched material variant on screen, given the call that does it. */
export type VariantFade = (show: () => void) => void

const FADE_MS = 250

/**
 * Lays `frame` over the canvas and fades it out while the switched variant
 * draws under it. A copy still fading is drawn into `frame` as it stands, so
 * a second switch fades from what is on screen, not from the copy before.
 */
function crossfade(frame: HTMLCanvasElement, holder: HTMLElement) {
	const context = frame.getContext('2d')
	for (const fading of holder.querySelectorAll('canvas')) {
		if (context) {
			context.globalAlpha = Number(getComputedStyle(fading).opacity)
			context.drawImage(fading, 0, 0, frame.width, frame.height)
		}
		fading.remove()
	}
	holder.append(frame)
	const fade = frame.animate([{ opacity: 1 }, { opacity: 0 }], {
		duration: FADE_MS,
		// CSS's ease-out, spelled out: the bare keyword reads as a utility class to the prefix check.
		easing: 'cubic-bezier(0, 0, 0.58, 1)',
		fill: 'forwards'
	})
	/*
	  The copy cannot follow the camera. Autorotate turns the scene well under
	  a degree in a fade, but a hand on the camera would drag the scene out from
	  under it, so a press or a wheel on the scene, or a key the viewer itself
	  takes, ends the fade. One on the picker is a switch, which fades on.
	*/
	const viewer = holder.parentElement
	const done = new AbortController()
	for (const type of ['pointerdown', 'wheel', 'keydown'])
		viewer?.addEventListener(
			type,
			({ target }) => {
				if (target === viewer || target instanceof HTMLCanvasElement)
					fade.finish()
			},
			done
		)
	fade.onfinish = () => {
		frame.remove()
		done.abort()
	}
}

/**
 * Inside the canvas: answers `fade` by copying the frame on screen before the
 * switch shows, so the old look fades into the new one rather than snapping.
 * The copy is of the drawn frame, so it holds textures and lighting alike, and
 * nothing is blended in the scene. Under reduced motion, or with nowhere to
 * lay the copy, the switch shows at once.
 */
export const VariantFadeCapture = ({
	fade,
	holder
}: {
	fade: { current: VariantFade | null }
	holder: { current: HTMLDivElement | null }
}) => {
	const [pending, setPending] = useState<{ show: () => void; id: number }>()
	const requests = useRef(0)
	useEffect(() => {
		fade.current = (show) =>
			prefersReducedMotion() || !holder.current
				? show()
				: // The latest switch wins: it replaces one still waiting for its copy.
					setPending({ show, id: ++requests.current })
		return () => {
			fade.current = null
		}
	}, [fade, holder])

	return pending ? (
		<LastFrameCapture
			// One copy per switch: a switch made after the copy was taken takes its own.
			key={pending.id}
			onCapture={(frame) => {
				// A later switch is on its way to its own copy.
				if (pending.id !== requests.current) return
				setPending(undefined)
				if (frame && holder.current) crossfade(frame, holder.current)
				pending.show()
			}}
		/>
	) : null
}
