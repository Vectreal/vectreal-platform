import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box3, Raycaster, Vector3 } from 'three'

import { useViewerMessages } from '../viewer-messages'
import { isInertWhileOccluded } from './hotspot-interaction'
import HotspotMarker from './hotspot-marker'
import {
	OCCLUSION_INTERVAL_SECONDS,
	occlusionRayFar,
	startOcclusionPass
} from './hotspot-occlusion'
import { resolveOpenHotspotId } from './open-hotspot'
import { resolveHotspotMarkers } from './resolve-hotspot-markers'
import { resolveHotspotPopoverContent } from './resolve-hotspot-popover'
import { leftOpenHotspotView } from './scene-view-return'

import type { ViewerCommandExecutor } from '../../types/viewer-interactions'
import type {
	buildTrees as BuildTrees,
	isRayBlocked as IsRayBlocked
} from './occlusion-raycast'
import type { HotspotDefinition } from '@vctrl/core'
import type { Group, Object3D } from 'three'

const NO_OCCLUSIONS: ReadonlySet<string> = new Set()

/**
 * Moves a hotspot's marker without moving the hotspot.
 *
 * World space, the same frame `worldPosition` is stored in. Passing `null`
 * releases that hotspot's override; the marker then returns to whatever
 * `hotspots` says, whether or not the caller committed anything.
 *
 * The id and the position are published together, by one call, which is what
 * makes an override that names a hotspot but has nowhere to put it impossible
 * to express. Releasing is scoped to an id for the matching reason: a gizmo
 * torn down after a newer drag has already begun must not cancel that drag.
 */
export type HotspotPositionSetter = (
	id: string,
	position: [number, number, number] | null
) => void

export interface SceneHotspotsProps {
	hotspots?: HotspotDefinition[]
	/**
	 * The loaded model, and the only thing allowed to occlude a hotspot. Never
	 * the whole scene: it also holds the shadow catcher plane, which spans the
	 * model and sits between the camera and every hotspot below the horizon.
	 */
	model?: Object3D
	/** Draws `internalOnly` hotspots. Editing surfaces only. */
	includeInternal?: boolean
	/** Draws hotspots the author hid, greyed. Editing surfaces only. */
	includeHidden?: boolean
	/** Overrides the marker fill for every hotspot in this viewer. */
	color?: string
	/**
	 * Whether the markers are drawn. Default true.
	 *
	 * False leaves them resolved but undrawn, so `focus_hotspot` still flies a
	 * camera by id and a host can still list them. A host driving its own
	 * navigation needs exactly that combination: nothing on the model, every
	 * hotspot still reachable.
	 */
	showMarkers?: boolean
	/**
	 * Whether a marker opens a card of its own. Default true.
	 *
	 * False still activates - the camera flies and the activation is reported -
	 * so a host drawing its own panel gets the event without the viewer drawing
	 * a second copy of the same text over the model.
	 */
	revealContent?: boolean
	/** The marker drawn as the current one. */
	selectedId?: string | null
	/**
	 * The marker whose card an editing surface holds open; `null` holds every
	 * card closed. Undefined leaves the cards to the visitor's clicks. See
	 * `resolveOpenHotspotId`.
	 */
	revealedId?: string | null
	/**
	 * The camera the viewer is looking through, so the hotspot that owns it can
	 * say so. Null while the scene camera is active, which is every marker's
	 * "not here".
	 */
	activeCameraId?: string | null
	onActivateCamera?: (cameraId: string) => void
	/** Plays a marker's linked clip once. Undefined leaves every clip unplayed. */
	onPlayClip?: (clipId: string) => void
	onSelect?: (id: string) => void
	/**
	 * Runs when a visitor activates a marker, with the camera it flies or null.
	 * Never for a selection.
	 */
	onHotspotActivated?: (id: string, cameraId: string | null) => void
	/**
	 * Registers the executor that handles `focus_hotspot`, and `null` on
	 * unmount. The same shape `SceneCamera` and `SceneAnimation` use: the
	 * command needs the drawn marker list and the open-card state, both of
	 * which live here.
	 */
	onCommandExecutorReady?: (executor: null | ViewerCommandExecutor) => void
	onPositionSetterReady?: (setter: null | HotspotPositionSetter) => void
}

