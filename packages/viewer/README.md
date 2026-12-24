# @vctrl/viewer

[![NPM Downloads](https://img.shields.io/npm/dm/%40vctrl%2Fviewer?logo=npm&logoColor=%23fc6c18&label=%40vctrl%2Fviewer%20%7C%20NPM%20Downloads&color=%23fc6c18)](https://www.npmjs.com/package/@vctrl/viewer)
[![Storybook](https://img.shields.io/badge/Storybook-Docs-fc6c18?logo=storybook&logoColor=%23fc6c18)](https://main--672b9522ee5bda25942a731c.chromatic.com/?path=/docs/viewer-vectreal-viewer--docs)

A ready-to-use React component for rendering and interacting with 3D models. Built on top of [Three.js](https://threejs.org) and [React Three Fiber](https://docs.pmnd.rs/react-three-fiber/getting-started/introduction).

---

## Installation

```bash
npm install @vctrl/viewer
# or
pnpm add @vctrl/viewer
```

**Peer dependencies:** `react` 19, `three` and `@react-three/fiber`. npm and pnpm
install them automatically. If your package manager doesn't install peer
dependencies automatically (e.g. Yarn), add them to your own dependencies.

**Module format:** ES modules only. Import it from any bundler or browser.

---

## Quick start

```tsx
import { useLoadModel } from '@vctrl/hooks/use-load-model'
import { VectrealViewer } from '@vctrl/viewer'
import '@vctrl/viewer/css'

function App() {
	const { file } = useLoadModel()
	return <VectrealViewer model={file?.model} />
}
```

Or, with a model already hosted somewhere, give it the address:

```tsx
<VectrealViewer src="https://cdn.example.com/models/chair.glb" />
```

> You must import the CSS bundle (`@vctrl/viewer/css`) for the viewer to render correctly.

---

## `VectrealViewer` props

| Prop                           | Type                                                    | Required | Description                                                                      |
| ------------------------------ | ------------------------------------------------------- | -------- | -------------------------------------------------------------------------------- |
| `model`                        | `Object3D`                                              | No\*     | The Three.js scene to display. Optional only if you supply scene content via `children`; with neither, nothing renders. |
| `src` | `string \| URL` | No | A model file to load from a URL (GLB, glTF, STL, FBX, OBJ), fetched and parsed in the browser. Ignored while `model` is set. See below |
| `srcOptions` | `SrcLoadOptions` | No | `init` for every request (headers, `credentials`, a `signal`), and `dracoDecoderPath` / `ktx2TranscoderPath` for a compressed model (`/draco/` and `/basis/` on your origin by default) |
| `onLoad` | `({ model, animations }) => void` | No | Called once `src` has loaded |
| `onLoadError` | `(error: unknown) => void` | No | Called when `src` could not be fetched or parsed. The error is a `ModelFetchError` from `@vctrl/core/model-loader` when the fetch failed |
| `children`                     | `React.ReactNode`                                       | No       | Scene content rendered inside the canvas, alongside or instead of `model`        |
| `className`                    | `string`                                                | No       | Additional CSS classes for the viewer container                                  |
| `theme`                        | `'light' \| 'dark' \| 'system'`                         | No       | Color scheme of the built-in controls. Default `system`, which follows the visitor's browser setting as it changes. The viewer root carries the matching `light` or `dark` class                                                |
| `enableViewportRendering`      | `boolean`                                               | No       | Render only while in viewport, default `true`                                    |
| `enablePostProcessing`         | `boolean`                                               | No       | Render through the viewer's composer: ambient occlusion, and edge smoothing that converges once the camera stops. Set `false` when `children` bring their own `EffectComposer`. Whether the canvas is multisampled follows this value when the canvas is created. Default `true`                                    |
| `boundsOptions`                | `BoundsProps`                                           | No       | Scene bounds and framing behavior                                                |
| `cameraOptions`                | `CameraProps`                                           | No       | Perspective camera configuration                                                 |
| `controlsOptions`              | `ControlsProps`                                         | No       | OrbitControls configuration                                                      |
| `freeCamera` | `boolean` | No | The host's own editing view: each camera's own limits, the orbit point's clamp to the model and the guard that keeps the camera out of it are off. `controlsOptions` still applies. Default `false`, what a visitor gets; see [Camera limits](#camera-limits) |
| `envOptions`                   | `EnvironmentProps`                                      | No       | Drei `Environment` configuration                                                 |
| `shadowsOptions`               | `ShadowsProps`                                          | No       | Shadow behavior configuration                                                    |
| `normalizationOptions`         | `NormalizationOptions`                                  | No       | Clamps the model's bounding-box diagonal at runtime, without touching the model data |
| `hotspots`                     | `HotspotDefinition[]`                                   | No       | Point-of-interest markers anchored in world space. Each can carry a body and a link, and fly a linked camera. Behind the model a marker fades (`occlusionEnabled`, default `true`) and takes no input unless `clickableWhenOccluded` is `true` |
| `hotspotColor`                 | `string`                                                | No       | Overrides the marker fill. The default is neutral so it does not compete with the product. The step numeral stays dark ink, so a dark or saturated fill needs `--vctrl-hotspot-ink` overridden on the container |
| `showHotspotMarkers`           | `boolean`                                               | No       | Draws the markers, default `true`. `false` leaves them resolved but undrawn, so a host can still reach them by id |
| `revealHotspotContent`         | `boolean`                                               | No       | Opens a card on click, default `true`. `false` still flies the camera and still reports the activation |
| `label` | `string` | No | The viewer's accessible name: what the scene shows, in a sentence. A screen reader announces it as a 3D viewer, with the keys it takes: while its controls are on, Tab reaches it, the arrows orbit, Shift and the arrows pan, plus and minus zoom, and Home returns to the camera in use |
| `showSceneViewReturn` | `boolean` | No | Draws a "Back to scene view" control while the view stands at a camera a hotspot flew it to, and lets Escape inside the viewer do the same. Default `true`. Both return to the scene camera the visitor was on before, or the scene's default |
| `showFullscreenButton` | `boolean` | No | Draws a button in the bottom-right corner, above any playback controls, that shows the viewer full screen, where the browser allows it (an iframe needs `allowfullscreen`). Default `false` |
| `showViewButtons` | `boolean` | No | Draws zoom in and out, turn (up, left, right, down) and reset buttons in a column at the right edge, above full screen, for visitors who cannot drag, pinch or scroll; two columns where the stage is short. Each press moves as far as the matching key, within the camera's limits; zoom the camera in view turns off, or turning where it is held in place, is left out. Default `false` |
| `showInteractionHint` | `boolean` | No | Shows a short line on how to move the scene on its lower edge once it is ready, worded for touch, mouse or keys and the controls that are on, gone on the first interaction and not before, once per page view. A moment later, if nobody has acted, a hand turns the scene a little and back (not by keyboard, not where the scene cannot turn or turns by itself; in place under reduced motion). Default `false`; `set_interaction_hint` withdraws both |
| `interactionHintMode` | `'once' \| 'whileEnabled'` | No | How long the `showInteractionHint` line stays. `once` (default): gone for good on the first interaction. `whileEnabled`, for an authoring preview: shown whenever `showInteractionHint` is on, whatever the visitor does, and again, with the hand, each time it is turned back on |
| `unloadWhenOffscreen` | `boolean` | No | With viewport rendering on, frees the WebGL context while the viewer is out of view and shows its last frame on return until it draws again. `false` keeps the scene in memory and only stops drawing off-screen. Default `true` |
| `interactionStart` | `'immediate' \| 'tap'` | No | Deprecated, and still supported with no removal scheduled: show a `ViewerPoster` (below) until the visitor asks for the scene instead. `tap` holds orbit, zoom and pan until the visitor presses a "Tap to rotate" button, and a "Done" button hands scrolling back. Default `immediate` |
| `locale` | `string` | No | A BCP 47 tag for the language of the viewer's own words: its buttons, the first-time hint, "How to move" and what screen readers hear. `de` or `de-AT` loads the German catalog the first time it is needed, and English shows meanwhile and for a language with no catalog. Default: the browser's language. See [Languages](#languages) |
| `messages` | `Partial<ViewerMessages>` | No | Words to show instead of the catalog's, by key. Keys left out come from the catalog `locale` picked. See [Languages](#languages) |
| `animations` | `AnimationClip[]` | No | The model's animation clips, as parsed from the same glTF. Without them no animation runtime is mounted |
| `animationOptions` | `AnimationSettings` | No | How those clips play: on or off, together or in sequence, autoplay, per-clip loop, speed and offset, and whether the viewer shows its playback controls |
| `showAnimationControls` | `boolean` | No | Lets the viewer draw its playback controls when `animationOptions.showControls` asks for them. Default `true`. Set `false` to draw your own with the exported `AnimationControls` (it carries no placement: position it with `className`) or any UI, driven by `set_animation_playing` and `restart_animation` and following `animation_state_changed` |
| `materialVariant` | `string \| null` | No | The model's material variant (`KHR_materials_variants`) to show, by name. Absent, `null` or a name the model does not have shows its own materials. A host can switch with the `set_material_variant` command, and `material_variant_changed` reports the names |
| `showMaterialVariantPicker` | `boolean` | No | Draws the viewer's picker between the model's material variants, when it has two or more: a track while they fit, the camera switcher's stepper otherwise. Default `false`. It switches through `set_material_variant`; `MaterialVariantPicker` is exported for a host's own layout |
| `showCameraControls` | `boolean` | No | Lets the viewer draw its switcher between scene cameras when the scene has two or more and `cameraOptions.showControls` is not `false`; hotspot cameras never count. Default `true`. Set `false` to draw your own with the exported `CameraControls` (it carries no placement: position it with `className`) or any UI, driven by `activate_camera` and following `camera_changed` |
| `selectedHotspotId`            | `string \| null`                                        | No       | Draws one marker as the current one. Editing surfaces only                       |
| `showInternalHotspots`         | `boolean`                                               | No       | Draws hotspots the author kept backstage. Editing surfaces only                  |
| `showHiddenHotspots`           | `boolean`                                               | No       | Draws hotspots the author hid. Editing surfaces only                             |
| `onHotspotSelect`              | `(id: string) => void`                                  | No       | Picks a marker instead of activating it. Passing it makes selection win over both content and camera |
| `revealedHotspotId`            | `string \| null`                                        | No       | Holds this marker's card open, or every card closed with `null`. Undefined leaves cards to visitors' clicks. Editing surfaces only |
| `onHotspotPositionSetterReady`  | `(setter: HotspotPositionSetter \| null) => void`        | No       | Receives a setter that moves a marker without moving the hotspot, for a drag gizmo. Editing surfaces only |
| `shadowLightEditable`          | `boolean`                                               | No       | Renders an in-scene draggable handle for aiming the shadow light. Editing surfaces only. Deprecated: turn `lighting.environment.rotation` instead, which turns every environment light with it |
| `staticShadowBake`             | `boolean`                                               | No       | Bakes the accumulative shadow in one pass on mount instead of fading it in, default `false` |
| `bakedShadow`                  | `BakedShadow`                                           | No       | A persisted shadow bake to render instead of recomputing one                     |
| `popover`                      | `React.ReactNode`                                       | No       | Optional info popover slot. Its content is unmounted until the viewer reaches `ready`, after the loader's cross-fade |
| `loader`                       | `React.ReactNode`                                       | No       | Custom loading UI, default is a built-in spinner. `loader={null}` renders no loader and skips the `loaded` cross-fade, taking the viewer from `loading` straight to `ready` |
| `errorFallback` | `React.ReactNode` | No | Shown in place of `loader` when `src` could not be loaded. Default is a one-line message; `null` shows nothing |
| `loadingThumbnail`             | `ViewerLoadingThumbnail`                                | No       | Optional blurred loading thumbnail                                               |
| `onScreenshot`                 | `(dataUrl: string) => void`                             | No       | Called when a screenshot is captured                                             |
| `onScreenshotCaptureReady`     | `(capture: SceneScreenshotCapture \| null) => void`     | No       | Receives a capture function for on-demand screenshots                            |
| `onCameraSnapshotCaptureReady` | `(capture: SceneCameraSnapshotCapture \| null) => void` | No       | Receives a capture function for the current camera pose                          |
| `onInteractionEvent`           | `(event: ViewerInteractionEvent) => void`               | No       | Receives viewer lifecycle and runtime interaction events                         |
| `onCommandExecutorReady`       | `(executor: ViewerHostExecutor \| null) => void`        | No       | Receives a minimal imperative runtime command executor, with `redraw()`          |
| `enablePicking` | `boolean` | No | Lets a click or tap on a part of the model emit `node_picked`. Default `false` |
| `onScreenAnchorTrackerReady` | `(tracker: ScreenAnchorTracker \| null) => void` | No | Receives a tracker that follows a node or a model-space point on screen each frame, with whether the model hides it |
| `onShadowBakeReady`            | `(capture: ShadowBakeCapture \| null) => void`          | No       | Receives a function that captures the settled shadow bake as a density PNG       |
| `onShadowLightChange`          | `(position: [number, number, number]) => void`          | No       | Called with a new shadow light position, in model-size units, while the handle is dragged. Deprecated: turn `lighting.environment.rotation` instead, which turns every environment light with it |
| `onViewChange` | `(view: ViewerView) => void` | No | Called as the orbit camera moves, with where it looks from: `azimuth` in degrees around the vertical axis (0 from +Z, 90 from +X) and `elevation` above the horizon, as the environment lights measure them. Turns under half a degree are not reported. Pass a stable function |
| `onRawDiagonalComputed`        | `(diagonal: number) => void`                            | No       | Called with the pre-normalization bounding-box diagonal whenever the model changes |
| `onModelCameras` | `(cameras: ModelCamera[]) => void` | No | Called once per model with the cameras its glTF carries, in the scene's space after centering: each with its `name`, `position`, a `target` straight ahead at the model's center, its `fov` in degrees and its authored `aspect`. An animated or orthographic camera comes back as `{ name, skipped }` with the reason. The viewer keeps its own framing; a host decides whether to offer them |

### Notes on content source

`model` is optional because you can also pass `src`, or render scene content via `children`. With none of them, nothing renders.

**Loading from a URL.** `src` covers the case where you have an address rather
than a loaded model. The viewer fetches the file, parses it and draws it, showing
`loader` meanwhile and `errorFallback` if it fails, and `children` render once
the model has. The parsers come from
`@vctrl/core` and load the first time `src` is used, so a page that only passes
`model` never downloads them. The host has to allow cross-origin reads. A `.gltf`
brings the buffers and images it references on its own origin. A URL with no
extension opens when its bytes are a GLB. A new address loads afresh, and a new
`srcOptions` object at the same address does not. For a URL someone else
supplied, pass `srcOptions={{ init: { credentials: 'omit' } }}`. To load through
your own state, with progress and errors in one place, use `useLoadModel`'s
`{ kind: 'url' }` source from `@vctrl/hooks` and pass `model` instead.

A still viewer stops drawing. Once the camera stops it renders a few dozen extra frames to smooth edges and settle ambient occlusion, then draws nothing until something changes. Moving objects are detected on their own, so `children` that animate in `useFrame` keep rendering. A child that changes only a material, a uniform or a texture must call `invalidate()` from `useThree`, the same contract React Three Fiber sets for on-demand rendering.

The editor affordances exist for editing surfaces such as the Publisher: `staticShadowBake`, `bakedShadow`, `onShadowBakeReady`, and the hotspot props above - `selectedHotspotId`, `showInternalHotspots`, `showHiddenHotspots`, `onHotspotSelect`, `revealedHotspotId` and `onHotspotPositionSetterReady`. Public and embedded viewers omit them.

`shadowLightEditable`, `editableLightRole` and `onShadowLightChange` are deprecated, and still supported with no removal scheduled: a light aimed on its own leaves the environment's bright region it was set against. Turn `lighting.environment.rotation` instead, which turns every environment light with it.

### Showing a poster until the visitor asks

`ViewerPoster`, from `@vctrl/viewer/poster`, is the scene's still image with one
**View in 3D** button. That entry imports React and the viewer's words and
stylesheet, not three.js, so a page that shows the poster first downloads the
viewer only once someone presses it. Nothing of the scene is mounted behind it:
no hotspot, control or key responds, and the page scrolls as usual.

```tsx
import { ViewerPoster } from '@vctrl/viewer/poster'
import { lazy, Suspense, useState } from 'react'

const VectrealViewer = lazy(() =>
  import('@vctrl/viewer').then((module) => ({ default: module.VectrealViewer }))
)

function Scene() {
  const [started, setStarted] = useState(false)
  const poster = (
    <ViewerPoster
      thumbnail="/scene-thumbnail.webp"
      label="A ceramic vase"
      state={started ? 'loading' : 'idle'}
      onActivate={() => setStarted(true)}
    />
  )
  if (!started) return poster
  return (
    <Suspense fallback={poster}>
      <VectrealViewer src="/vase.glb" label="A ceramic vase" />
    </Suspense>
  )
}
```

`state` is `idle`, `loading` (the viewer's loader where the button was) or
`failed` (a "Couldn't load, try again" button); `loader` replaces the loader,
and `locale`, `messages` and `theme` work as on `VectrealViewer`. The image is
laid out as the viewer lays out a contained `loadingThumbnail`, so passing the
same image there lines the two up.

---

## Languages

Every word the viewer shows or announces sits behind a key in one catalog,
`ViewerMessages`. English is built in. Each other language is a separate file
that loads only when a viewer needs it, so a page downloads just the one it
shows. The viewer has English and German (`en`, `de`).

```tsx
// Follows the browser, or set a tag: German loads on demand.
<VectrealViewer model={model} locale="de-AT" />

// Change one wording.
<VectrealViewer model={model} messages={{ tapToRotate: 'Tap to spin' }} />

// A language the viewer has no catalog for: pass every key.
import type { ViewerMessages } from '@vctrl/viewer'
const fr: ViewerMessages = { tapToRotate: 'Touchez pour tourner' /* , ... */ }
<VectrealViewer model={model} locale="fr" messages={fr} />
```

To bundle a catalog instead of loading it, import it and pass it as
`messages`: `import { de } from '@vctrl/viewer/locales/de'`. Messages with
placeholders, such as `hotspotStep` (`{name}, step {step} of {count}`), keep
them in every language.

## Camera options (`CameraProps`)

`cameraOptions` accepts:

```ts
type CameraProps = {
	activeCameraId?: string
	cameras?: Array<
		PerspectiveCameraProps & {
			cameraId: string
			name: string
			kind?: 'scene' | 'hotspot'
			initial?: boolean
			target?: [number, number, number]
			constraints?: CameraConstraints
		}
	>
	sceneTransition?: {
		type: 'linear' | 'object_avoidance' | 'none'
		duration?: number
		easing?: 'linear' | 'ease_in' | 'ease_out' | 'ease_in_out'
	}
	showControls?: boolean
}
```

Each camera entry extends `PerspectiveCameraProps` from Drei and adds viewer-specific camera switching metadata. Transitions between cameras are configured once at the scene level via `sceneTransition`, not per camera. Without one, a switch flies Smart (`object_avoidance`): one second, eased at both ends, keeping clear of the model's bounds so the camera turns around the subject rather than through it. Pass `sceneTransition: { type: 'linear' }` for a straight move, or `{ type: 'none' }` to cut. `showControls: false` keeps the viewer's camera switcher off for this scene; absent, it shows whenever there are two or more scene cameras.

```tsx
<VectrealViewer
	cameraOptions={{
		activeCameraId: 'default',
		sceneTransition: {
			type: 'linear',
			duration: 900,
			easing: 'ease_in_out'
		},
		cameras: [
			{
				cameraId: 'default',
				name: 'Default',
				initial: true,
				position: [0, 5, 8],
				fov: 55,
				near: 0.1,
				far: 1000
			}
		]
	}}
/>
```

### Sampling a flight outside the viewer

`sampleCameraFlight` is the flight between two cameras as a pure function of raw progress, the same one the viewer samples every frame. A renderer that draws frames itself, out of order or at a fixed rate, calls it per frame and gets the path the viewer flies. It is defined in `@vctrl/core/scene-camera`, which needs only `three`. The older `@vctrl/viewer/camera-flight` entry point and the viewer's root export still work, but are deprecated and may be removed in `@vctrl/viewer` 4.0.0.

```ts
import { sampleCameraFlight } from '@vctrl/core/scene-camera'
import { Sphere, Vector3 } from 'three'

const flight = {
	type: 'object_avoidance', // or 'linear'
	from: { position: new Vector3(0, 1, 4), target: new Vector3(), fov: 50 },
	to: { position: new Vector3(0, 0.3, -1), target: new Vector3(0, 0, -0.4), fov: 40 },
	easing: 'ease_in_out',
	bounds: new Sphere(new Vector3(), 0.6) // the model's world bounding sphere
}

// rawProgress = elapsed / duration, 0 to 1, linear in time
const { position, target, fov, quaternion } = sampleCameraFlight(flight, rawProgress)
```

`quaternion` looks at `target`, so it can be applied to a camera directly. Pass a reused frame object as the third argument to sample without allocating. `easeFlightProgress` is the easing on its own.


### Camera limits

A camera can carry `constraints`: the limits a visitor is held to while it is the camera in view.

```ts
type CameraConstraints = {
	zoom?: { enabled?: boolean; closer?: number; farther?: number }
	pan?: boolean
	tilt?: { lowest?: number; highest?: number }
	orbit?: { left: number; right: number }
}
```

- `zoom.closer` and `zoom.farther` are multiples of the camera's own distance to its target, at least 1. Left out, that side has no limit. `zoom.enabled: false` turns zoom off.
- `pan: false` keeps the orbit point where the camera put it. While pan is on, the orbit point stays inside the model's box.
- `tilt` is the elevation visitors can look from, in degrees: 0 is level, 90 looks straight down, -90 straight up.
- `orbit` is how far visitors can turn to the camera's own left and right, 0 to 180 degrees each. Left out, they can turn all the way round. A camera limited in orbit does not auto rotate unless the host turns it on with `set_auto_rotate`.

A camera's `autoRotate` and `focusOnDoubleClick` say whether the view turns by itself and whether a double-click moves the orbit point while that camera is in view. Left out, the camera takes `controlsOptions.autoRotate` and `controlsOptions.focusOnDoubleClick`, so every camera saved before they existed behaves as before. With `freeCamera`, only `controlsOptions` applies.

A camera with `constraints` owns all of its limits, and a kind it leaves out is not limited. A camera without them, which includes every camera saved before they existed, is held to `controlsOptions` as before: `enableZoom`, `enablePan`, the distance limits and the polar and azimuth angles. `enableRotate` always comes from `controlsOptions`. The limits apply when a camera is landed on; while the view flies between cameras they are open.

Whatever the limits, a visitor's move does not take the camera inside the model: a move that would end inside the model's bounding box, grown by 2% of its diagonal, or pass through it, stops at the last pose outside. A camera saved inside the box, an interior shot, is left free. A camera's own `keepOutside` replaces that choice: `true` keeps it out wherever it was saved (a view that starts inside the box moves freely until it leaves it), `false` leaves it free (`keepsOutside` in `@vctrl/core/scene-camera`). The viewer reads it on every move, so a change applies without selecting the camera again.

`freeCamera` is for a host's own editing view: each camera's own limits, the pan clamp and the guard are off, and `controlsOptions` still applies. The Publisher's editor uses it, and turns it off in Preview.

---

## Controls options (`ControlsProps`)

Based on [@react-three/drei OrbitControls](https://github.com/pmndrs/drei#orbitcontrols).

`controlsOptions` extends OrbitControls props and adds the option below. Its zoom and pan switches and its distance and angle limits hold visitors only at a camera with no [limits of its own](#camera-limits).

The option it adds:

| Option            | Type     | Description                                                                                                                                     |
| ----------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `controlsTimeout` | `number` | One-shot delay in milliseconds, measured from mount, before `OrbitControls` is enabled at all. `0` (the default) means enabled immediately |

```tsx
<VectrealViewer
	controlsOptions={{
		maxPolarAngle: Math.PI / 2,
		autoRotate: true,
		controlsTimeout: 2000
	}}
/>
```

---

## Camera snapshot callback

`onCameraSnapshotCaptureReady(capture)` gives you a function that captures the current viewer camera pose as `{ position, rotation, target, fov, framingAspect }`, plus `narrowScreens` when the camera the view is on made that choice. A snapshot handed back to `onCameraSnapshotRestoreReady`'s function then fits a narrower viewport as that camera does.

`framingAspect` is the viewport's width over its height at capture. Save it on the camera with the pose: on a narrower viewport (a phone, a slim embed) the viewer backs the camera off its target until the width you framed fits again, keeping the field of view, and scales any `minDistance` and `maxDistance` you set by the same factor. A wider viewport shows the pose as stored. Cameras without it are treated as framed at 16:9. A camera saved inside the model (an interior shot) is the exception: backing it off would put it through the model's walls, so it keeps its position and widens its field of view instead, up to 110° (or its own field of view, if wider). Past that the sides are cropped, centered. A camera's own `narrowScreens` replaces that choice: `'move-back'`, `'widen'` or `'keep'` (shown as stored, the sides cropped). Left out, the viewer decides as above.

---

## Runtime commands and events

`VectrealViewer` exposes a small runtime interaction surface for surrounding app code.

### Commands

`onCommandExecutorReady(executor)` gives you a `ViewerCommandExecutor` with `execute(command)`.

Commands can be sent as soon as the executor arrives. One the scene cannot run yet, because
the model is still loading or the viewer is out of view (the canvas mounts only near the
viewport), is held and runs once it can. Of several held commands of one type, only the
last one runs.

Current commands:

| Command                | Payload                                                                                            | Effect                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `activate_camera`      | `{ cameraId: string }`                                                                             | Transitions to one of the configured scene cameras  |
| `return_to_scene_view` | `{}` | Leaves a hotspot's camera for the scene camera the visitor was on before, or the default. Does nothing away from a hotspot |
| `set_controls_enabled` | `{ enabled: boolean }`                                                                             | Temporarily enables or disables orbit interaction   |
| `set_transition`       | `{ transitionType: 'none' \| 'linear' \| 'object_avoidance'; duration?: number; easing?: string }` | Overrides the active camera transition              |
| `set_auto_rotate`      | `{ enabled: boolean; speed?: number }`                                                             | Toggles and configures auto-rotation                |
| `set_controls_options` | `{ zoom?: boolean; pan?: boolean }`                                                                | Enables or disables zoom/pan interaction at runtime |
| `set_interaction_hint` | `{ enabled: boolean }` | Shows or withholds the first-time hint on how to move the scene |

### Redrawing after a change to the model

A still viewer draws nothing until something moves. A host that changes the model it passed in without re-rendering the viewer, a material swapped or a mesh hidden, calls `executor.redraw()` to see the change on the next frame. The executor is a `ViewerHostExecutor`: a `ViewerCommandExecutor` plus `redraw()`, which only a page holding the model can use, so the embed SDK has no equivalent.

```tsx
mesh.material = chrome
executorRef.current?.redraw()
```

### Events

`onInteractionEvent(event)` receives a `ViewerInteractionEvent`. The runtime emits six
of them:

| Event                       | Payload                        | Meaning                                     |
| --------------------------- | ------------------------------ | ------------------------------------------- |
| `viewer_ready` | none | The camera has framed the model and takes commands. Emitted again when the canvas remounts or the camera settings change |
| `initial_framing_completed` | `{ cameraId: string \| null }` | Initial framing and stabilization completed |
| `camera_changed`            | `{ cameraId: string }`         | Active camera changed                       |
| `hotspot_activated` | `{ hotspotId: string; cameraId: string \| null }` | A visitor activated a hotspot |
| `node_picked` | `{ node: string; path: string[]; point: [number, number, number] }` | With `enablePicking`, a visitor clicked a drawn part of the model; a drag picks nothing |
| `animation_state_changed` | `{ playing: boolean; activeClipId: string \| null; complete: boolean; posed: boolean }` | Animation playback started, stopped or advanced. `posed` is true while a clip holds the model off its bind pose: playing, paused, scrubbed or held at its end |
| `animation_clip_finished` | `{ clipId: string }` | One animation clip ran to its end |

`ViewerInteractionEvent` also declares `model_loaded` and `auto_rotate_changed`. Both
belong to the union a handler has to narrow, and neither is emitted by the current
runtime.

```tsx
import { useRef } from 'react'
import { type ViewerCommandExecutor, VectrealViewer } from '@vctrl/viewer'

function ViewerRuntimeExample({ model }: { model: object }) {
	const executorRef = useRef<null | ViewerCommandExecutor>(null)

	return (
		<>
			<button
				onClick={() =>
					executorRef.current?.execute({
						type: 'activate_camera',
						cameraId: 'overview'
					})
				}
			>
				Go to overview
			</button>
			<button
				onClick={() =>
					executorRef.current?.execute({
						type: 'set_controls_enabled',
						enabled: false
					})
				}
			>
				Lock controls
			</button>
			<VectrealViewer
				model={model as never}
				onCommandExecutorReady={(executor) => {
					executorRef.current = executor
				}}
				onInteractionEvent={(event) => {
					console.log('viewer event', event)
				}}
			/>
		</>
	)
}
```

---

## Environment options (`EnvironmentProps`)

Configures the [@react-three/drei `Environment`](https://github.com/pmndrs/drei#environment) component. The viewer does not use Drei's `Stage`; framing is handled by `SceneBounds` and `SceneCamera`.

`envOptions` supports a typed preset system from `@vctrl/core`:

| Option                  | Type                 | Description                                                   |
| ----------------------- | -------------------- | ------------------------------------------------------------- |
| `preset`                | `EnvironmentKey`     | Preset key such as `studio-key`, `outdoor-noon`, `night-city` |
| `environmentResolution` | `'1k' \| '4k'`       | Resolution variant for environment assets                     |
| `background`            | `boolean`            | Render environment as scene background                        |
| `backgroundBlurriness`  | `number`             | Blur strength when background is enabled                      |
| `backgroundIntensity`   | `number`             | Background intensity multiplier                               |
| `environmentIntensity`  | `number`             | Lighting intensity multiplier                                 |
| `files`                 | `string \| string[]` | Custom environment files                                      |
| `backdrop` | `SceneBackdrop` | A stage painted behind the model while `background` is off: `{ type: 'color', color }` or `{ type: 'gradient', top, bottom }`, `#rrggbb` hex. The environment still lights the model. Absent leaves the viewer transparent |

```tsx
<VectrealViewer
	envOptions={{
		preset: 'studio-key',
		environmentResolution: '1k',
		background: true,
		backgroundBlurriness: 0.2,
		environmentIntensity: 1,
		backgroundIntensity: 1
	}}
/>
```

---

## Bounds and shadows

| Prop             | Type           | Summary                                              |
| ---------------- | -------------- | ---------------------------------------------------- |
| `boundsOptions`  | `BoundsProps`  | Pass-through to Drei `Bounds` behavior               |
| `shadowsOptions` | `ShadowsProps` | Baked accumulative shadow, with an optional contact pass |

### boundsOptions (`BoundsProps`)

`BoundsProps` is forwarded to Drei `Bounds`. The viewer defaults are:

| Option        | Default |
| ------------- | ------- |
| `clip`        | `false` |
| `margin`      | `1.5`   |
| `maxDuration` | `0`     |

`clip` is `false` because near/far planes are managed per frame in `SceneModel`, so
Drei's `Bounds` is deliberately kept from writing them.

`fit` is accepted for API compatibility but ignored: `SceneBounds` always passes
`fit={false}` to Drei's `Bounds` because `SceneCamera` frames the first view
itself. That framing uses `margin`, and it is applied in one step, so `maxDuration`
does not animate it.

```tsx
<VectrealViewer
	boundsOptions={{
		clip: false,
		margin: 1.25,
		maxDuration: 300
	}}
/>
```

### shadowsOptions (`ShadowsProps`)

**Shadows are off by default.** `enabled` defaults to `false`, so every example below
needs `enabled: true` to render anything.

Whatever you pass is merged over the defaults below and rendered as Drei
`AccumulativeShadows`. The soft ground pool is not a separate mode, it is an opt-in extra
pass configured under the nested `contact` key.

Several numeric options are expressed **relative to the model's measured size**, not in
world units: `scale` is a multiple of the model footprint, and `light.radius` and
`light.position` are in model-size units. This keeps the bake proportioned for any model.

Viewer defaults:

| Option        | Default          |
| ------------- | ---------------- |
| `enabled`     | `false`          |
| `temporal`    | `true`           |
| `frames`      | `48`             |
| `alphaTest`   | `3.0`            |
| `cutoffScale` | `1`              |
| `opacity`     | `0.9`            |
| `scale`       | `2.5`            |
| `resolution`  | `1024`           |
| `colorBlend`  | `2`              |
| `color`       | `'#000000'`      |
| `ao`          | `false`          |
| `aoIntensity` | `1.4`            |
| `aoAtRest` | `false` |

`alphaTest` is not a discard threshold. In Drei's `SoftShadowMaterial` the shadow alpha
is `max(0, 1 - planeBrightness / alphaTest) * opacity`, so it sits between the shadowed
and lit brightness of the bake plane. Shadow depth is driven by `light.ambient`, not by
`alphaTest`. `ao` enables screen-space crevice occlusion (N8AO). It costs GPU time on every frame while the view moves and settles once it is still, which is why it is opt-in. `aoAtRest` draws it only once the view is still, so orbiting costs nothing extra; the occlusion then drops out during motion and settles back in afterwards.

Nested light defaults (`shadowsOptions.light`):

| Option      | Default       |
| ----------- | ------------- |
| `intensity` | `Math.PI * 2` |
| `amount`    | `8`           |
| `radius`    | `0.8`         |
| `ambient`   | `0.3`         |
| `position`  | `[0, 2.5, 0]` |
| `bias`      | `0.001`       |

Nested contact defaults (`shadowsOptions.contact`), an optional soft ground pass baked
once under the directional bake:

| Option    | Default |
| --------- | ------- |
| `enabled` | `false` |
| `opacity` | `0.6`   |
| `blur`    | `3`     |
| `scale`   | `1.5`   |
| `reach`   | `0.35`  |

```tsx
<VectrealViewer
	shadowsOptions={{
		enabled: true,
		temporal: true,
		frames: 48,
		opacity: 0.9,
		scale: 2.5,
		resolution: 1024,
		light: {
			amount: 8,
			radius: 0.8,
			ambient: 0.3,
			position: [1, 2.5, 1]
		},
		contact: {
			enabled: true,
			opacity: 0.6,
			blur: 3
		}
	}}
/>
```

---

## Screenshot callbacks

`VectrealViewer` supports two screenshot-related callbacks:

- `onScreenshot(dataUrl)` receives a data URL each time a screenshot is captured.
- `onScreenshotCaptureReady(capture)` gives you a capture function that can be stored and called from external UI.

The callback types are exported from `@vctrl/viewer` as `SceneScreenshotCapture` and `SceneScreenshotOptions`.

`SceneScreenshotOptions`:

| Option           | Type                           | Default         | Description                                                            |
| ---------------- | ------------------------------ | --------------- | ------------------------------------------------------------------------ |
| `width`          | `number`                       | `1280`          | Output width in pixels                                                 |
| `height`         | `number`                       | `720`           | Output height in pixels                                                |
| `mimeType`       | `'image/jpeg' \| 'image/webp'` | `'image/webp'`  | Output format                                                          |
| `quality`        | `number`                       | `0.86`          | Image quality hint for lossy output                                    |
| `mode`           | `'auto-fit' \| 'viewport'`     | `'auto-fit'`    | Capture strategy                                                       |
| `targetCameraId` | `string`                       | none            | Transition to this camera, capture, then return to the original camera |

The image is the frame the viewer shows on a viewport shaped like the output. A camera is
framed for `width / height` the way it is on any viewport (backed off on a narrower one), so a
`viewport` capture or a `targetCameraId` capture at 1280x720 matches the viewer at 16:9,
whatever shape the canvas it was taken from has.

---

## Scene components and defaults

`@vctrl/viewer` also exports the scene components `VectrealViewer` composes, each with the
default options object it merges over. Import them to build a custom canvas, or to start
from a viewer default and override a field:

| Export                | Default options          |
| --------------------- | ------------------------ |
| `SceneBounds`         | `defaultBoundsOptions`   |
| `SceneCamera`         | `defaultCameraOptions`   |
| `SceneControls`       | `defaultControlsOptions` |
| `SceneEnvironment`    | `defaultEnvOptions`      |
| `SceneShadows`        | `defaultShadowsOptions`  |
| `SceneHotspots`       | none                     |
| `SceneModel`          | none                     |
| `ScenePostProcessing` | none                     |

```tsx
import { defaultControlsOptions, VectrealViewer } from '@vctrl/viewer'

;<VectrealViewer
	controlsOptions={{ ...defaultControlsOptions, autoRotate: true }}
/>
```

The info popover slot is built from `InfoPopover`, `InfoPopoverTrigger`,
`InfoPopoverContent`, `InfoPopoverText` and `InfoPopoverCloseButton`, all
exported from the same entry point. The content is yours: these primitives
carry no branding of their own.

Whatever you pass to `popover` is unmounted, not merely hidden, until the
viewer reaches `ready` - after the loader's cross-fade, or immediately when you
pass `loader={null}` and there is no cross-fade to wait for. Slot content
therefore cannot hold state it needs to survive the load, and a scene that
never finishes framing never mounts the slot at all.

The slot renders as a bare sibling of the canvas and supplies no positioning of
its own. Note that the viewer's own container is not positioned either, so
`InfoPopover`'s `absolute bottom-0` resolves against whatever positioned
ancestor you give it: put the viewer in a `relative` wrapper if you use the
slot, or position your own content some other way.

The built-in controls (camera switcher, playback, the way back from a hotspot's
camera, the info button and card, hotspot cards and labels) are drawn in
Vectreal's own panel style, and their palette is declared on the viewer's root
under its `light` or `dark` class. Content you render inside the viewer, such as
a custom `loader` or your popover content, inherits that palette, so tokens it
shares a name with (`--background`, `--foreground`, `--muted-foreground`,
`--border` and the rest of a shadcn-style set) resolve to the viewer's values
there rather than your page's. Style that content with your own names, or set
`theme` to match your page. The hotspot marker keeps its own
`--vctrl-hotspot-*` tokens, which you can override on the container.

---

## Integration with `@vctrl/hooks`

The viewer is designed to be used alongside [`@vctrl/hooks`](https://vectreal.com/docs/packages/hooks), but it does not read from any hooks context. `VectrealViewer` renders whatever you give it through `model` or `children` and nothing otherwise, so the model always has to be passed explicitly.

`ModelProvider` and `useModelContext` are still the convenient way to share one loader across a component tree. Read the model out of the context and hand it to the viewer:

```tsx
import { ModelProvider, useModelContext } from '@vctrl/hooks/use-load-model'
import { VectrealViewer } from '@vctrl/viewer'
import '@vctrl/viewer/css'

function Scene() {
	const { file } = useModelContext(false)

	if (!file?.model) return null

	return <VectrealViewer model={file.model} />
}

export default function App() {
	return (
		<ModelProvider>
			<Scene />
		</ModelProvider>
	)
}
```

---

## Development

```bash
pnpm nx build vctrl/viewer
pnpm nx lint vctrl/viewer
pnpm nx typecheck vctrl/viewer
pnpm nx test vctrl/viewer
```

`pnpm nx test vctrl/viewer` runs the unit specs beside the source in `src/`. The
published package is covered separately by the Playwright suite in
`packages/viewer-e2e`, which installs it into a clean Vite app and renders it both
built and under `vite dev`.

The viewer's stories live in the workspace-wide Storybook, alongside the shared
design system:

```bash
pnpm nx storybook storybook
```

---

## Related docs

- [Optimizing & Configuring](https://vectreal.com/docs/guides/optimize)
- [Publishing & Embedding](https://vectreal.com/docs/guides/publish-embed)
- [@vctrl/hooks](https://vectreal.com/docs/packages/hooks)

---

## Source

The full source and README live in [packages/viewer](https://github.com/Vectreal/vectreal-platform/tree/main/packages/viewer).

## License

AGPL-3.0-only. See [LICENSE.md](https://github.com/Vectreal/vectreal-platform/blob/main/packages/viewer/LICENSE.md).
