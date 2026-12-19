import { isSceneCamera } from '@vctrl/core'

import { isHotspotArtworkPath } from './hotspot-artwork'
import { isPairedHotspotCamera } from './scene-camera'

import type { EverySceneSettingsSection } from './scene-settings-sections'
import type { SceneSettings } from '@vctrl/core'

/**
 * The single owner of "what scene settings may an external embed see?".
 *
 * Filtering the `hotspots` array is not enough. A hotspot carries a
 * `linkedCameraId` pointing at an entry in `camera.cameras` with
 * `kind: 'hotspot'`, and that entry holds the viewpoint's full pose and name.
 * Dropping the hotspot while keeping its camera leaves the "hidden" viewpoint
 * readable in the manifest JSON *and* reachable at runtime: `@vctrl/embed`
 * exposes `activateCamera(cameraId)`, so any third-party page could fly an
 * anonymous visitor straight to it. `internalOnly` is a visibility contract
 * (see `SceneSettings.hotspots` in `@vctrl/core`), so it has to hold across
 * every field that can resurrect the hotspot, not just the array it lives in.
 *
 * Pure - no database import and no `.server` suffix - so the rule is testable
 * on its own rather than only through a route.
 */

/**
 * Removes everything an embed must not see from a scene's settings.
 *
 * - `internalOnly` hotspots, and any hotspot camera no surviving hotspot links
 *   to. A camera counts as a hotspot camera when it is tagged `kind: 'hotspot'`
 *   or carries a publisher-minted paired-camera id - see the comment on
 *   `isVisibleCamera`. Orphans go too: a hotspot camera whose hotspot was
 *   deleted is a viewpoint nothing on the published surface can reach.
 * - Interactions that would activate a removed camera, and the active-camera
 *   selection if it pointed at one.
 * - A `shadows.baked` pointer the asset gate would refuse. `bakeAssetId` is the
 *   id `selectEmbedServableAssets` authorized; anything else is a stale or
 *   tampered reference whose bytes the embed cannot fetch anyway, so shipping
 *   the id would leak an internal identifier for nothing.
 * - A marker's uploaded artwork path, which only a session can load. It
 *   becomes the embed's own URL for that asset when `hotspotArtwork` says the
 *   asset is servable, and is dropped otherwise, for the bake's reason. Without
 *   `hotspotArtwork` every artwork path is dropped: the safe default for a
 *   caller that only wants the redacted shape.
 */
