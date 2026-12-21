/**
 * The composer feeds `render-activity` every signal that can make a still
 * frame stale.
 *
 * A source guard rather than a behavioural test, for the same reason as
 * `center-cache-key-wiring.spec.ts`: this package's runner loads `.ts` only,
 * because components need a WebGL context. `render-activity.spec.ts` proves
 * each signal restarts the accumulation; this proves each one is connected.
 * A signal left unwired fails silently: the viewer keeps showing a converged
 * frame of a scene that has since changed.
 *
 * Renaming a local is meant to fail it - re-point the guard rather than
 * deleting it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const composer = readFileSync(
	join(import.meta.dirname, 'scene-postprocessing.tsx'),
	'utf8'
)
const viewer = readFileSync(
	join(import.meta.dirname, '..', '..', 'vectreal-viewer.tsx'),
	'utf8'
)

describe('idle convergence is told about every change', () => {
	it("treats anyone's invalidate() as activity", () => {
		expect(composer).toContain('invalidated: state.internal.frames > 0')
	})

	it('fingerprints the scene after bringing its matrices up to date', () => {
		const frame = composer.slice(composer.indexOf('useFrame((state, delta)'))
		expect(frame.indexOf('state.scene.updateMatrixWorld()')).toBeGreaterThan(-1)
		expect(frame.indexOf('state.scene.updateMatrixWorld()')).toBeLessThan(
			frame.indexOf('computeSceneSignature(state.scene)')
		)
	})

	it('holds the viewer in motion while an animation plays', () => {
		expect(composer).toContain('active: activeRef.current')
		expect(viewer).toContain('active={animation.status.active}')
	})

	it('restarts on every render of the viewer', () => {
		expect(composer).toMatch(/useEffect\(\(\) => \{\s*invalidate\(\)\s*\}\)/)
	})

	it("restarts when the host asks for a redraw through the viewer's executor", () => {
		expect(composer).toContain(
			'redrawRequest.current = () => live.current?.activity.redraw()'
		)
		expect(viewer).toContain('redrawRequest={redrawRequest}')
		expect(viewer).toContain(
			'const redrawScene = useCallback(() => redrawRequest.current?.(), [])'
		)
		expect(viewer).toMatch(
			/onCommandExecutorReady\?\.\(\{\s*execute: executeViewerCommand,\s*redraw: redrawScene\s*\}\)/
		)
	})

	// A material variant changes nothing a camera or a frame count can see.
	it('restarts when the model shows another material variant', () => {
		expect(viewer).toMatch(
			/useMaterialVariants\(\{[^}]*redraw: redrawScene[^}]*\}\)/
		)
	})
})

describe('AO held for rest runs only while the viewer is at rest', () => {
	it('enables the AO pass on accumulate frames only when held for rest', () => {
		expect(composer).toContain(
			'if (aoPass) aoPass.enabled = !aoAtRest || jittering'
		)
		expect(composer).toContain("jittering = plan.kind === 'accumulate'")
	})

	it("reaches the composer from the scene's lighting", () => {
		expect(viewer).toContain('aoAtRest={occlusion.live.atRest}')
	})
})

describe('N8AO sees a still camera while the scene render is jittered', () => {
	it('restores the camera before the AO pass is added', () => {
		expect(composer.indexOf('camera.clearViewOffset()')).toBeGreaterThan(-1)
		expect(composer.indexOf('camera.clearViewOffset()')).toBeLessThan(
			composer.indexOf('composer.addPass(aoPass)')
		)
	})

	it('draws moving frames smaller once the device cannot keep pace, and at rest sharp', () => {
		const frame = composer.slice(composer.indexOf('useFrame((state, delta)'))
		expect(frame).toContain(
			"movingScale.observe(delta, plan.kind === 'motion')"
		)
		expect(frame).toMatch(
			/if \(plan\.kind === 'motion' && movingScale\.scale < 1 && !aoInMotion\) \{/
		)
		expect(frame).toMatch(
			/current\.moving\.setBufferSize\(\s*Math\.max\(1, Math\.round\(bufferSize\.x \* movingScale\.scale\)\)/
		)
		expect(frame).toMatch(
			/if \(pipeline\.aoPass\) pipeline\.aoPass\.needsFrame = true\s*(\/\/[^\n]*\s*)*current\.moving\.render\(delta, plan, state\.internal\.priority > 1\)\s*current\.drawn = current\.moving/
		)
		// Another renderer draws over the history of whichever drew last.
		expect(
			frame.match(/current\.drawn\.accumulatePass\.presentHistory/g)
		).toHaveLength(2)
		expect(frame).not.toContain('pipeline.accumulatePass.presentHistory')
		// The smaller pipeline sizes its own buffers and never the renderer.
		const sizing = composer.slice(
			composer.indexOf('setBufferSize(width: number, height: number) {'),
			composer.indexOf('render(delta: number, plan: FramePlan')
		)
		expect(sizing).toContain(
			'for (const pass of composer.passes) pass.setSize(width, height)'
		)
		expect(sizing).not.toContain('composer.setSize')
		expect(composer).toContain('current.moving?.dispose()')
		expect(composer).toContain(
			'const movingScale = useMemo(() => createMovingFrameScale(dpr), [dpr])'
		)
	})
})
