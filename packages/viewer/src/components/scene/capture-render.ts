import {
	HalfFloatType,
	WebGLRenderTarget,
	type Camera,
	type Scene,
	type WebGLRenderer
} from 'three'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

/**
 * A capture renders off-screen at its own size, not as a crop of the canvas.
 *
 * It used to draw into a region of the live canvas and scale that region to
 * the output. Two things were lost on the way: the canvas has no antialiasing
 * of its own whenever the composer runs (it antialiases inside its buffers),
 * so every edge in the image was stair-stepped; and the region was only as
 * many pixels as the editor's viewport, often fewer than the output, so the
 * image was stretched up. A full-screen poster showed both.
 */

/** Hardware MSAA on the capture, as the composer uses on a moving frame. */
const CAPTURE_SAMPLES = 4

/** How much a capture shrinks where the full size would not fit. */
const FALLBACK_SCALE = 0.75

/**
 * Below this much device memory (GB, where the browser says), a capture
 * renders at the fallback size. A 2560x1440 capture holds about 240 MB of
 * graphics memory while it runs (four samples of half-float colour and of
 * depth, the resolve, and the output), and losing the context to it would
 * take the live viewer down too.
 */
const LOW_MEMORY_GB = 4

export interface CaptureLimits {
	/** The largest render target edge the GPU allows. */
	maxSize: number
	/** The browser reports little device memory. */
	lowMemory: boolean
}

/**
 * The size a capture renders at: the size asked for, or three quarters of it
 * (2560x1440 becomes 1920x1080) where the GPU's largest render target is too
 * small or the device is short of memory, and never past that largest size.
 */
export function resolveCaptureSize(
	requested: { width: number; height: number },
	{ maxSize, lowMemory }: CaptureLimits
): { width: number; height: number } {
	const fits = Math.max(requested.width, requested.height) <= maxSize
	const scale = fits && !lowMemory ? 1 : FALLBACK_SCALE
	const clamp = Math.min(
		1,
		maxSize / (Math.max(requested.width, requested.height) * scale)
	)
	return {
		width: Math.round(requested.width * scale * clamp),
		height: Math.round(requested.height * scale * clamp)
	}
}

/** What this GPU and device allow a capture. */
export function readCaptureLimits(gl: WebGLRenderer): CaptureLimits {
	const context = gl.getContext()
	const maxSize = Math.min(
		gl.capabilities.maxTextureSize,
		context.getParameter(context.MAX_RENDERBUFFER_SIZE) as number
	)
	const deviceMemory = (navigator as Navigator & { deviceMemory?: number })
		.deviceMemory
	return {
		maxSize,
		// Only Chromium says. Safari and Firefox don't, so a touch device that
		// doesn't say is taken to be a phone or tablet, where the full size
		// risks the context.
		lowMemory:
			deviceMemory !== undefined
				? deviceMemory < LOW_MEMORY_GB
				: matchMedia('(pointer: coarse)').matches
	}
}

/**
 * Renders the scene through `camera` off-screen at `width` x `height` and
 * returns it on a 2D canvas, ready to composite.
 *
 * Into a multisampled half-float target first, so edges are antialiased and
 * highlights keep their range; then through three's `OutputPass`, which
 * applies the renderer's own tone mapping and output colour space, as three
 * does for a draw to the canvas and does not for a draw to a target. So the
 * image reads as the canvas would, at the output's own resolution.
 *
 * The target holds colour premultiplied wherever alpha is below one: edges
 * resolved against the transparent clear, and glass blended over it. Tone
 * mapping and the sRGB curve are not linear, so the pass divides by alpha
 * first (`withStraightAlpha`) and writes straight alpha, as `ImageData` and
 * the backdrop compositing expect.
 */
export function renderCapture(
	gl: WebGLRenderer,
	scene: Scene,
	camera: Camera,
	{ width, height }: { width: number; height: number }
): HTMLCanvasElement {
	const sceneTarget = new WebGLRenderTarget(width, height, {
		samples: Math.min(CAPTURE_SAMPLES, gl.capabilities.maxSamples),
		type: HalfFloatType
	})
	// A full-screen quad needs no depth.
	const outputTarget = new WebGLRenderTarget(width, height, {
		depthBuffer: false
	})
	const outputPass = new OutputPass()
	outputPass.material.fragmentShader = withStraightAlpha(
		outputPass.material.fragmentShader
	)
	const previousTarget = gl.getRenderTarget()

	try {
		gl.setRenderTarget(sceneTarget)
		gl.clear()
		gl.render(scene, camera)
		outputPass.render(gl, outputTarget, sceneTarget, 0, false)

		const pixels = new Uint8Array(width * height * 4)
		gl.readRenderTargetPixels(outputTarget, 0, 0, width, height, pixels)
		return pixelsToCanvas(pixels, width, height)
	} finally {
		gl.setRenderTarget(previousTarget)
		sceneTarget.dispose()
		outputTarget.dispose()
		outputPass.dispose()
	}
}

const READ_TEXEL = 'gl_FragColor = texture2D( tDiffuse, vUv );'

/**
 * `OutputShader`'s fragment with the texel divided by its alpha before tone
 * mapping. Throws if three changes the line it follows, so a three upgrade
 * cannot drop it silently.
 */
export function withStraightAlpha(fragmentShader: string): string {
	if (!fragmentShader.includes(READ_TEXEL)) {
		throw new Error('OutputShader no longer reads its texel as expected')
	}
	return fragmentShader.replace(
		READ_TEXEL,
		`${READ_TEXEL}\n\tif ( gl_FragColor.a > 0.0 ) gl_FragColor.rgb /= gl_FragColor.a;`
	)
}

/**
 * The target's pixels in the order `ImageData` takes them: WebGL counts rows
 * from the bottom, an image from the top.
 */
export function toImageRows(
	pixels: Uint8Array,
	width: number,
	height: number
): Uint8ClampedArray<ArrayBuffer> {
	const rows = new Uint8ClampedArray(width * height * 4)
	const rowBytes = width * 4
	for (let row = 0; row < height; row++) {
		const from = (height - 1 - row) * rowBytes
		rows.set(pixels.subarray(from, from + rowBytes), row * rowBytes)
	}
	return rows
}

function pixelsToCanvas(
	pixels: Uint8Array,
	width: number,
	height: number
): HTMLCanvasElement {
	const canvas = document.createElement('canvas')
	canvas.width = width
	canvas.height = height
	const context = canvas.getContext('2d')
	if (!context) throw new Error('Failed to initialize capture canvas context')
	context.putImageData(
		new ImageData(toImageRows(pixels, width, height), width, height),
		0,
		0
	)
	return canvas
}