export function redactSettingsForEmbed(
	settings: SceneSettings,
	{
		bakeAssetId,
		hotspotArtwork
	}: {
		bakeAssetId: string | null
		hotspotArtwork?: {
			/** The ids `selectEmbedServableAssets` authorized as artwork. */
			servableAssetIds: readonly string[]
			/** How this manifest addresses an asset. */
			buildAssetUrl: (assetId: string) => string
		}
	}
): SceneSettings {
	/*
	  Keyed by the path's asset id alone, not re-checked against the scene: the
	  servable ids were only ever taken from this scene's own paths, and the URL
	  written out is built here for this manifest, so a path naming another
	  scene with a servable id still resolves to this scene's copy.
	*/
	const embedArtworkUrl = (payloadUrl: string | undefined) => {
		if (!payloadUrl || !isHotspotArtworkPath(payloadUrl)) return payloadUrl
		const assetId = payloadUrl.slice(payloadUrl.lastIndexOf('/') + 1)
		return hotspotArtwork?.servableAssetIds.includes(assetId)
			? hotspotArtwork.buildAssetUrl(assetId)
			: undefined
	}

	/*
	  `internalOnly` drops the hotspot. `visible: false` keeps it, minus anything
	  it has to say.

	  Two toggles, two different promises, and only one of them was ever about
	  confidentiality - which is why the row survives here at all: it may still
	  carry a `linkedCameraId` that other settings reference.

	  What the marker carries is a different matter. "Show this marker in the
	  published scene", switched off, reads to an author as "this does not go
	  out", and while the only author string on a hidden hotspot was a short
	  `name` that was a tolerable gap. It is not tolerable for up to 2000
	  characters of body prose, a link, and an artwork URL that may be an inline
	  data URI: the viewer draws none of them for a hidden marker, so nothing on
	  screen would ever tell the author they had been served to every anonymous
	  embed visitor.
	*/
	const visibleHotspots = settings.hotspots
		?.filter((hotspot) => !hotspot.internalOnly)
		.map((hotspot) =>
			hotspot.visible === false
				? {
						...hotspot,
						body: undefined,
						linkUrl: undefined,
						payloadUrl: undefined,
						// Not a secret: clip names ship in the published model. But a
						// hidden marker is never drawn and `focus_hotspot` cannot reach
						// it, so the link can do nothing there.
						linkedAnimationClipId: undefined
					}
				: { ...hotspot, payloadUrl: embedArtworkUrl(hotspot.payloadUrl) }
		)

	const linkedCameraIds = (hotspots: typeof settings.hotspots) =>
		new Set(
			(hotspots ?? [])
				.map((hotspot) => hotspot.linkedCameraId)
				.filter((cameraId): cameraId is string => Boolean(cameraId))
		)

	const visibleHotspotLinks = linkedCameraIds(visibleHotspots)

	/*
	  Linkage deliberately is NOT what makes a camera a hotspot camera. A hotspot
	  may link any camera the author picks, including the scene's own default -
	  the picker offers every camera and the server validates only that the id
	  exists. Promoting a camera on linkage alone would let one internal hotspot
	  delete the scene's opening view from the embed. That camera is a scene
	  camera in its own right and its pose is public regardless; only the hotspot
	  has to disappear.
	*/
	const isVisibleCamera = (camera: { cameraId?: string; kind?: string }) => {
		const cameraId = camera.cameraId

		if (isPairedHotspotCamera(camera)) {
			return cameraId !== undefined && visibleHotspotLinks.has(cameraId)
		}

		return isSceneCamera(camera)
	}

	const cameras = settings.camera?.cameras
	const visibleCameras = cameras?.filter(isVisibleCamera)

	const removedCameraIds = new Set(
		(cameras ?? [])
			.filter((camera) => !isVisibleCamera(camera))
			.map((camera) => camera.cameraId)
	)

	const camera = settings.camera
		? {
				...settings.camera,
				cameras: visibleCameras,
				activeCameraId:
					settings.camera.activeCameraId !== undefined &&
					removedCameraIds.has(settings.camera.activeCameraId)
						? undefined
						: settings.camera.activeCameraId
			}
		: settings.camera

	// A rule whose only action is now gone would fire as a no-op, so the rule
	// goes with it rather than being left half-applied.
	const interactions = settings.interactions
		?.map((interaction) => ({
			...interaction,
			actions: interaction.actions.filter(
				(action) =>
					action.type !== 'activate_camera' ||
					!removedCameraIds.has(action.cameraId)
			)
		}))
		.filter((interaction) => interaction.actions.length > 0)

	const shadows = settings.shadows
		? {
				...settings.shadows,
				baked:
					settings.shadows.baked &&
					settings.shadows.baked.assetId === bakeAssetId
						? settings.shadows.baked
						: undefined
			}
		: settings.shadows

	/*
	  Every section named, so a section added to `SceneSettings` fails to
	  compile here until someone decides whether an anonymous embed may see it.
	  A spread of `settings` published whatever it held.
	*/
	const published: EverySceneSettingsSection = {
		animation: settings.animation,
		bounds: settings.bounds,
		controls: settings.controls,
		environment: settings.environment,
		lighting: settings.lighting,
		normalization: settings.normalization,
		presentation: settings.presentation,
		hotspots: visibleHotspots,
		camera,
		interactions,
		shadows,
		// Already in the published model; the names would only describe how
		// the author's source differed from it.
		materials: undefined
	}
	return published
}
