import {
	HOSTED_PREVIEW_HOST_SOURCE,
	HOSTED_PREVIEW_VIEWER_SOURCE,
	type EmbedCameraDescriptor,
	type EmbedHotspotDescriptor,
	type HostedPreviewOutgoingMessage
} from './protocol'

import type { ViewerCommand, ViewerInteractionEvent } from '@vctrl/viewer'

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface EmbedOptions {
	/** Override the detected iframe origin for postMessage targeting. */
	iframeOrigin?: string
	/**
	 * Milliseconds of silence before ready() rejects: no progress from the
	 * scene's load in that long. Default: 15 000. Against a frame older than
	 * this SDK, which reports no progress, it is the total time.
	 */
	readyTimeout?: number
}

export interface EmbedReadyInfo {
	sceneId: string | undefined
	cameras: EmbedCameraDescriptor[]
	/**
	 * The hotspots a visitor can see. Empty for a scene with none, and also for
	 * an iframe older than this field - see `HostedPreviewPongMessage`.
	 */
	hotspots: EmbedHotspotDescriptor[]
	/**
	 * The model's material variants, by name, for `setMaterialVariant`. Empty
	 * for a model without any, for an iframe older than this field, and while
	 * the model is still on its way: `material_variant_changed` then brings
	 * them.
	 */
	variants: string[]
}

export interface SetTransitionOptions {
	type: 'none' | 'linear' | 'object_avoidance'
	duration?: number
	easing?: 'linear' | 'ease_in' | 'ease_out' | 'ease_in_out'
}

export type EmbedEventMap = {
	viewer_ready: void
	model_loaded: void
	/**
	 * The loader has gone and the finished scene is on screen. Again after
	 * each later load. A scene that cannot be drawn sends `render_failed`
	 * instead. From an iframe older than this SDK, never.
	 */
	scene_shown: void
	/**
	 * Where the scene's load is while it shows its loader: `fetching` with the
	 * model's bytes, `parsing`, then `preparing` (environment, shaders,
	 * framing). On every phase change and at most every 250 ms within one;
	 * from an iframe older than this SDK, never.
	 */
	load_progress: Extract<
		ViewerInteractionEvent,
		{ type: 'load_progress' }
	>['progress']
	/**
	 * The scene could not be loaded. The frame shows an error with a Try again
	 * button, and becomes ready if a visitor's retry succeeds. `code` is the
	 * loader's (`url_http`, `gltf_load_failed`, ...); `recoverable` says
	 * whether trying again can help, as it can after a network failure.
	 */
	load_failed: { code: string; recoverable: boolean }
	/**
	 * The scene loads only when a visitor asks: the frame shows its poster
	 * and has loaded nothing. `ready()` waits without a time limit until the
	 * load starts, and `loadScene()` starts it. Once per wait.
	 */
	waiting_for_visitor: void
	camera_changed: { cameraId: string }
	auto_rotate_changed: { enabled: boolean }
	animation_state_changed: {
		playing: boolean
		/** The clip driving a sequence; null in simultaneous mode. */
		activeClipId: string | null
		/** True once the program has run to its end without looping. */
		complete: boolean
	}
	animation_clip_finished: { clipId: string }
	/**
	 * When a model with material variants arrives, and whenever the variant it
	 * shows changes. `variant` is null while it shows the file's own materials.
	 */
	material_variant_changed: { variant: string | null; variants: string[] }
	/**
	 * The scene's environment map could not be loaded, and the scene is lit by
	 * a neutral room instead. Nothing on the page fails, so this is the only
	 * sign of it.
	 */
	environment_load_failed: { files: string[] }
	/** The environment map has loaded, including after it failed once. */
	environment_loaded: { files: string[] }
	/**
	 * The browser took the viewer's WebGL context away, which phones do when a
	 * page runs short of graphics memory. The scene is blank until
	 * `context_restored` or `render_failed` follows.
	 */
	context_lost: void
	/** The browser handed the context back and the scene is drawn again. */
	context_restored: void
	/**
	 * The viewer stopped trying and shows that the scene could not be shown on
	 * this device. A visitor can still ask it to try again.
	 */
	render_failed: { reason: 'context_lost' }
	/**
	 * The viewer drew a contact shadow in place of baking the ground shadow
	 * live, because the scene has no valid stored bake and this device or the
	 * scene is over the live-bake budget. Publishing the scene again stores a
	 * bake every device shows.
	 */
	shadow_bake_skipped: {
		reason: 'touch_device' | 'over_budget'
		estimatedDraws: number
	}
	hotspot_activated: { hotspotId: string; cameraId: string | null }
	interaction_event: {
		interactionId?: string
		eventName: string
		payload?: Record<string, unknown>
	}
}

