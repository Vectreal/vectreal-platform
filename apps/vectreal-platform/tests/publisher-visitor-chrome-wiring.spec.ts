/**
 * The Publisher's canvas draws every visitor control from one flag,
 * `showsVisitorChromeAtom` (Preview, or the Publish view open), and outlines
 * the control a row in What visitors see points at.
 *
 * A source guard: a route module cannot be imported by a test (it reads the
 * database at module scope), and the atom's and the section's own specs keep
 * passing while the props that use them are deleted.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const source = readFileSync(
	join(
		import.meta.dirname,
		'../app/routes/publisher-page/publisher.$sceneId.tsx'
	),
	'utf8'
)

describe("the Publisher's canvas draws the visitor controls", () => {
	it('from the one flag', () => {
		expect(source).toContain(
			'const showsVisitorChrome = useAtomValue(showsVisitorChromeAtom)'
		)
	})

	it.each([
		['playback', /showAnimationControls=\{showsVisitorChrome\}/],
		['the camera switcher', /showCameraControls=\{showsVisitorChrome\}/],
		[
			'the way back from a hotspot',
			/showSceneViewReturn=\{\s*showsVisitorChrome && shouldShowSceneViewReturn\(presentation\)/
		],
		[
			'the info button',
			/popover=\{\s*showsVisitorChrome && shouldShowInfoPopover\(presentation\) \?/
		],
		[
			'full screen',
			/showFullscreenButton=\{\s*showsVisitorChrome && shouldShowFullscreenButton\(presentation\)/
		],
		[
			'hints',
			/showInteractionHint=\{\s*showsVisitorChrome && shouldShowInteractionHint\(presentation\)/
		]
	])('%s', (_, wiring) => {
		expect(source).toMatch(wiring)
	})

	it("leaves the editor's own playback bar out meanwhile", () => {
		expect(source).toMatch(/visible=\{\s*!showsVisitorChrome &&/)
	})

	it('outlines the control a row points at', () => {
		expect(source).toMatch(
			/showsVisitorChrome &&\s*litVisitorControl &&\s*VISITOR_CONTROLS\[litVisitorControl\]\.outline/
		)
	})

	it('narrows the canvas beside the panel in the Publish view, in one step', () => {
		expect(source).toMatch(
			/isPublishViewShowing &&\s*'md:pr-\[calc\(var\(--container-detail-panel\)\+1rem\)\]'/
		)
	})

	it("anchors the viewer's controls to the viewer, so they follow the narrowed canvas", () => {
		expect(source).toMatch(/<ClientVectrealViewer[^>]*?className="relative"/)
	})
})

describe('the editor steps aside wherever the visitor controls show', () => {
	it("takes the view cube off the info button's corner, in Preview too", () => {
		const scene = readFileSync(
			join(
				import.meta.dirname,
				'../app/components/publisher/publisher-editor-scene.tsx'
			),
			'utf8'
		)
		expect(scene).toMatch(/!showsVisitorChrome && \(?\s*<PublisherViewCube/)
	})
})
