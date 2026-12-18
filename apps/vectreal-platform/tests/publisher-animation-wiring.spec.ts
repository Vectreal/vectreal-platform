/**
 * The publisher canvas plays what the Animation tool edits.
 *
 * Read from source because a route module cannot be imported by a test. The
 * viewer mounts no animation runtime without both the model's clips and the
 * settings, and the reconciliation hook is what keeps a saved config pointed
 * at the clips a re-uploaded model actually has; it lives here rather than in
 * the tool so it runs whether or not the tool is opened.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const page = readFileSync(
	join(
		import.meta.dirname,
		'..',
		'app',
		'routes',
		'publisher-page',
		'publisher.$sceneId.tsx'
	),
	'utf8'
)

describe('the publisher canvas', () => {
	it("hands the viewer the model's clips and the edited settings", () => {
		expect(page).toContain('animations={file?.animations}')
		// `sceneViewerProps` maps `animation` to `animationOptions`; its own
		// spec holds that, this holds that the canvas spreads the edited settings.
		expect(page).toContain(
			'const sceneSettings = useAtomValue(sceneViewerSettingsAtom)'
		)
		expect(page).toContain('{...sceneViewerProps(sceneSettings)}')
		expect(page).not.toMatch(/\banimationOptions=/)
	})

	it('reconciles a saved config with the loaded clips', () => {
		expect(page).toMatch(/^\tuseAnimationReconciliation\(\)$/m)
	})

	it("keeps the viewer's own controls for where the author looks as a visitor", () => {
		expect(page).toContain('showAnimationControls={showsVisitorChrome}')
	})

	it('drives its own playback bar from what the viewer reports', () => {
		expect(page).toMatch(
			/event\.type === 'animation_state_changed'\) \{\s*setAnimationStatus\(\{\s*playing: event\.playing,\s*complete: event\.complete,\s*posed: event\.posed/
		)
		expect(page).toMatch(
			/<AnimationPlaybackBar[\s\S]*?playing=\{animationStatus\.playing\}\s*complete=\{animationStatus\.complete\}/
		)
		expect(page).toMatch(
			/type: 'set_animation_playing',\s*playing: !animationStatus\.playing/
		)
	})
})

describe('the model’s own cameras', () => {
	it('reach the scene when the viewer reports them', () => {
		expect(page).toContain('onModelCameras={importModelCameras}')
	})
})

describe('an upload and the model’s cameras', () => {
	const upload = readFileSync(
		join(
			import.meta.dirname,
			'..',
			'app',
			'hooks',
			'scene-loader',
			'use-scene-upload.tsx'
		),
		'utf8'
	)

	it('applies them again after the reset that starts the new scene', () => {
		expect(upload).toMatch(
			/resetSceneState\(\)\s*setCurrentSceneId\(null\)[\s\S]{0,320}import: 'ready'[\s\S]{0,40}applyModelCameras\(\)/
		)
	})

	it('forgets the previous model’s before loading the next', () => {
		expect(upload).toMatch(
			/setModelCameras\(\{\s*cameras: \[\],\s*reported: false,\s*import: importModelCameras \? 'loading' : 'none'\s*\}\)\s*const result = await load\(source\)/
		)
	})
})