export type EmbedEventType = keyof EmbedEventMap
export type EmbedEventHandler<K extends EmbedEventType> = (
	data: EmbedEventMap[K]
) => void

// ---------------------------------------------------------------------------
// VectrealEmbed
// ---------------------------------------------------------------------------

function loadFailedError({ code }: EmbedEventMap['load_failed']): Error {
	return new Error(`VectrealEmbed: the scene could not be loaded (${code})`)
}

const DEFAULT_READY_TIMEOUT_MS = 15_000

export class VectrealEmbed {
	private readonly iframe: HTMLIFrameElement
	private readonly targetOrigin: string
	private readonly readyTimeout: number

	private handlers = new Map<
		EmbedEventType,
		Set<EmbedEventHandler<EmbedEventType>>
	>()
	private pendingCommands: Array<{
		source: string
		type: string
		[key: string]: unknown
	}> = []
	private isReady = false
	// A frame announces readiness to every ping, and pings can cross.
	private hasEmittedReady = false
	private boundListener: (event: MessageEvent<unknown>) => void
	private pingIntervalId: number | null = null

	constructor(iframe: HTMLIFrameElement, options: EmbedOptions = {}) {
		this.iframe = iframe
		this.readyTimeout = options.readyTimeout ?? DEFAULT_READY_TIMEOUT_MS

		const src = iframe.src || iframe.getAttribute('src') || ''
		let detectedOrigin: string | undefined
		if (src) {
			try {
				detectedOrigin = new URL(src, window.location.href).origin
			} catch {
				// unparseable src - fall through to require explicit iframeOrigin
			}
		}
		if (!options.iframeOrigin && !detectedOrigin) {
			throw new Error(
				'VectrealEmbed: cannot determine iframe origin from src. Pass options.iframeOrigin explicitly.'
			)
		}
		this.targetOrigin = options.iframeOrigin ?? detectedOrigin!

		this.boundListener = this.handleMessage.bind(this)
		window.addEventListener('message', this.boundListener)

		// Retry ping every 500 ms until we receive a pong. The iframe's React app
		// may not have hydrated and registered its message listener yet when the
		// constructor runs, so a single fire-and-forget ping is unreliable.
		this.startPingPolling()
	}

	// ---------------------------------------------------------------------------
	// Lifecycle
	// ---------------------------------------------------------------------------

	/**
	 * Resolves when the embedded viewer emits viewer_ready.
	 *
	 * Rejects when the scene fails to load (`load_failed`), and after
	 * `readyTimeout` with no word from the frame. Each `load_progress` starts
	 * that wait again, so a large scene on a slow network is not given up on
	 * while it is still arriving. A scene waiting for a visitor's click
	 * (`waiting_for_visitor`) has no time limit until its load starts.
	 */
	ready(): Promise<EmbedReadyInfo> {
		return new Promise((resolve, reject) => {
			const info = () => ({
				sceneId: this.sceneId,
				cameras: this.cameras,
				hotspots: this.hotspots,
				// A copy: a host that sorts its list must not reorder the SDK's.
				variants: [...this.variants]
			})
			if (this.isReady) {
				resolve(info())
				return
			}
			if (this.loadFailure) {
				reject(loadFailedError(this.loadFailure))
				return
			}

			let timer: number | undefined
			const settle = () => {
				window.clearTimeout(timer)
				this.off('viewer_ready', onReady)
				this.off('load_failed', onFailed)
				this.off('load_progress', waitAgain)
				this.off('waiting_for_visitor', pause)
				this.loadRequests.delete(waitAgain)
			}
			// Nothing loads until a visitor asks, which may be never.
			const pause = () => window.clearTimeout(timer)
			const waitAgain = () => {
				window.clearTimeout(timer)
				timer = window.setTimeout(() => {
					settle()
					reject(
						new Error(
							`VectrealEmbed: viewer did not become ready within ${this.readyTimeout}ms of the last word from it`
						)
					)
				}, this.readyTimeout)
			}
			const onReady = () => {
				settle()
				resolve(info())
			}
			const onFailed = (failure: EmbedEventMap['load_failed']) => {
				settle()
				reject(loadFailedError(failure))
			}

			this.on('viewer_ready', onReady)
			this.on('load_failed', onFailed)
			this.on('load_progress', waitAgain)
			this.on('waiting_for_visitor', pause)
			// `loadScene()` starts the load, so silence counts again from there.
			this.loadRequests.add(waitAgain)
			if (!this.isWaitingForVisitor) waitAgain()
		})
	}

