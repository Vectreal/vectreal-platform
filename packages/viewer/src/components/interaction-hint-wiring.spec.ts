/**
 * The first-time hint is reached from the viewer, off unless a surface turns
 * it on, worded from the same keys the viewer announces, and withdrawn by a
 * host's `set_interaction_hint`.
 *
 * A source guard, like `scene-view-return-wiring.spec.ts`: this runner cannot
 * mount the viewer, and the hook's and wording's own specs keep passing while
 * the lines that use them are deleted.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const source = readFileSync(
	join(import.meta.dirname, '..', 'vectreal-viewer.tsx'),
	'utf8'
)

describe('the interaction hint is wired into the viewer', () => {
	it('is off unless a surface turns it on', () => {
		expect(source).toContain('showInteractionHint = false,')
	})

	it('waits for the scene and its tap, and lets a host command decide over the prop', () => {
		const hook = source.slice(source.indexOf('useInteractionHint({'))
		expect(hook).toMatch(
			/enabled: interactionHintOverride \?\? showInteractionHint,[^]*?ready: loadingState === 'ready' && !inputLocked,\s*container/
		)
		expect(source).toMatch(
			/case 'set_interaction_hint':\s*setInteractionHintOverride\(command\.enabled\)/
		)
	})

	it("words it from the keys the viewer takes, in the viewer's words", () => {
		expect(source).toMatch(
			/const messages = useResolvedViewerMessages\(locale, messageOverrides\)/
		)
		expect(source).toMatch(
			/describeInteraction\(\s*viewerKeys,\s*interactionHint\.input,\s*messages\s*\)/
		)
		expect(source).toMatch(
			/<ViewerMessagesContext\.Provider value=\{messages\}>/
		)
	})

	it('hands it to the overlay only while it is visible and has something to say', () => {
		expect(source).toMatch(
			/interactionHint=\{\s*interactionHint\.visible && interactionHintText \? \(\s*<InteractionHint\s+text=\{interactionHintText\}/
		)
	})

	it('raises it above the camera switcher whenever the switcher shows', () => {
		expect(source).toMatch(
			/<InteractionHint\s+text=\{interactionHintText\}\s+rowsBelow=\{\s*\(\(showVariantPicker \? 1 : 0\) \+\s*\(showCameraSwitcher \? 1 : 0\)\) as 0 \| 1 \| 2\s*\}/
		)
		expect(source).toMatch(/cameraControls=\{\s*showCameraSwitcher \?/)
	})

	it('lets the hand play only where the scene turns, and not by itself', () => {
		expect(source).toMatch(
			/useInteractionHint\(\{[^]*?demo: viewerKeys\.rotate && !autoRotating,/
		)
		expect(source).toMatch(
			/const autoRotating =\s*\(autoRotateOverride !== null\s*\?\s*autoRotateOverride\.enabled\s*:\s*activeMotion\.autoRotate && !activeConstraints\.azimuth\.relative\) &&\s*!prefersReducedMotion\(\)/
		)
	})

	it("takes the host's mode, once per page view unless it asks otherwise", () => {
		expect(source).toMatch(/interactionHintMode = 'once',/)
		expect(source).toMatch(
			/useInteractionHint\(\{[^]*?mode: interactionHintMode\s*\}\)/
		)
	})

	it('turns the view and draws the hand from the one demo state', () => {
		expect(source).toMatch(
			/\{interactionHint\.visible && \(\s*<Suspense fallback=\{null\}>\s*<InteractionDemo\s+playing=\{interactionHint\.demo\.playing\}\s+live=\{interactionHint\.demo\.live\}\s+visitorActed=\{interactionHint\.demo\.visitorActed\}\s+hand=\{interactionHand\}\s+onEnd=\{interactionHint\.demo\.end\}/
		)
		expect(source).toMatch(
			/interactionHand=\{\s*interactionHint\.demo\.playing \? \(\s*<Suspense fallback=\{null\}>\s*<InteractionHand ref=\{interactionHand\} \/>/
		)
	})

	it('keeps the hand out of the first paint, in a chunk of its own', () => {
		expect(source).toMatch(
			/const InteractionDemo = lazy\(\s*\(\) => import\('\.\/components\/scene\/interaction-demo'\)\s*\)/
		)
		expect(source).not.toMatch(/^import .*interaction-(demo|hand)'/m)
	})
})
