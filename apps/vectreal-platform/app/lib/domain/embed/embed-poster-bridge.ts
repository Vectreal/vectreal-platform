import {
	HOSTED_PREVIEW_VIEWER_SOURCE,
	isHostedPreviewIncomingMessage,
	type HostedPreviewOutgoingMessage
} from '@vctrl/embed'
import { useCallback, useEffect, useRef } from 'react'

interface UseEmbedPosterBridgeParams {
	sceneId?: string
	/** True while the page shows the poster: before a click, and after a failed load. */
	waiting: boolean
	/**
	 * Why the last load failed, while the poster offers it again. Told to the
	 * page here, because the loaded scene's own bridge may not have heard
	 * from the page yet when it failed, and goes with the scene.
	 */
	failure: null | { code: string; recoverable: boolean }
	/** The embedding page asked for the load (`load_scene`). */
	onLoadRequested: () => void
}

/**
 * What a scene page says to the page embedding it while it shows the poster.
 *
 * `useHostedPreviewBridge` answers a ping only once a viewer can run
 * commands, and here none is mounted, so an SDK would give up waiting: this
 * answers each ping with `waiting_for_visitor` instead, which lets `ready()`
 * wait for as long as the visitor takes, and starts the load on
 * `load_scene`. Once the scene loads, the bridge of the loaded page answers.
 *
 * The sender rule is the bridge's: only the embedding page may drive the
 * frame, and a reply goes to the origin its message came from, never to a
 * page whose origin is opaque.
 */
export function useEmbedPosterBridge({
	sceneId,
	waiting,
	failure,
	onLoadRequested
}: UseEmbedPosterBridgeParams): void {
	const onLoadRequestedRef = useRef(onLoadRequested)
	onLoadRequestedRef.current = onLoadRequested
	// Pinned from the page's first ping, as the scene's bridge pins it.
	const parentOriginRef = useRef<null | string>(null)
	const failureRef = useRef(failure)
	failureRef.current = failure
	// The failure the page has been told of, so each is told once.
	const toldFailureRef = useRef<typeof failure>(null)

	/*
	  Told as soon as both the failure and the page's origin are known: here
	  when the origin came first, from the ping handler below when the load
	  failed before the page had pinged.
	*/
	const tellFailure = useCallback(() => {
		const origin = parentOriginRef.current
		const current = failureRef.current
		if (!current || !origin || toldFailureRef.current === current) return
		toldFailureRef.current = current
		window.parent.postMessage(
			{
				source: HOSTED_PREVIEW_VIEWER_SOURCE,
				type: 'load_failed',
				sceneId,
				code: current.code,
				recoverable: current.recoverable
			} satisfies HostedPreviewOutgoingMessage,
			origin
		)
	}, [sceneId])

	useEffect(() => {
		if (failure && typeof window !== 'undefined') tellFailure()
	}, [failure, tellFailure])

	useEffect(() => {
		if (!waiting || typeof window === 'undefined') return
		// Top-level, as /preview is, there is no page to tell.
		if (window.parent === window) return

		const handleMessage = (event: MessageEvent<unknown>) => {
			if (event.source !== window.parent) return
			if (!isHostedPreviewIncomingMessage(event.data)) return

			if (event.data.type === 'load_scene') {
				onLoadRequestedRef.current()
				return
			}
			if (
				event.data.type === 'ping' &&
				event.origin &&
				event.origin !== 'null'
			) {
				parentOriginRef.current ??= event.origin
				// The failure first, so the page hears it before it waits again.
				tellFailure()
				window.parent.postMessage(
					{
						source: HOSTED_PREVIEW_VIEWER_SOURCE,
						type: 'waiting_for_visitor',
						sceneId
					} satisfies HostedPreviewOutgoingMessage,
					event.origin
				)
			}
		}

		window.addEventListener('message', handleMessage)
		return () => window.removeEventListener('message', handleMessage)
	}, [sceneId, tellFailure, waiting])
}
