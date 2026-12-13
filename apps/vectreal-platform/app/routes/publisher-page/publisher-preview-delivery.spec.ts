/**
 * Preview in the Publisher shows what a visitor sees while using the scene:
 * its camera limits, its camera switcher, its animation controls, a hotspot's
 * way back. It does not stage how an embed is delivered, which the preview
 * route and embeds own (Moritz, 29 Nov, overriding #1479 for this):
 *
 * - load on click decides what an embed page downloads before a visitor asks;
 *   the Publisher's model is already loaded, and Preview, where cameras are
 *   set up and checked, always loads the scene at once;
 * - unloading off-screen frees an embed's graphics memory; in the Publisher it
 *   would unmount the canvas the tools hold.
 *
 * A source guard: the route module cannot be imported by a test.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

const APP = join(import.meta.dirname, '../..')

const raw = readFileSync(
	join(import.meta.dirname, 'publisher.$sceneId.tsx'),
	'utf8'
)
/*
  The route without comments, so a note about the rule cannot trip it. A
  line comment needs whitespace before it, so a URL or a string holding two
  slashes is left alone.
*/
const publisher = raw
	.replace(/\/\*[\s\S]*?\*\//g, '')
	.replace(/(^|\s)\/\/.*$/gm, '$1')

/** An import of the viewer's poster, static or dynamic, in raw source. */
const POSTER_IMPORT =
	/from\s+['"]@vctrl\/viewer\/poster['"]|import\(\s*['"]@vctrl\/viewer\/poster['"]/

function sourcesUnder(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) return sourcesUnder(path)
		return /\.tsx?$/.test(name) && !/\.(spec|stories)\./.test(name)
			? [path]
			: []
	})
}

describe('the publisher preview', () => {
	it('never reads the load-on-click setting', () => {
		expect(publisher).not.toMatch(
			/resolveInteractionStart\(|\.interactionStart\b/
		)
	})

	it('leaves the click-to-load poster to the preview route and embeds', () => {
		const importers = sourcesUnder(APP)
			.filter((path) => POSTER_IMPORT.test(readFileSync(path, 'utf8')))
			.map((path) => relative(APP, path))

		expect(importers.length).toBeGreaterThan(0)
		for (const path of importers) {
			expect(path).toMatch(/^components\/scene-embed\//)
		}
	})

	it('keeps its canvas when the stage leaves the view', () => {
		// As a live prop of the viewer, not a stray copy elsewhere in the route.
		const viewer = publisher.slice(
			publisher.indexOf('<ClientVectrealViewer'),
			publisher.indexOf('</ClientVectrealViewer>')
		)
		expect(viewer).toMatch(/^\s*unloadWhenOffscreen=\{false\}$/m)
	})
})