	/** Remove all listeners and stop responding to messages. */
	destroy(): void {
		this.stopPingPolling()
		window.removeEventListener('message', this.boundListener)
		this.handlers.clear()
		this.pendingCommands = []
	}

	// ---------------------------------------------------------------------------
	// Commands
	// ---------------------------------------------------------------------------

	/** Switch to a named camera. */
	activateCamera(cameraId: string): void {
		this.sendCommand({ type: 'activate_camera', cameraId })
	}

	/**
	 * Focus a hotspot: reveal what it says and fly its camera, as clicking the
	 * marker would.
	 *
	 * Ids come from `ready()`, which reports only the hotspots a visitor can
	 * see. A hotspot the author hid or kept internal is not drawn, and naming
	 * one here does nothing.
	 */
	focusHotspot(hotspotId: string): void {
		this.sendCommand({ type: 'focus_hotspot', hotspotId })
	}

	/**
	 * Leave a hotspot's camera for the scene camera the visitor was on before
	 * it, or the scene's default - what the viewer's own "Back to scene view"
	 * control does. Does nothing while the view is not at a hotspot, so it can
	 * be sent without tracking where the camera is.
	 */
	returnToSceneView(): void {
		this.sendCommand({ type: 'return_to_scene_view' })
	}

	/**
	 * Load a scene that waits for a visitor's click, as pressing its poster
	 * would: for a page that starts the load itself, from its own button or
	 * when its section scrolls into view. Does nothing to a scene that is
	 * loading or loaded already.
	 *
	 * Sent at once rather than queued like the commands, which wait for a
	 * viewer that this is what brings.
	 */
	loadScene(): void {
		this.postToIframe({
			source: HOSTED_PREVIEW_HOST_SOURCE,
			type: 'load_scene'
		})
		// Asked for until the frame reports the load; see `waiting_for_visitor`.
		this.loadRequested = true
		this.isWaitingForVisitor = false
		// A retry after a failure: the old failure is not this load's answer.
		this.loadFailure = null
		this.loadRequests.forEach((restart) => restart())
	}

	/** Override the transition behaviour for subsequent camera switches. */
	setTransition(options: SetTransitionOptions): void {
		this.sendCommand({
			type: 'set_transition',
			transitionType: options.type,
			duration: options.duration,
			easing: options.easing
		})
	}

	/** Enable or disable orbit controls. */
	setControlsEnabled(enabled: boolean): void {
		this.sendCommand({ type: 'set_controls_enabled', enabled })
	}

	/** Toggle auto-rotate. */
	setAutoRotate(enabled: boolean, speed?: number): void {
		this.sendCommand({ type: 'set_auto_rotate', enabled, speed })
	}

	/**
	 * Show or withhold the first-time hint on how to move the scene. Off
	 * removes a hint already on screen; `?hint=0` on the embed URL keeps it
	 * from appearing at all.
	 */
	setInteractionHint(enabled: boolean): void {
		this.sendCommand({ type: 'set_interaction_hint', enabled })
	}

	/** Toggle scroll-zoom. */
	setZoomEnabled(enabled: boolean): void {
		this.sendCommand({ type: 'set_controls_options', zoom: enabled })
	}

	/** Toggle right-click pan. */
	setPanEnabled(enabled: boolean): void {
		this.sendCommand({ type: 'set_controls_options', pan: enabled })
	}

	/** Start or suspend playback of the scene's animation clips. */
	setAnimationPlaying(playing: boolean): void {
		this.sendCommand({ type: 'set_animation_playing', playing })
	}

	/** Play the animation program again from the beginning. */
	restartAnimation(): void {
		this.sendCommand({ type: 'restart_animation' })
	}

	/**
	 * Move one clip to a time offset, in seconds.
	 *
	 * Clip ids arrive with `animation_state_changed` and
	 * `animation_clip_finished`. The frame drops a negative or non-finite time.
	 */
	seekAnimationClip(clipId: string, time: number): void {
		this.sendCommand({ type: 'seek_animation_clip', clipId, time })
	}

	/**
	 * Show one of the model's material variants, by name, or the file's own
	 * materials for `null`.
	 *
	 * Names come from `ready()` and `material_variant_changed`. A variant
	 * without a name, or with the name of an earlier one, cannot be chosen:
	 * the first of a name wins. A name the model does not list changes
	 * nothing.
	 */
	setMaterialVariant(variant: string | null): void {
		this.sendCommand({ type: 'set_material_variant', variant })
	}

