/**
 * The controls along the bottom arrive in turn: the camera switcher first,
 * then the material variant picker, then animation playback, each with the
 * camera switcher's own entrance and a fixed step later. Pinned by reading
 * the source, as the stagger is CSS: what can break unseen is the wiring, a
 * class dropped from a control or a delay the rule no longer reads.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (file: string) =>
	readFileSync(join(import.meta.dirname, file), 'utf8')
const styles = read('../styles.css')
const picker = read('material-variant-picker.tsx')
const playback = read('animation-controls.tsx')

/** The declarations of the first rule whose selector list starts with `selector`. */
const ruleOf = (selector: string) =>
	styles.split(`${selector},`)[1]?.split('}')[0] ?? ''

const delayOf = (source: string) =>
	[...source.matchAll(/\[--vctrl-enter-delay:(\d+)ms\]/g)].map((match) =>
		Number(match[1])
	)

describe('the bottom controls enter in turn', () => {
	it('gives a control the camera switcher’s entrance, started after its delay', () => {
		const rule = ruleOf('.vctrl-viewer-stepper')
		expect(rule).toContain('.vctrl-viewer-enter')
		expect(rule).toMatch(
			/vctrl-camera-controls-in 500ms var\(--vctrl-enter-delay, 0ms\) backwards/
		)
		expect(ruleOf('.vctrl-viewer-stepper > *')).toContain(
			'calc(260ms + var(--vctrl-enter-delay, 0ms))'
		)
	})

	it('starts the variant picker a step after the camera switcher, in either form', () => {
		expect(picker).toMatch(/track:\s*'vctrl-viewer-enter /)
		expect(delayOf(picker)).toEqual([120, 120])
	})

	it('starts playback a step after the variant picker', () => {
		expect(playback).toContain('vctrl-viewer-enter')
		expect(delayOf(playback)).toEqual([240])
	})

	it('lets every control appear at once where motion is reduced', () => {
		const reduced = styles
			.split('@media (prefers-reduced-motion: reduce)')
			.map((block) => block.split('}')[0])
			.find((rule) => rule.includes('.vctrl-viewer-enter > *'))
		expect(reduced).toContain('animation: none')
	})
})
