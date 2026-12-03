/**
 * The viewer shows a bake preview in every tool while the model rests in its
 * bind pose, and while a clip poses it only inside the Lighting tool while no
 * clip plays. That it is
 * drawn as `displayedModel` is pinned in `compare-displayed-model.spec.ts`.
 *
 * A source guard: the route module cannot be imported by a test. Which preview
 * is shown, and when, is tested in `use-bake-preview.spec.tsx`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const publisher = readFileSync(
	join(import.meta.dirname, 'publisher.$sceneId.tsx'),
	'utf8'
)

describe('the publisher bake preview', () => {
	it('tells the preview which tool is open and what animation is doing', () => {
		const call = publisher.match(/useShownBake\(\{([^}]*)\}\)/)?.[1] ?? ''
		expect(call).toMatch(/isLightingOpen: openComposeTool === 'lighting'/)
		expect(call).toMatch(/\bcanAnimate,/)
		expect(call).toMatch(/isAnimating: animationStatus\.playing/)
		expect(call).toMatch(/isPosed: animationStatus\.posed/)
	})

	it('explains a finish the pose holds back, with the editor bar only', () => {
		expect(publisher).toMatch(
			/const isPlaybackNoteShown =\s*!showsVisitorChrome && !comparedModel && shownBake\.heldByPose/
		)
		expect(publisher).toMatch(/note=\{\s*isPlaybackNoteShown/)
	})

	it('counts a model as animatable when the viewer would mount its runtime', () => {
		expect(publisher).toMatch(
			/const canAnimate =\s*\(file\?\.animations\?\.length \?\? 0\) > 0 &&\s*\(Boolean\(animation\?\.enabled\) \|\|\s*Boolean\(hotspots\?\.some\(\(hotspot\) => hotspot\.linkedAnimationClipId\)\)\)/
		)
	})

	it('keeps where the orbit camera looks from, for the Lighting globe', () => {
		expect(publisher).toMatch(/onViewChange=\{setViewDirection\}/)
		expect(publisher).toMatch(/useSetAtom\(viewDirectionAtom\)/)
		const panel = readFileSync(
			join(
				import.meta.dirname,
				'../../components/publisher/sidebars/compose-sidebar/lighting-settings/lighting-settings-panel.tsx'
			),
			'utf8'
		)
		expect(panel).toMatch(/const view = useAtomValue\(viewDirectionAtom\)/)
		expect(panel).toMatch(/<LightingGlobe[^>]*view=\{view \?\? undefined\}/)
	})
})
