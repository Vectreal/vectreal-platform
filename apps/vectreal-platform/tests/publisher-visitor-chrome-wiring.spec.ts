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
			'the zoom and turn buttons',
			/showViewButtons=\{\s*showsVisitorChrome && shouldShowViewButtons\(presentation\)/
		],
		[
			'hints',
			/showInteractionHint=\{\s*showsVisitorChrome && shouldShowInteractionHint\(presentation\)/
		]
	])('%s', (_, wiring) => {
		expect(source).toMatch(wiring)
	})

	it("keeps the hint up through the author's own presses", () => {
		expect(source).toMatch(
			/showInteractionHint=\{[^}]*\}\s*(\/\/[^\n]*\n\s*)?interactionHintMode="whileEnabled"/
		)
	})

	it('shows the material variant picker as visitors see it, on the variant the scene opens on or the one the Variants tool shows', () => {
		expect(source).toMatch(
			/showMaterialVariantPicker=\{\s*showsVisitorChrome &&\s*shouldShowMaterialVariantPicker\(presentation\)\s*\}/
		)
		// The Variants tool's preview, while there is one, in place of it.
		expect(source).toMatch(
			/materialVariant=\{\s*materialVariantPreview\s*\?\s*materialVariantPreview\.variant\s*:\s*presentation\?\.materialVariant\s*\}/
		)
		// What the stage then shows, and offers, is what the sidebar lists,
		// for the model the stage is given.
		expect(source).toContain('useStageMaterialVariants(file?.model)')
		expect(source).toMatch(
			/event\.type === 'material_variant_changed'\) \{\s*reportStageMaterialVariants\(event\)/
		)
	})

	it("leaves the editor's own playback bar out meanwhile", () => {
		expect(source).toMatch(
			/const isAnimationBarShown =\s*!showsVisitorChrome &&/
		)
		expect(source).toMatch(/visible=\{isAnimationBarShown\}/)
	})

	it('centers the stage labels on the canvas left of the panel', () => {
		expect(
			source.match(
				/inset-x-0 bottom-3 flex justify-center px-3',\s*\/\/[^\n]*\n\s*isPublishViewShowing &&\s*'md:pr-\[calc\(var\(--container-detail-panel\)\+1\.75rem\)\]'/g
			)
		).toHaveLength(3)
	})

	it('outlines the control a row points at', () => {
		expect(source).toMatch(
			/showsVisitorChrome &&\s*litVisitorControl &&\s*VISITOR_CONTROLS\[litVisitorControl\]\.outline/
		)
	})

	it('keeps the canvas its size under the panel and insets the controls instead', () => {
		// Except in the phone frame, which the stage keeps clear of the panel.
		expect(source).toMatch(
			/isPublishViewShowing &&\s*!isPhoneFrame &&\s*'md:\[--vctrl-viewer-chrome-inset-right:calc\(var\(--container-detail-panel\)\+1rem\)\]'/
		)
		// The stage never pads: a narrower stage is a resized canvas.
		expect(source).not.toMatch(
			/md:pr-\[calc\(var\(--container-detail-panel\)\+1rem\)\]/
		)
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