	/**
	 * Drive scroll-triggered interactions defined in the Publisher.
	 * @param progress 0 (page top) – 1 (page bottom)
	 */
	sendScrollProgress(progress: number): void {
		this.postToIframe({
			source: HOSTED_PREVIEW_HOST_SOURCE,
			type: 'host_scroll_progress',
			progress: Math.min(1, Math.max(0, progress))
		})
	}

	/**
	 * Trigger a named host_message interaction defined in the Publisher.
	 */
	sendMessage(message: string, payload?: Record<string, unknown>): void {
		this.postToIframe({
			source: HOSTED_PREVIEW_HOST_SOURCE,
			type: 'host_message',
			message,
			payload
		})
	}

	// ---------------------------------------------------------------------------
	// Events
	// ---------------------------------------------------------------------------

	/** Subscribe to a viewer event. Returns an unsubscribe function. */
	on<K extends EmbedEventType>(
		type: K,
		handler: EmbedEventHandler<K>
	): () => void {
		if (!this.handlers.has(type)) {
			this.handlers.set(type, new Set())
		}
		this.handlers.get(type)!.add(handler as EmbedEventHandler<EmbedEventType>)
		return () => this.off(type, handler)
	}

	/** Remove a specific handler. */
	off<K extends EmbedEventType>(type: K, handler: EmbedEventHandler<K>): void {
		this.handlers
			.get(type)
			?.delete(handler as EmbedEventHandler<EmbedEventType>)
	}

	// ---------------------------------------------------------------------------
	// Internal state (populated via pong)
	// ---------------------------------------------------------------------------

	private sceneId: string | undefined = undefined
	private cameras: EmbedCameraDescriptor[] = []
	// Defaulted rather than left undefined: `ready()` promises an array, and an
	// iframe older than this field sends no `hotspots` at all.
	private hotspots: EmbedHotspotDescriptor[] = []
	private variants: string[] = []
	/**
	 * The last load's failure, until the frame reports a load again, so a
	 * ready() called after it rejects rather than waiting out the timeout.
	 */
	private loadFailure: EmbedEventMap['load_failed'] | null = null
	/** Whether the frame last said it shows a poster and waits for a click. */
	private isWaitingForVisitor = false
	/**
	 * Whether `loadScene()` was called and the frame has not reported the load
	 * since. A frame that still answers `waiting_for_visitor` then never got the
	 * request (it had not hydrated yet), so the request is sent again.
	 */
	private loadRequested = false
	/** Each waiting `ready()`'s restart of its timeout, run by `loadScene()`. */
	private loadRequests = new Set<() => void>()

	// ---------------------------------------------------------------------------
	// Private helpers
	// ---------------------------------------------------------------------------

	private sendCommand(command: ViewerCommand): void {
		const message = {
			source: HOSTED_PREVIEW_HOST_SOURCE,
			type: 'viewer_command' as const,
			command
		}

		if (!this.isReady) {
			this.pendingCommands.push(message)
			return
		}

		this.postToIframe(message)
	}

	private postToIframe(message: Record<string, unknown>): void {
		try {
			this.iframe.contentWindow?.postMessage(message, this.targetOrigin)
		} catch {
			// iframe may not be loaded yet; silently discard
		}
	}

	private startPingPolling(): void {
		this.postToIframe({ source: HOSTED_PREVIEW_HOST_SOURCE, type: 'ping' })
		this.pingIntervalId = window.setInterval(() => {
			if (this.isReady) {
				this.stopPingPolling()
				return
			}
			this.postToIframe({ source: HOSTED_PREVIEW_HOST_SOURCE, type: 'ping' })
		}, 500)
	}

	private stopPingPolling(): void {
		if (this.pingIntervalId !== null) {
			window.clearInterval(this.pingIntervalId)
			this.pingIntervalId = null
		}
	}

	private flushPendingCommands(): void {
		for (const cmd of this.pendingCommands) {
			this.postToIframe(cmd)
		}
		this.pendingCommands = []
	}

	private emit<K extends EmbedEventType>(
		type: K,
		data: EmbedEventMap[K]
	): void {
		this.handlers.get(type)?.forEach((handler) => {
			;(handler as EmbedEventHandler<K>)(data)
		})
	}

