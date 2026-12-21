// @vitest-environment jsdom
/**
 * A `VectrealEmbed` hears only its own iframe.
 *
 * Every Vectreal embed on a page posts from the same origin, so the SDK's
 * origin check alone let a second embed's `pong` land on the first instance:
 * its `ready()` resolved with the other scene's id, cameras and hotspots.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { VectrealEmbed } from './embed'
import {
	HOSTED_PREVIEW_VIEWER_SOURCE,
	isHostedPreviewIncomingMessage,
	isViewerCommand
} from './protocol'

const ORIGIN = 'https://vectreal.com'

function iframe(sceneId: string): HTMLIFrameElement {
	const frame = document.createElement('iframe')
	frame.src = `${ORIGIN}/embed/project/${sceneId}`
	document.body.appendChild(frame)
	return frame
}

function pong(from: HTMLIFrameElement, sceneId: string) {
	window.dispatchEvent(
		new MessageEvent('message', {
			origin: ORIGIN,
			source: from.contentWindow,
			data: {
				source: HOSTED_PREVIEW_VIEWER_SOURCE,
				type: 'pong',
				sceneId,
				cameras: [{ id: `${sceneId}-camera`, name: 'Main' }],
				hotspots: []
			}
		})
	)
}

function viewerReady(from: HTMLIFrameElement) {
	window.dispatchEvent(
		new MessageEvent('message', {
			origin: ORIGIN,
			source: from.contentWindow,
			data: {
				source: HOSTED_PREVIEW_VIEWER_SOURCE,
				type: 'viewer_event',
				sceneId: 'scene-a',
				event: { type: 'viewer_ready' }
			}
		})
	)
}

afterEach(() => {
	document.body.replaceChildren()
})

describe('VectrealEmbed message source', () => {
	it('takes the pong of its own iframe', async () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })

		pong(own, 'scene-a')

		await expect(embed.ready()).resolves.toMatchObject({ sceneId: 'scene-a' })
		embed.destroy()
	})

	it('ignores another embed on the same page', async () => {
		const own = iframe('scene-a')
		const other = iframe('scene-b')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })

		pong(other, 'scene-b')

		await expect(embed.ready()).rejects.toThrow(/did not become ready/)
		embed.destroy()
	})
})

describe('VectrealEmbed readiness', () => {
	// The frame answers every ping, and a ping can cross its answer.
	it('tells its listeners once, however often the frame announces it', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onReady = vi.fn()
		embed.on('viewer_ready', onReady)

		pong(own, 'scene-a')
		viewerReady(own)
		pong(own, 'scene-a')
		viewerReady(own)

		expect(onReady).toHaveBeenCalledTimes(1)
		embed.destroy()
	})
})

describe('VectrealEmbed.returnToSceneView', () => {
	// The command has to survive the frame's own guard, or it is dropped there
	// without a word on either side.
	it('sends a command the frame accepts', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		pong(own, 'scene-a')
		viewerReady(own)

		const post = vi.spyOn(own.contentWindow as Window, 'postMessage')
		embed.returnToSceneView()

		const message = post.mock.calls.at(-1)?.[0] as { command: unknown }
		expect(message.command).toEqual({ type: 'return_to_scene_view' })
		expect(isViewerCommand(message.command)).toBe(true)
		embed.destroy()
	})
})

describe('VectrealEmbed.setInteractionHint', () => {
	it('sends a command the frame accepts', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		pong(own, 'scene-a')
		viewerReady(own)

		const post = vi.spyOn(own.contentWindow as Window, 'postMessage')
		embed.setInteractionHint(false)

		const message = post.mock.calls.at(-1)?.[0] as { command: unknown }
		expect(message.command).toEqual({
			type: 'set_interaction_hint',
			enabled: false
		})
		expect(isViewerCommand(message.command)).toBe(true)
		embed.destroy()
	})
})

describe('VectrealEmbed.seekAnimationClip', () => {
	it('sends a command the frame accepts', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		pong(own, 'scene-a')
		viewerReady(own)

		const post = vi.spyOn(own.contentWindow as Window, 'postMessage')
		embed.seekAnimationClip('spin', 1.25)

		const message = post.mock.calls.at(-1)?.[0] as { command: unknown }
		expect(message.command).toEqual({
			type: 'seek_animation_clip',
			clipId: 'spin',
			time: 1.25
		})
		expect(isViewerCommand(message.command)).toBe(true)
		embed.destroy()
	})
})

describe('VectrealEmbed material variants', () => {
	it('sends a command the frame accepts', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		pong(own, 'scene-a')
		viewerReady(own)

		const post = vi.spyOn(own.contentWindow as Window, 'postMessage')
		embed.setMaterialVariant('Peacock Velvet')
		embed.setMaterialVariant(null)

		const sent = post.mock.calls.map(
			(call) => (call[0] as { command: unknown }).command
		)
		expect(sent).toEqual([
			{ type: 'set_material_variant', variant: 'Peacock Velvet' },
			{ type: 'set_material_variant', variant: null }
		])
		expect(sent.every(isViewerCommand)).toBe(true)
		embed.destroy()
	})

	it('reports the names in ready(), from the pong or from the model arriving later', async () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onChanged = vi.fn()
		embed.on('material_variant_changed', onChanged)
		pong(own, 'scene-a')
		viewerReady(own)
		expect((await embed.ready()).variants).toEqual([])

		const changed = {
			type: 'material_variant_changed',
			variant: null,
			variants: ['Mango Velvet', 'Peacock Velvet']
		}
		viewerEvent(own, changed)

		expect(onChanged).toHaveBeenCalledWith({
			variant: null,
			variants: ['Mango Velvet', 'Peacock Velvet']
		})
		expect((await embed.ready()).variants).toEqual([
			'Mango Velvet',
			'Peacock Velvet'
		])
		embed.destroy()
	})
})

function viewerEvent(from: HTMLIFrameElement, event: object) {
	window.dispatchEvent(
		new MessageEvent('message', {
			origin: ORIGIN,
			source: from.contentWindow,
			data: {
				source: HOSTED_PREVIEW_VIEWER_SOURCE,
				type: 'viewer_event',
				sceneId: 'scene-a',
				event
			}
		})
	)
}

describe('VectrealEmbed load progress', () => {
	it('passes on where the load is', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onProgress = vi.fn()
		embed.on('load_progress', onProgress)

		const progress = { phase: 'fetching', bytes: { loaded: 4, total: 10 } }
		viewerEvent(own, { type: 'load_progress', progress })

		expect(onProgress).toHaveBeenCalledWith(progress)
		embed.destroy()
	})

	// The SDK's model_loaded means the scene is visible, as it always has.
	it("says model_loaded once, when the scene is framed, not when the viewer's model arrives", () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onModel = vi.fn()
		embed.on('model_loaded', onModel)

		viewerEvent(own, { type: 'model_loaded' })
		expect(onModel).not.toHaveBeenCalled()
		viewerEvent(own, { type: 'initial_framing_completed', cameraId: null })
		expect(onModel).toHaveBeenCalledTimes(1)
		embed.destroy()
	})
})

describe('VectrealEmbed ready() and a load that fails or takes long', () => {
	afterEach(() => vi.useRealTimers())

	function loadFailed(from: HTMLIFrameElement, code: string) {
		window.dispatchEvent(
			new MessageEvent('message', {
				origin: ORIGIN,
				source: from.contentWindow,
				data: {
					source: HOSTED_PREVIEW_VIEWER_SOURCE,
					type: 'load_failed',
					sceneId: 'scene-a',
					code,
					recoverable: true
				}
			})
		)
	}
	const progress = (from: HTMLIFrameElement) =>
		viewerEvent(from, {
			type: 'load_progress',
			progress: { phase: 'fetching', bytes: { loaded: 1, total: null } }
		})

	it('passes the failure on, and rejects a waiting ready() with its code at once', async () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 60_000 })
		const onFailed = vi.fn()
		embed.on('load_failed', onFailed)
		const ready = embed.ready()

		loadFailed(own, 'url_http')

		expect(onFailed).toHaveBeenCalledWith({
			code: 'url_http',
			recoverable: true
		})
		await expect(ready).rejects.toThrow(/could not be loaded \(url_http\)/)
		embed.destroy()
	})

	it('rejects a ready() asked after the failure, and waits again once a retry loads', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })

		loadFailed(own, 'url_unreachable')
		await expect(embed.ready()).rejects.toThrow(/url_unreachable/)

		progress(own)
		const ready = embed.ready()
		pong(own, 'scene-a')
		viewerReady(own)
		await expect(ready).resolves.toMatchObject({ sceneId: 'scene-a' })
		embed.destroy()
	})

	it('counts the timeout from the last progress, not from the start', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })
		const ready = embed.ready()
		let rejected = false
		ready.catch(() => (rejected = true))

		for (let elapsed = 0; elapsed < 200; elapsed += 40) {
			await vi.advanceTimersByTimeAsync(40)
			progress(own)
		}
		expect(rejected).toBe(false)

		pong(own, 'scene-a')
		viewerReady(own)
		await expect(ready).resolves.toMatchObject({ sceneId: 'scene-a' })
		embed.destroy()
	})

	it('still gives up after the timeout of silence', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })
		const ready = embed.ready()
		const settled = expect(ready).rejects.toThrow(/did not become ready/)

		progress(own)
		await vi.advanceTimersByTimeAsync(51)

		await settled
		embed.destroy()
	})
})

describe('VectrealEmbed environment fallback', () => {
	it('passes on which map loaded', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onLoaded = vi.fn()
		embed.on('environment_loaded', onLoaded)

		viewerEvent(own, {
			type: 'environment_loaded',
			files: ['https://maps.example/studio.hdr']
		})

		expect(onLoaded).toHaveBeenCalledWith({
			files: ['https://maps.example/studio.hdr']
		})
		embed.destroy()
	})

	// The scene stays lit by a room, so this event is all the host page gets.
	it('passes on which map failed', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onFailed = vi.fn()
		embed.on('environment_load_failed', onFailed)

		window.dispatchEvent(
			new MessageEvent('message', {
				origin: ORIGIN,
				source: own.contentWindow,
				data: {
					source: HOSTED_PREVIEW_VIEWER_SOURCE,
					type: 'viewer_event',
					sceneId: 'scene-a',
					event: {
						type: 'environment_load_failed',
						files: ['https://maps.example/studio.hdr']
					}
				}
			})
		)

		expect(onFailed).toHaveBeenCalledWith({
			files: ['https://maps.example/studio.hdr']
		})
		embed.destroy()
	})
})

describe('VectrealEmbed lost context', () => {
	// A blank canvas fails nothing on the host page, so these are its only sign.
	it('passes on the loss, the restore and the give-up with its reason', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onLost = vi.fn()
		const onRestored = vi.fn()
		const onFailed = vi.fn()
		embed.on('context_lost', onLost)
		embed.on('context_restored', onRestored)
		embed.on('render_failed', onFailed)

		viewerEvent(own, { type: 'context_lost' })
		viewerEvent(own, { type: 'context_restored' })
		viewerEvent(own, { type: 'render_failed', reason: 'context_lost' })

		expect(onLost).toHaveBeenCalledOnce()
		expect(onRestored).toHaveBeenCalledOnce()
		expect(onFailed).toHaveBeenCalledWith({ reason: 'context_lost' })
		embed.destroy()
	})
})

describe('VectrealEmbed skipped shadow bake', () => {
	it('passes on why the viewer drew a contact shadow instead', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onSkipped = vi.fn()
		embed.on('shadow_bake_skipped', onSkipped)

		viewerEvent(own, {
			type: 'shadow_bake_skipped',
			reason: 'touch_device',
			estimatedDraws: 21_632
		})

		expect(onSkipped).toHaveBeenCalledWith({
			reason: 'touch_device',
			estimatedDraws: 21_632
		})
		embed.destroy()
	})
})

describe('VectrealEmbed and a scene that waits for a visitor', () => {
	afterEach(() => vi.useRealTimers())

	function waiting(from: HTMLIFrameElement) {
		window.dispatchEvent(
			new MessageEvent('message', {
				origin: ORIGIN,
				source: from.contentWindow,
				data: {
					source: HOSTED_PREVIEW_VIEWER_SOURCE,
					type: 'waiting_for_visitor',
					sceneId: 'scene-a'
				}
			})
		)
	}

	it('says so once, however often the frame answers a ping', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const onWaiting = vi.fn()
		embed.on('waiting_for_visitor', onWaiting)

		waiting(own)
		waiting(own)

		expect(onWaiting).toHaveBeenCalledOnce()
		embed.destroy()
	})

	it('lets ready() wait past the timeout until the load starts, then counts again', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })
		const ready = embed.ready()
		let rejected = false
		ready.catch(() => (rejected = true))

		waiting(own)
		await vi.advanceTimersByTimeAsync(500)
		expect(rejected).toBe(false)

		// The visitor clicked: the load reports, and silence counts again.
		viewerEvent(own, {
			type: 'load_progress',
			progress: { phase: 'fetching', bytes: { loaded: 1, total: null } }
		})
		await vi.advanceTimersByTimeAsync(51)
		expect(rejected).toBe(true)
		embed.destroy()
	})

	it('has no time limit for a ready() asked after the frame said it waits', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })
		waiting(own)
		const ready = embed.ready()

		await vi.advanceTimersByTimeAsync(500)
		pong(own, 'scene-a')
		viewerReady(own)
		await expect(ready).resolves.toMatchObject({ sceneId: 'scene-a' })
		embed.destroy()
	})

	it('asks the frame to load with a message the frame accepts', () => {
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own)
		const post = vi.spyOn(own.contentWindow as Window, 'postMessage')

		embed.loadScene()

		const message = post.mock.calls.at(-1)?.[0]
		expect(message).toEqual({ source: 'vectreal-host', type: 'load_scene' })
		expect(isHostedPreviewIncomingMessage(message)).toBe(true)
		embed.destroy()
	})

	it('counts the timeout again from loadScene()', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })
		const ready = embed.ready()
		let rejected = false
		ready.catch(() => (rejected = true))

		waiting(own)
		await vi.advanceTimersByTimeAsync(500)
		expect(rejected).toBe(false)

		embed.loadScene()
		await vi.advanceTimersByTimeAsync(51)
		expect(rejected).toBe(true)
		embed.destroy()
	})

	it('asks again when the frame still waits after loadScene(), and keeps counting', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 50 })
		const post = vi.spyOn(own.contentWindow as Window, 'postMessage')
		const ready = embed.ready()
		let rejected = false
		ready.catch(() => (rejected = true))

		// Before the frame listened: its next answer still says it waits.
		embed.loadScene()
		post.mockClear()
		waiting(own)

		expect(post).toHaveBeenCalledWith(
			{ source: 'vectreal-host', type: 'load_scene' },
			ORIGIN
		)
		await vi.advanceTimersByTimeAsync(51)
		expect(rejected).toBe(true)
		embed.destroy()
	})

	it('lets a retry with loadScene() wait instead of rejecting with the old failure', async () => {
		vi.useFakeTimers()
		const own = iframe('scene-a')
		const embed = new VectrealEmbed(own, { readyTimeout: 60_000 })
		window.dispatchEvent(
			new MessageEvent('message', {
				origin: ORIGIN,
				source: own.contentWindow,
				data: {
					source: HOSTED_PREVIEW_VIEWER_SOURCE,
					type: 'load_failed',
					sceneId: 'scene-a',
					code: 'url_http',
					recoverable: true
				}
			})
		)

		embed.loadScene()
		const ready = embed.ready()
		pong(own, 'scene-a')
		viewerReady(own)
		await expect(ready).resolves.toMatchObject({ sceneId: 'scene-a' })
		embed.destroy()
	})
})