/**
 * Draws a scene's hotspots over the model.
 *
 * Mounted at the scene root rather than inside `Center`, because a hotspot's
 * `worldPosition` is captured in world space by the authoring surface, after
 * both the centering offset and the normalization scale have been applied.
 * Nesting it under either transform would apply them a second time and every
 * marker would drift off the geometry it was placed on.
 *
 * Occlusion is computed here, once for every marker, rather than through drei's
 * `Html occlude` prop. drei tests the full camera-to-marker distance with no
 * tolerance, which a surface-mounted hotspot fails against its own triangle,
 * and it only re-tests when the camera moves, which strands a marker at its last
 * value when the author toggles the setting or the model animates underneath it.
 */
const SceneHotspots = ({
	hotspots,
	model,
	includeInternal,
	includeHidden,
	color,
	showMarkers = true,
	revealContent = true,
	selectedId,
	revealedId,
	activeCameraId,
	onActivateCamera,
	onPlayClip,
	onSelect,
	onHotspotActivated,
	onCommandExecutorReady,
	onPositionSetterReady
}: SceneHotspotsProps) => {
	const camera = useThree((state) => state.camera)
	const invalidate = useThree((state) => state.invalidate)
	const [occludedIds, setOccludedIds] =
		useState<ReadonlySet<string>>(NO_OCCLUSIONS)
	/**
	 * Which marker has its content open, at most one.
	 *
	 * Owned here rather than by each marker so opening one closes the last: the
	 * cards are non-modal and anchored to points that can overlap on screen, and
	 * several open at once is unreadable. It also puts the open marker in reach
	 * of the occlusion pass below.
	 */
	const [openId, setOpenId] = useState<string | null>(null)

	/*
	  A visitor's choice belongs to the stretch it was made in. When a surface
	  takes the cards over or hands them back - the publisher entering or leaving
	  preview - the last choice is dropped, or a card opened in one preview
	  would reappear at the start of the next.
	*/
	const isHeld = revealedId !== undefined
	const [wasHeld, setWasHeld] = useState(isHeld)
	if (wasHeld !== isHeld) {
		setWasHeld(isHeld)
		setOpenId(null)
	}

	const messages = useViewerMessages()
	const markers = useMemo(
		() =>
			resolveHotspotMarkers(hotspots, {
				includeInternal,
				includeHidden,
				messages
			}),
		[hotspots, includeInternal, includeHidden, messages]
	)

	/**
	 * The drawn list, for the command executor to resolve an id against.
	 *
	 * A ref rather than a closure over `markers`: the executor is registered by
	 * an effect, and a dependency that changes whenever the list does would
	 * unregister and re-register it on every edit. That is the shape that has
	 * silently left this viewer with no executor before.
	 */
	const markersRef = useRef(markers)
	markersRef.current = markers

	/**
	 * Where the gizmo is while a drag is in flight, and whose drag it is.
	 *
	 * Refs rather than state, and the whole reason this path exists: a drag emits
	 * a position every frame, and routing sixty of those a second through React
	 * would re-render every marker's portal and, on the platform's publisher,
	 * re-serialize every scene setting twice per frame.
	 */
	const overrideId = useRef<string | null>(null)
	const overridePosition = useRef(new Vector3())

	/**
	 * Scratch objects for the per-pass bounding-box measurement, allocated once.
	 */
	const measureBox = useRef(new Box3())
	const measureSize = useRef(new Vector3())
	/**
	 * A released hotspot whose anchor still has to be put back where stored state
	 * says, handled on the next frame rather than inside the release itself.
	 *
	 * Both halves matter. Without it, releasing leaves the anchor wherever the
	 * drag left it: R3F skips `applyProps` when a `position` array is
	 * element-wise equal to the last one it rendered, and it diffs against that
	 * remembered prop rather than against the object, so a position the caller
	 * never changed can never pull an imperatively-moved anchor back. The
	 * re-seat effect below covers the case where the list changes; a release that
	 * commits nothing changes nothing, and that is exactly what an interrupted
	 * drag does when the gizmo's mesh is detached before its cleanup runs.
	 *
	 * Deferring to the next frame is what keeps the ordinary path from flickering:
	 * a commit is scheduled before the release but flushed after it, so reading
	 * stored state during the release would find the pre-drag position and snap
	 * the marker back to it for a beat. By the next frame it has landed, and the
	 * frame callback reads `markers` from its own closure - R3F refreshes that in
	 * a layout effect, so it is never behind a passive one.
	 */
	const pendingReseat = useRef(new Set<string>())

	/**
	 * The anchor group each drawn marker registers by callback ref. A marker that
	 * unmounts mid-drag deregisters itself, and the frame write below then finds
	 * nothing - which is the correct thing for it to find.
	 */
	const anchors = useRef(new Map<string, Group>())

	const handleReveal = useCallback(
		(id: string) => {
			// A held card is the surface's to open and close. Still passed to the
			// markers, so a marker keeps announcing the card it controls; a click
			// or Escape toggling the visitor's choice underneath would only show
			// once the hold ends.
			if (isHeld) return
			setOpenId((previous) => (previous === id ? null : id))
			// Under `frameloop="demand"` nothing else asks for a frame here, and
			// the card measures its own placement from one.
			invalidate()
		},
		[invalidate, isHeld]
	)

	/**
	 * The occluded markers that also take no input. A marker its author made
	 * clickable behind the model is faded but otherwise a marker like any other,
	 * so the card rules below, like the marker's own, read this set rather than
	 * `occludedIds`.
	 */
	const selecting = !!onSelect
	const inertIds = useMemo<ReadonlySet<string>>(() => {
		if (occludedIds.size === 0) return occludedIds
		const inert = new Set<string>()
		for (const marker of markers) {
			if (isInertWhileOccluded(marker, occludedIds.has(marker.id), selecting)) {
				inert.add(marker.id)
			}
		}
		return inert
	}, [markers, occludedIds, selecting])

	/**
	 * An open card closes when its marker goes behind the model and turns
	 * inert, or leaves the list.
	 *
	 * An inert marker takes no pointer events and offers no action, so a card
	 * left open over hidden geometry would be the one state with no way to
	 * dismiss it - and it would be describing something the visitor cannot see.
	 * A clickable one can still close its own card, and its author chose to let
	 * it speak from behind the model.
	 */
	useEffect(() => {
		if (!openId) return
		if (
			inertIds.has(openId) ||
			!markers.some((marker) => marker.id === openId)
		) {
			setOpenId(null)
		}
	}, [inertIds, markers, openId])

	/**
	 * An open card closes when the view leaves the camera its marker flew to,
	 * by whatever route: the way back, Escape, a camera switcher or a host.
	 */
	const previousCameraId = useRef(activeCameraId ?? null)
	useEffect(() => {
		const previous = previousCameraId.current
		previousCameraId.current = activeCameraId ?? null
		const openMarker = markers.find((marker) => marker.id === openId)
		if (leftOpenHotspotView(openMarker, previous, activeCameraId ?? null)) {
			setOpenId(null)
		}
	}, [activeCameraId, markers, openId])

	/**
	 * A host focusing a hotspot does what clicking the marker does.
	 *
	 * Resolved against `markers` rather than the stored settings, so a hotspot
	 * the author hid or kept internal cannot be reached by id: it is not in that
	 * list on a public surface, and the command falls through doing nothing.
	 *
	 * No `hotspot_activated` event follows. That event says a visitor touched
	 * the marker, and echoing a host's own command back to it as a visitor
	 * action would be a lie the host cannot tell apart from the real thing.
	 */
	const focusHotspot = useCallback(
		(hotspotId: string) => {
			const marker = markersRef.current.find((entry) => entry.id === hotspotId)
			if (!marker) return

			// Gated on `revealContent`, or a host that asked this viewer NOT to
			// draw cards would get one drawn by its own focus call - and could
			// not close it, since neither the click path nor Escape reaches a
			// reveal handler that was never passed.
			if (revealContent && resolveHotspotPopoverContent(marker)) {
				setOpenId(marker.id)
			}
			if (marker.linkedCameraId) onActivateCamera?.(marker.linkedCameraId)
			if (marker.linkedAnimationClipId) {
				onPlayClip?.(marker.linkedAnimationClipId)
			}
			invalidate()
		},
		[invalidate, onActivateCamera, onPlayClip, revealContent]
	)

	useEffect(() => {
		onCommandExecutorReady?.({
			execute: (command) => {
				if (command.type === 'focus_hotspot') focusHotspot(command.hotspotId)
			}
		})
		return () => onCommandExecutorReady?.(null)
	}, [focusHotspot, onCommandExecutorReady])

	const registerAnchor = useCallback((id: string, node: Group | null) => {
		if (node) anchors.current.set(id, node)
		else anchors.current.delete(id)
	}, [])

	const setHotspotPosition = useCallback<HotspotPositionSetter>(
		(id, position) => {
			if (position === null) {
				if (overrideId.current === id) {
					overrideId.current = null
					pendingReseat.current.add(id)
				}
				// Under `frameloop="demand"` nothing else would ask for the frame that
				// puts this marker back: a release that commits nothing produces no
				// React update, so no render is scheduled either.
				invalidate()
				return
			}
			overrideId.current = id
			overridePosition.current.set(position[0], position[1], position[2])
			pendingReseat.current.delete(id)
			invalidate()
		},
		[invalidate]
	)

	useEffect(() => {
		onPositionSetterReady?.(setHotspotPosition)
		return () => onPositionSetterReady?.(null)
	}, [onPositionSetterReady, setHotspotPosition])

	/**
	 * Re-seats every anchor from stored state whenever the drawn list changes.
	 *
	 * A drag writes these positions outside React, and R3F only re-applies a
	 * `position` prop it sees change between renders - so a commit that happens
	 * to land on the value the anchor already holds would leave it stuck at the
	 * drag position for good.
	 *
	 * The marker being dragged is skipped: an unrelated edit landing mid-drag, a
	 * rename typed in a sidebar, would otherwise snap it back to wherever the
	 * author picked it up.
	 */
	useEffect(() => {
		// A hotspot that leaves the list mid-drag takes its override with it.
		// Otherwise a marker that later remounts under the same id - a consumer
		// toggling `includeHidden`, say - would be yanked to the stale position on
		// its first frame.
		if (
			overrideId.current &&
			!markers.some((marker) => marker.id === overrideId.current)
		) {
			pendingReseat.current.delete(overrideId.current)
			overrideId.current = null
		}

		for (const marker of markers) {
			if (marker.id === overrideId.current) continue
			anchors.current.get(marker.id)?.position.set(...marker.position)
		}
	}, [markers])

	/**
	 * Puts the dragged marker where the gizmo is, before anything projects from
	 * it.
	 *
	 * Priority -1 is load-bearing. drei's `Html` subscribes at priority 0 and
	 * calls `updateWorldMatrix(true, false)`, which recomputes each ancestor's
	 * local matrix from its `position` - so a plain `.position.copy()` on this
	 * group lands in the same frame, provided it happened first. R3F sorts
	 * subscribers ascending and, at equal priority, a child subscribes before its
	 * parent, so at 0 the `Html` would project before this write and the marker
	 * would trail the gizmo by a frame. Only a positive priority takes the render
	 * loop over, so a negative one costs nothing.
	 */
	useFrame(() => {
		const id = overrideId.current
		if (id) anchors.current.get(id)?.position.copy(overridePosition.current)

		// Deliberately not behind the `if` above: a marker released while a
		// different one is being dragged would otherwise wait for that drag to end,
		// and the single slot this used to be would have lost it by then.
		for (const released of pendingReseat.current) {
			// Picked up again before this ran; its override owns the anchor now.
			if (released === id) continue
			pendingReseat.current.delete(released)
			const marker = markers.find((entry) => entry.id === released)
			if (marker)
				anchors.current.get(released)?.position.set(...marker.position)
		}
	}, -1)

	const raycaster = useMemo(() => {
		const instance = new Raycaster()
		// Both default to a 1-unit radius, in world space, and both are radii
		// around the ray rather than hits on it. The viewer normalizes a model's
		// diagonal into [0.5, 5], so on a glTF carrying point-cloud or line
		// primitives every vertex in the scene would land inside that radius and
		// every hotspot would report itself permanently occluded.
		instance.params.Points.threshold = 0
		instance.params.Line.threshold = 0
		return instance
	}, [])
	const target = useRef(new Vector3())
	const direction = useRef(new Vector3())
	const elapsed = useRef(0)
	// Forces the next frame to re-test instead of waiting out the interval, so a
	// changed hotspot list or a swapped model never renders against stale state.
	const stale = useRef(true)
	const lastOverrideId = useRef<string | null>(null)
	// The model the last pass cast against, so a swap is told from an edit.
	const testedModel = useRef<Object3D | null>(null)

	/*
	  The occlusion query, loaded the first time a drawn marker asks to be
	  occluded rather than with the viewer.

	  It brings three-mesh-bvh, a chunk of about 15KB gzipped, and most scenes have no
	  hotspots at all - every published embed would pay for it on a product
	  page that never casts a ray. Until it arrives the pass treats every
	  marker as unoccluded, the same reading it gives a marker being dragged,
	  and it re-tests on the frame after: the model the markers sit on is far
	  larger than this chunk, so the gap is rarely one a visitor can see.

	  If it never arrives - a tab left open across a deploy asks for a chunk
	  hash that is gone - the markers stay drawn and nothing fades. That is the
	  same reading, kept, and the useful one: a marker shown over geometry is
	  a cosmetic fault, a marker that cannot be seen or clicked is a broken one.
	*/
	const query = useRef<{
		isRayBlocked: typeof IsRayBlocked
		buildTrees: typeof BuildTrees
	} | null>(null)
	const needsOcclusion =
		showMarkers && markers.some((marker) => marker.occlusionEnabled)
	useEffect(() => {
		if (!needsOcclusion || query.current) return
		import('./occlusion-raycast').then(
			({ isRayBlocked, buildTrees }) => {
				query.current = { isRayBlocked, buildTrees }
				stale.current = true
				invalidate()
			},
			() => {}
		)
	}, [invalidate, needsOcclusion])

	// Keyed on what the pass actually reads, not on array identity: a caller that
	// rebuilds its hotspot array each render - which is the normal shape for
	// state-derived settings - would otherwise mark every render stale and
	// collapse the interval back to a full raycast per marker per frame.
	const inputs = markers
		.map(
			(marker) =>
				`${marker.id}:${marker.position.join()}:${marker.occlusionEnabled}`
		)
		.join('|')

	useEffect(() => {
		stale.current = true
	}, [inputs, model])

	useFrame((_state, delta) => {
		// Both edges of a drag re-test on the next frame rather than waiting out
		// the interval. The release edge is usually covered by `inputs` changing,
		// but not for a drag that ends exactly where it started.
		if (overrideId.current !== lastOverrideId.current) {
			lastOverrideId.current = overrideId.current
			stale.current = true
		}

		elapsed.current += delta
		if (!stale.current && elapsed.current < OCCLUSION_INTERVAL_SECONDS) return
		const forced = stale.current
		elapsed.current = 0
		stale.current = false

		const next = new Set<string>()

		// Nothing is drawn, so nothing can be faded. The pass is one raycast per
		// marker at 15Hz, and a host that suppressed the markers is paying for it
		// on every visitor's machine for no visible result.
		const loaded = query.current
		if (model && showMarkers && loaded) {
			/*
			  The model's bounds trees are built a slice a frame before the first
			  pass casts, rather than all at once by it: on a model of a million
			  triangles that one pass held the frame for over a second. Until
			  they are, the pass comes back on the next frame.
			*/
			const start = startOcclusionPass({
				anyOccludes: markers.some((marker) => marker.occlusionEnabled),
				buildTrees: () => loaded.buildTrees(model),
				modelChanged: model !== testedModel.current
			})
			if (start !== 'cast') {
				if (start === 'clear-and-wait') {
					setOccludedIds((previous) =>
						previous.size === 0 ? previous : new Set()
					)
				}
				stale.current = true
				invalidate()
				return
			}
			testedModel.current = model
			const { isRayBlocked } = loaded

			// r3f updates world matrices after every useFrame subscriber has run, and
			// `Center` writes its offset in a layout effect, so the pass forced by a
			// model swap would otherwise test against the previous placement.
			if (forced) model.updateWorldMatrix(true, true)

			/*
			  The occlusion tolerance is a fraction of the model's own size, so the
			  diagonal is measured here, once per pass, rather than cached against the
			  model's identity. Normalization rescales the model through an ancestor
			  group without replacing the object, so an effect keyed on `model` would
			  hold a stale diagonal for exactly the edit this tolerance has to survive.
			  A `Box3` walk reads each mesh's cached bounds rather than its triangles,
			  so at 15Hz it measured under 8ms a second on a 113-mesh model - and it
			  is skipped entirely when every marker has occlusion off, which is a
			  scene that casts no rays at all.
			*/
			const diagonal = markers.some((marker) => marker.occlusionEnabled)
				? measureBox.current
						.setFromObject(model)
						.getSize(measureSize.current)
						.length()
				: 0

			for (const marker of markers) {
				if (!marker.occlusionEnabled) continue
				/*
				  The marker being dragged is left un-occluded for the whole gesture.

				  Its stored position is deliberately not being rewritten yet, so the
				  only point this pass could test is the one the author already
				  dragged away from. There is no true answer mid-gesture, and the
				  useful rendering of "unknown" is "visible": the author is looking
				  straight at the thing they are dragging, and fading it to 15% under
				  a `TransformControls` gizmo that stays fully drawn is the worst
				  reading available. Truth returns on the frame after release.
				*/
				if (marker.id === overrideId.current) continue

				target.current.set(...marker.position)
				direction.current.subVectors(target.current, camera.position)
				const far = occlusionRayFar(direction.current.length(), diagonal)
				if (far === 0) continue

				raycaster.set(camera.position, direction.current.normalize())
				raycaster.near = 0
				raycaster.far = far
				// `set` leaves this null, unlike `setFromCamera`. `Sprite.raycast`
				// dereferences it, so a model containing one would throw here every
				// tick and take the render call for that frame with it.
				raycaster.camera = camera

				if (isRayBlocked(model, raycaster)) next.add(marker.id)
			}
		}

		// One state write for the whole set, and only when it actually changed:
		// this runs inside the frame loop, where a write per marker per tick would
		// re-render each marker's own portal root.
		setOccludedIds((previous) =>
			previous.size === next.size && [...next].every((id) => previous.has(id))
				? previous
				: next
		)
	})

	// `revealContent` off draws no card from any source, held ones included,
	// for the reason `focusHotspot` gives above.
	const shownId = revealContent
		? resolveOpenHotspotId(revealedId, openId, inertIds)
		: null

	// Under `frameloop="demand"` a held card would otherwise wait for an
	// unrelated frame, and the card measures its own placement from one.
	useEffect(() => {
		invalidate()
	}, [shownId, invalidate])

	if (markers.length === 0 || !showMarkers) return null

	return (
		<>
			{markers.map((marker) => (
				<HotspotMarker
					key={marker.id}
					marker={marker}
					occluded={occludedIds.has(marker.id)}
					selected={marker.id === selectedId}
					/*
					  Compared rather than matched by hotspot id, because the camera
					  is what the viewer is actually looking through: a marker whose
					  camera a host activated directly lights up the same way one
					  the visitor clicked does.
					*/
					current={!!activeCameraId && marker.linkedCameraId === activeCameraId}
					color={color}
					onActivate={onActivateCamera}
					onPlayClip={onPlayClip}
					onSelect={onSelect}
					onActivated={onHotspotActivated}
					open={marker.id === shownId}
					onReveal={revealContent ? handleReveal : undefined}
					onAnchorRef={registerAnchor}
				/>
			))}
		</>
	)
}

export default SceneHotspots