	private handleMessage(event: MessageEvent<unknown>): void {
		const data = event.data as HostedPreviewOutgoingMessage

		if (
			!data ||
			typeof data !== 'object' ||
			data.source !== HOSTED_PREVIEW_VIEWER_SOURCE
		) {
			return
		}

		/*
		  Only our own iframe. Every Vectreal embed on a page shares one
		  origin, so the origin alone would let a second embed's pong and
		  events land here, carrying its scene's cameras and hotspots.
		*/
		if (event.source !== this.iframe.contentWindow) return
		if (this.targetOrigin !== '*' && event.origin !== this.targetOrigin) {
			return
		}

		switch (data.type) {
			case 'waiting_for_visitor':
				// Pings carry on: the pong that follows the load ends them.
				this.sceneId = data.sceneId
				if (this.loadRequested) {
					// Sent before the frame listened, or crossed with this reply.
					this.postToIframe({
						source: HOSTED_PREVIEW_HOST_SOURCE,
						type: 'load_scene'
					})
					break
				}
				if (this.isWaitingForVisitor) break
				this.isWaitingForVisitor = true
				this.emit('waiting_for_visitor', undefined as void)
				break

			case 'pong':
				this.loadRequested = false
				this.isWaitingForVisitor = false
				this.stopPingPolling()
				this.sceneId = data.sceneId
				this.cameras = data.cameras
				this.hotspots = data.hotspots ?? []
				this.variants = data.variants ?? this.variants
				this.isReady = true
				this.flushPendingCommands()
				break

			case 'viewer_event':
				this.handleViewerEvent(data.event)
				break

			case 'load_failed':
				this.loadRequested = false
				this.isWaitingForVisitor = false
				this.loadFailure = { code: data.code, recoverable: data.recoverable }
				this.emit('load_failed', this.loadFailure)
				break

			case 'interaction_event':
				this.emit('interaction_event', {
					interactionId: data.interactionId,
					eventName: data.eventName,
					payload: data.payload
				})
				break
		}
	}

	private handleViewerEvent(event: ViewerInteractionEvent): void {
		switch (event.type) {
			case 'viewer_ready':
				this.isReady = true
				this.flushPendingCommands()
				if (this.hasEmittedReady) break
				this.hasEmittedReady = true
				this.emit('viewer_ready', undefined as void)
				break
			case 'scene_shown':
				this.emit('scene_shown', undefined as void)
				break
			case 'model_loaded':
				/*
				  The viewer's own, which fires when the model reaches it, before
				  framing. This SDK's `model_loaded` has always meant the scene is
				  visible and is sent for `initial_framing_completed` below, so
				  passing this one on too would fire it twice, the first time early.
				*/
				break
			case 'load_progress':
				// A visitor's retry is loading, so the failure is no longer the answer.
				this.loadFailure = null
				this.loadRequested = false
				this.isWaitingForVisitor = false
				this.emit('load_progress', event.progress)
				break
			case 'camera_changed':
				this.emit('camera_changed', { cameraId: event.cameraId })
				break
			case 'hotspot_activated':
				this.emit('hotspot_activated', {
					hotspotId: event.hotspotId,
					cameraId: event.cameraId
				})
				break
			case 'node_picked':
				/*
				  Picking is a viewer prop the embed route does not set, so no
				  frame sends this. Re-emit it once a frame can.
				*/
				break
			case 'auto_rotate_changed':
				this.emit('auto_rotate_changed', { enabled: event.enabled })
				break
			case 'animation_state_changed':
				this.emit('animation_state_changed', {
					playing: event.playing,
					activeClipId: event.activeClipId,
					complete: event.complete
				})
				break
			case 'animation_clip_finished':
				this.emit('animation_clip_finished', { clipId: event.clipId })
				break
			case 'material_variant_changed':
				this.variants = event.variants
				this.emit('material_variant_changed', {
					variant: event.variant,
					variants: event.variants
				})
				break
			case 'environment_load_failed':
				this.emit('environment_load_failed', { files: event.files })
				break
			case 'environment_loaded':
				this.emit('environment_loaded', { files: event.files })
				break
			case 'context_lost':
				this.emit('context_lost', undefined as void)
				break
			case 'context_restored':
				this.emit('context_restored', undefined as void)
				break
			case 'render_failed':
				this.emit('render_failed', { reason: event.reason })
				break
			case 'shadow_bake_skipped':
				this.emit('shadow_bake_skipped', {
					reason: event.reason,
					estimatedDraws: event.estimatedDraws
				})
				break
			case 'initial_framing_completed':
				// Translate to model_loaded for embed consumers - signals scene is visible
				this.emit('model_loaded', undefined as void)
				break
		}
	}
}
