// @vitest-environment jsdom
/**
 * The size a capture renders at, the order it draws in, and how its pixels
 * come back out of WebGL. The image itself needs a GPU: the PR measures it in
 * a browser.
 */
import {
	HalfFloatType,
	NeutralToneMapping,
	Scene,
	SRGBColorSpace,
	WebGLRenderTarget,
	type Camera,
	type WebGLRenderer
} from 'three'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	renderCapture,
	resolveCaptureSize,
	toImageRows,
	withStraightAlpha
} from './capture-render'

const POSTER = { width: 2560, height: 1440 }

describe('the capture size', () => {
	it('is the size asked for where the GPU and device can hold it', () => {
		expect(
			resolveCaptureSize(POSTER, { maxSize: 16384, lowMemory: false })
		).toEqual(POSTER)
	})

	it('falls back to 1920x1080 where the largest render target is smaller', () => {
		expect(
			resolveCaptureSize(POSTER, { maxSize: 2048, lowMemory: false })
		).toEqual({ width: 1920, height: 1080 })
	})

	it('falls back to 1920x1080 on a device short of memory', () => {
		expect(
			resolveCaptureSize(POSTER, { maxSize: 16384, lowMemory: true })
		).toEqual({ width: 1920, height: 1080 })
	})

	it('never exceeds the largest render target, keeping the shape', () => {
		expect(
			resolveCaptureSize(POSTER, { maxSize: 1024, lowMemory: false })
		).toEqual({ width: 1024, height: 576 })
	})
})

describe('the pixels read back', () => {
	it('turn WebGL rows (bottom first) into image rows (top first)', () => {
		// 1x2: bottom pixel red, top pixel blue.
		const pixels = new Uint8Array([255, 0, 0, 255, 0, 0, 255, 128])

		expect([...toImageRows(pixels, 1, 2)]).toEqual([
			0, 0, 255, 128, 255, 0, 0, 255
		])
	})
})

/*
  The scene target holds colour premultiplied by alpha at edges and in glass.
  Tone mapping and the sRGB curve are not linear, so dividing after them gave
  the wrong colour (0.2 at half alpha came out 0.70, not 0.48): the division
  has to come first, in the shader.
*/
describe("the output pass's shader", () => {
	it("divides three's texel by its alpha before tone mapping", () => {
		const shader = withStraightAlpha(new OutputPass().material.fragmentShader)

		const divide = shader.indexOf('gl_FragColor.rgb /= gl_FragColor.a')
		expect(divide).toBeGreaterThan(-1)
		expect(divide).toBeLessThan(shader.indexOf('NeutralToneMapping'))
		expect(divide).toBeLessThan(shader.indexOf('sRGBTransferOETF'))
	})

	it('refuses a shader that no longer reads its texel as expected', () => {
		expect(() => withStraightAlpha('void main() {}')).toThrow()
	})
})

describe('the off-screen render', () => {
	const previous = new WebGLRenderTarget(1, 1)
	let calls: Array<[string, unknown]>
	let gl: WebGLRenderer
	const scene = new Scene()
	const camera = {} as Camera

	beforeEach(() => {
		calls = []
		gl = {
			capabilities: { maxSamples: 8 },
			toneMapping: NeutralToneMapping,
			toneMappingExposure: 1,
			outputColorSpace: SRGBColorSpace,
			getRenderTarget: () => previous,
			setRenderTarget: (target: unknown) => calls.push(['target', target]),
			clear: () => calls.push(['clear', null]),
			render: (object: unknown) => calls.push(['render', object]),
			readRenderTargetPixels: (target: unknown) => calls.push(['read', target])
		} as unknown as WebGLRenderer
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
			putImageData: vi.fn()
		} as unknown as CanvasRenderingContext2D)
		globalThis.ImageData ??= class {
			constructor(
				readonly data: Uint8ClampedArray,
				readonly width: number,
				readonly height: number
			) {}
		} as unknown as typeof ImageData
	})

	afterEach(() => {
		vi.restoreAllMocks()
	})

	const targets = () =>
		calls.filter(([kind]) => kind === 'target').map(([, t]) => t)

	it('draws the scene into a 4x multisampled half-float target at the output size', () => {
		const canvas = renderCapture(gl, scene, camera, POSTER)

		const sceneTarget = targets()[0] as WebGLRenderTarget
		expect(sceneTarget.samples).toBe(4)
		expect(sceneTarget.texture.type).toBe(HalfFloatType)
		expect([sceneTarget.width, sceneTarget.height]).toEqual([2560, 1440])
		expect(
			calls.findIndex(([kind, o]) => kind === 'render' && o === scene)
		).toBeGreaterThan(calls.indexOf(calls.find(([, t]) => t === sceneTarget)!))
		expect([canvas.width, canvas.height]).toEqual([2560, 1440])
	})

	it('reads the image from the output pass, not the scene target, then restores the canvas', () => {
		renderCapture(gl, scene, camera, POSTER)

		const [sceneTarget, outputTarget] = targets() as WebGLRenderTarget[]
		const read = calls.find(([kind]) => kind === 'read')?.[1]
		expect(read).toBe(outputTarget)
		expect(read).not.toBe(sceneTarget)
		expect(outputTarget.depthBuffer).toBe(false)
		expect(targets().at(-1)).toBe(previous)
	})

	it('releases everything it made when the render fails', () => {
		const targetDispose = vi.spyOn(WebGLRenderTarget.prototype, 'dispose')
		const passDispose = vi.spyOn(OutputPass.prototype, 'dispose')
		gl.render = () => {
			throw new Error('context lost')
		}

		expect(() => renderCapture(gl, scene, camera, POSTER)).toThrow(
			'context lost'
		)
		expect(targetDispose).toHaveBeenCalledTimes(2)
		expect(passDispose).toHaveBeenCalledTimes(1)
		expect(targets().at(-1)).toBe(previous)
	})
})
