import { useBounds } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { resolveNormalizedScale } from '@vctrl/core'
import {
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	type RefObject
} from 'react'
import {
	Box3,
	Mesh,
	Object3D,
	PerspectiveCamera,
	Sphere,
	Texture,
	Vector3,
	Vector4
} from 'three'

import { CAMERA_LIMITS_LAYER } from './camera-limits-layer'
import {
	readCaptureLimits,
	renderCapture,
	resolveCaptureSize
} from './capture-render'
import { resolveClipPlanes, type ClipExtentRegistry } from './clip-planes'
import { meshShadows } from './material-shadows'
import { readModelCameras, type ModelCamera } from './model-cameras'
import { useModelFrame, type ModelFrame, type ModelKey } from './model-frame'
import { worldBounds } from './model-measurement'
import { defaultControlsOptions } from './scene-controls'
import {
	buildCaptureCamera,
	captureOrbitLimits,
	centeredCaptureRegion,
	resolveCapturePose,
	viewCaptureCamera,
	type CapturePose,
	type CaptureRegion
} from './screenshot-pose'

import type {
	SceneCameraSnapshot,
	SceneScreenshotCapture,
	SceneScreenshotOptions
} from '../../types/viewer-types'
import type {
	CameraProps,
	ControlsProps,
	NormalizationOptions,
	SceneBackdrop
} from '@vctrl/core'
import type {
	OpeningPose,
	OrbitDistanceLimits,
	OrbitLimits
} from '@vctrl/core/scene-camera'
import type { AnimationClip } from 'three'

/**
 * Anisotropic filtering keeps textures sharp on surfaces seen at a glancing
 * angle, which a product orbit shows constantly. glTF has no field for it, so
 * loaders leave three's default of 1. Eight taps is where the visible gain
 * flattens out; hardware caps it lower on some devices.
 */
const TEXTURE_ANISOTROPY = 8

interface ModelProps {
	/**
	 * The 3D object (three.js `Object3D`) to render in the scene.
	 */
	object: Object3D
	/**
	 * Which model `object` renders. A new `object` under the same key is a new
	 * rendition of the same model, such as an optimization pass's output, and
	 * keeps the measured size and the camera where they are. Defaults to the
	 * object itself.
	 */
	modelKey?: ModelKey
	/**
	 * Drawn in place of `object`. `object` stays mounted, hidden, so everything
	 * that measures or raycasts it in world space still finds it in place.
	 */
	displayedObject?: Object3D
	/**
	 * The callback function to execute when creating a screenshot of the model after loading.
	 */
	onScreenshot?: (dataUrl: string) => void
	onScreenshotCaptureReady?: (capture: null | SceneScreenshotCapture) => void
	enableShadows?: boolean
	/**
	 * The material variant the model shows. A variant puts other materials on
	 * it, which take their shadow flags and texture sampling from here again.
	 */
	materialVariant?: null | string
	normalizationOptions?: NormalizationOptions
	/**
	 * Called with the raw (pre-normalization) bounding-box diagonal whenever the model object changes.
	 */
	onRawDiagonalComputed?: (diagonal: number) => void
	/** Clips that may move the model's own cameras. */
	animations?: AnimationClip[]
	/** Called once per model with the cameras it carries; see the viewer prop. */
	onModelCameras?: (cameras: ModelCamera[]) => void
	/**
	 * Camera configuration containing the list of available cameras.
	 * Used to resolve target camera positions when capturing with targetCameraId.
	 */
	cameraOptions?: CameraProps
	/**
	 * Everything else the viewer draws (the shadow ground, the light handle),
	 * which the clip planes have to contain along with the model.
	 */
	clipExtents?: ClipExtentRegistry
	/**
	 * Where the scene opened, which `SceneCamera` records once framing
	 * completes. A capture from a camera with no pose of its own renders from
	 * there, as the viewer shows it.
	 */
	openingPose: RefObject<OpeningPose | null>
	/** The host's orbit distance limits, before the viewport fit scales them. */
	distanceLimits?: OrbitDistanceLimits
	/**
	 * The controls a visitor gets, when the live ones are not theirs (see
	 * `captureControlsOptions` on the viewer). A capture clamps to these.
	 */
	captureControls?: ControlsProps
	/**
	 * Filled by `SceneCamera` with a read of the view on screen as a camera
	 * stores it. A viewport capture renders that pose fitted to its output.
	 */
	storedView?: RefObject<(() => SceneCameraSnapshot) | null>
	/**
	 * Resets the camera layer's viewport fit (see `SceneCamera`), called before
	 * a refit here frames the model for this viewport.
	 */
	framingReset?: RefObject<(() => void) | null>
	/**
	 * The backdrop the viewer paints behind its transparent canvas. Painted
	 * under the screenshot too, so a thumbnail shows the scene as it is seen.
	 */
	backdrop?: SceneBackdrop | null
}

type OrbitControlsLike = OrbitLimits & {
	enabled?: boolean
	target: Vector3
	update: () => void
}

const DEFAULT_SCREENSHOT_OPTIONS = {
	width: 1280,
	height: 720,
	mimeType: 'image/webp' as const,
	quality: 0.86,
	mode: 'auto-fit' as const
}

const waitForNextFrame = async () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/** Leaves a little air around the model instead of framing it edge to edge. */
const AUTO_FIT_MARGIN = 1.12
/** Lifts the camera slightly so the model is seen from just above eye level. */
const AUTO_FIT_ELEVATION = 0.06

/**
 * Works out where the camera has to sit to frame an object completely.
 *
 * Keeps whatever direction the camera is already looking from, so an auto-fit
 * capture respects how the user has orbited the scene, and only solves for the
 * distance. Returns null for an object with no measurable bounds, in which case
 * the caller should leave the camera alone.
 */
function solveAutoFitFraming(
	object: Object3D,
	camera: PerspectiveCamera,
	aspect: number
): null | { position: Vector3; target: Vector3 } {
	// setFromObject reads matrixWorld off every descendant. A capture can be
	// requested before the renderer has run a frame for the current state, so
	// refresh the branch first rather than measuring stale transforms.
	object.updateWorldMatrix(true, true)

	const box = new Box3().setFromObject(object)
	if (box.isEmpty()) return null

	const sphere = box.getBoundingSphere(new Sphere())
	if (!(sphere.radius > 0)) return null

	// Fit against the tighter of the two axes so nothing is cropped on a
	// non-square output. getEffectiveFOV folds in camera.zoom, which is what
	// three actually renders with — `fov` alone would over-frame a zoomed camera.
	const verticalFov = (camera.getEffectiveFOV() * Math.PI) / 180
	const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect)
	const limitingFov = Math.min(verticalFov, horizontalFov)
	const distance = (sphere.radius / Math.sin(limitingFov / 2)) * AUTO_FIT_MARGIN

	const target = sphere.center.clone()
	// Fall back to a three-quarter view when the camera sits exactly on the
	// target and there is no direction to preserve.
	const direction = camera.position.clone().sub(target)
	if (direction.lengthSq() === 0) {
		direction.set(1, 0.5, 1)
	}
	direction.normalize()

	return {
		target,
		position: target
			.clone()
			.add(direction.multiplyScalar(distance))
			.add(new Vector3(0, distance * AUTO_FIT_ELEVATION, 0))
	}
}

const buildScreenshotDataUrl = async (
	sourceCanvas: HTMLCanvasElement,
	region: CaptureRegion,
	/**
	 * Whether the region was drawn as a viewport of the output's shape. The
	 * viewer's CSS gradient then spans the image, as it spans a viewer of that
	 * shape; a live frame cropped to the region shows the gradient cropped too.
	 */
	framedForOutput: boolean,
	options: Required<Omit<SceneScreenshotOptions, 'targetCameraId' | 'camera'>>,
	backdrop?: SceneBackdrop | null
): Promise<string> => {
	const outputCanvas = document.createElement('canvas')
	outputCanvas.width = options.width
	outputCanvas.height = options.height

	const context = outputCanvas.getContext('2d')
	if (!context) {
		throw new Error('Failed to initialize screenshot canvas context')
	}

	if (backdrop) {
		if (backdrop.type === 'color') {
			context.fillStyle = backdrop.color
		} else {
			const scale = options.height / region.height
			const gradient = framedForOutput
				? context.createLinearGradient(0, 0, 0, options.height)
				: context.createLinearGradient(
						0,
						-region.y * scale,
						0,
						(sourceCanvas.height - region.y) * scale
					)
			gradient.addColorStop(0, backdrop.top)
			gradient.addColorStop(1, backdrop.bottom)
			context.fillStyle = gradient
		}
		context.fillRect(0, 0, options.width, options.height)
	}

	context.drawImage(
		sourceCanvas,
		region.x,
		region.y,
		region.width,
		region.height,
		0,
		0,
		options.width,
		options.height
	)

	return outputCanvas.toDataURL(options.mimeType, options.quality)
}

/**
 * Renders the loaded model, applies runtime size normalization, and owns the
 * per-frame near/far plane management and screenshot capture. Framing is handled
 * by `SceneBounds` and `SceneCamera`; the viewer does not use Drei's `Stage`.
 */
const SceneModel = memo((props: ModelProps) => {
	const {
		object,
		displayedObject,
		modelKey,
		cameraOptions,
		onScreenshot,
		onScreenshotCaptureReady,
		backdrop,
		enableShadows = false,
		materialVariant,
		normalizationOptions,
		onRawDiagonalComputed,
		animations,
		onModelCameras,
		clipExtents,
		distanceLimits,
		captureControls,
		framingReset,
		openingPose,
		storedView
	} = props
	const bounds = useBounds()
	const { camera, controls, gl, invalidate, scene, size } = useThree(
		(state) => ({
			camera: state.camera,
			controls: state.controls as unknown as OrbitControlsLike | undefined,
			gl: state.gl,
			invalidate: state.invalidate,
			scene: state.scene,
			size: state.size
		})
	)

	const frame = useModelFrame(object, modelKey)
	const drawnObjects = useMemo(
		() => (displayedObject ? [object, displayedObject] : [object]),
		[object, displayedObject]
	)
	const rawDiagonal = frame?.rawDiagonal ?? 0

	const normalizedScale = useMemo(
		() => resolveNormalizedScale(rawDiagonal, normalizationOptions),
		[rawDiagonal, normalizationOptions]
	)

	// Dynamic camera clipping planes. drei's one-shot `.clip()` sets near/far tight
	// to the bounding box at the fit distance, then clips the model the moment the
	// camera zooms closer (and normalization, which rescales the model, left stale
	// planes behind). Instead, recompute near/far every frame from the live camera
	// and the bounds of everything drawn: the model's bounding sphere plus the
	// registered `clipExtents`, since the shadow ground reaches well past the model
	// and the light handle sits outside it. The planes stay tight enough for good
	// depth precision yet always contain what is drawn. Never persisted.
	//
	// The sphere is read from the rendered group's WORLD bounds (the model sits
	// inside a <Center> wrapper that offsets it, so a local-bounds approximation
	// would mis-place the center). It only changes when the model or its scale
	// changes, so it is cached and recomputed lazily.
	const focusGroupRef = useRef<Object3D>(null)
	const clipSphereRef = useRef(new Sphere())
	const clipSphereDirtyRef = useRef(true)

	useEffect(() => {
		clipSphereDirtyRef.current = true
	}, [drawnObjects, normalizedScale])

	const fitClipPlanes = useCallback(
		(perspectiveCamera: PerspectiveCamera) => {
			if (!perspectiveCamera.isPerspectiveCamera) {
				return
			}

			if (clipSphereDirtyRef.current && focusGroupRef.current) {
				worldBounds(object).getBoundingSphere(clipSphereRef.current)
				if (clipSphereRef.current.radius > 0) {
					clipSphereDirtyRef.current = false
				}
			}

			const sphere = clipSphereRef.current
			if (sphere.radius <= 0) {
				return
			}

			const { near, far } = resolveClipPlanes(
				perspectiveCamera,
				sphere,
				clipExtents ?? [],
				size.height
			)

			// The resolver reads the frustum's sides from a projection built with the
			// previous planes, so its result drifts in the last bits from frame to
			// frame. Ignoring that keeps a still view still, so it can converge.
			if (
				Math.abs(perspectiveCamera.near - near) > near * 1e-6 ||
				Math.abs(perspectiveCamera.far - far) > far * 1e-6
			) {
				perspectiveCamera.near = near
				perspectiveCamera.far = far
				perspectiveCamera.updateProjectionMatrix()
			}
		},
		[clipExtents, object, size.height]
	)

	useFrame(() => fitClipPlanes(camera as PerspectiveCamera))

	useEffect(() => {
		if (rawDiagonal > 0) onRawDiagonalComputed?.(rawDiagonal)
	}, [rawDiagonal, onRawDiagonalComputed])

	// Read on the first frame a model is drawn, once its centering is applied,
	// and once per model: a new rendition under the same key carries the same
	// cameras.
	const camerasReportedFor = useRef<ModelFrame['key'] | null>(null)
	useFrame(() => {
		if (!onModelCameras || !frame || camerasReportedFor.current === frame.key) {
			return
		}
		const bounds = worldBounds(object)
		if (bounds.isEmpty()) return
		camerasReportedFor.current = frame.key
		onModelCameras(
			readModelCameras(
				object,
				animations ?? [],
				bounds.getCenter(new Vector3())
			)
		)
	})

	const captureScreenshot = useCallback<SceneScreenshotCapture>(
		async (inputOptions) => {
			const options: Required<
				Omit<SceneScreenshotOptions, 'targetCameraId' | 'camera'>
			> &
				Pick<SceneScreenshotOptions, 'targetCameraId' | 'camera'> = {
				...DEFAULT_SCREENSHOT_OPTIONS,
				...inputOptions
			}

			const activeCamera = camera as PerspectiveCamera
			const outputAspect = options.width / options.height
			const live = {
				position: activeCamera.position,
				target: controls?.target?.clone() ?? new Vector3(),
				// A camera inside the model widens its lens for the output.
				modelBounds: worldBounds(object)
			}
			// A capture is the view a visitor opens on, so it clamps to the
			// visitor's limits, filled from the defaults `SceneControls` gives a
			// visitor and then OrbitControls' own.
			const limits: OrbitLimits | null =
				controls && captureControls
					? {
							minPolarAngle: captureControls.minPolarAngle ?? 0,
							maxPolarAngle:
								captureControls.maxPolarAngle ??
								defaultControlsOptions.maxPolarAngle,
							minAzimuthAngle: captureControls.minAzimuthAngle ?? -Infinity,
							maxAzimuthAngle: captureControls.maxAzimuthAngle ?? Infinity,
							minDistance: controls.minDistance,
							maxDistance: controls.maxDistance
						}
					: (controls ?? null)
			const captureDistanceLimits: OrbitDistanceLimits = captureControls
				? {
						minDistance: captureControls.minDistance,
						maxDistance: captureControls.maxDistance
					}
				: (distanceLimits ?? {})

			// The pose the capture renders at, through a camera of its own (see
			// `buildCaptureCamera`) shaped like the output. A stored camera and
			// the view on screen both resolve by the viewer's camera rule at the
			// output's aspect (`resolveCapturePose`), so the image is what the
			// viewer shows on a viewport of that shape.
			let pose: CapturePose | null = null

			if (options.camera) {
				pose = resolveCapturePose(
					[options.camera],
					options.camera.cameraId,
					live,
					outputAspect,
					null,
					limits,
					captureDistanceLimits
				)
			} else if (options.targetCameraId && cameraOptions?.cameras) {
				const targetCameraConfig = cameraOptions.cameras.find(
					(c) => c.cameraId === options.targetCameraId
				)

				if (targetCameraConfig) {
					// Fallbacks (a missing target or position) read the live
					// values at capture start, a missing fov is the default
					// camera's, and a camera with no pose at all stands where the
					// scene opened.
					pose = resolveCapturePose(
						cameraOptions.cameras,
						targetCameraConfig.cameraId,
						live,
						outputAspect,
						openingPose.current,
						limits,
						captureDistanceLimits
					)
				}
			} else if (options.mode === 'viewport') {
				// The view on screen as a camera stores it, without its fit for the
				// canvas: the pose a "set as opening view" saves with this image.
				const view = storedView?.current?.()
				if (view) {
					const viewCamera = viewCaptureCamera(view)
					pose = resolveCapturePose(
						[viewCamera],
						viewCamera.cameraId,
						live,
						outputAspect,
						null,
						limits,
						captureDistanceLimits
					)
				}
			} else {
				// Framed here rather than via drei's `bounds.fit()`, which animates
				// the camera with damping over several frames. The old code called
				// it and then immediately read `controls.target` and the camera
				// position to derive a framing, so it computed from pre-fit values
				// while the animation was still running, and rendered two frames
				// later with the camera somewhere in between. On most models that
				// left it far enough out to capture the environment and no model.
				//
				// Solving for the distance directly is deterministic, which also
				// makes a thumbnail reproducible instead of timing-dependent.
				const framing = solveAutoFitFraming(object, activeCamera, outputAspect)

				if (framing) {
					// The distance was solved for this fov and the output's shape;
					// hold both.
					pose = {
						position: framing.position,
						fov: activeCamera.fov,
						lookAt: framing.target,
						limits: limits
							? captureOrbitLimits(limits, captureDistanceLimits, 1)
							: undefined
					}
				}
			}

			// Two frames let the scene settle before the render.
			invalidate()
			await waitForNextFrame()
			invalidate()
			await waitForNextFrame()

			const canvas = gl.domElement
			const region = centeredCaptureRegion(
				canvas.width,
				canvas.height,
				outputAspect
			)
			const viewport = gl.getViewport(new Vector4())

			try {
				if (pose) {
					const captureCamera = buildCaptureCamera(
						activeCamera,
						pose,
						outputAspect
					)
					// The live camera's planes were solved for where it is; the pose
					// needs its own, or a model nearer or farther is clipped away.
					fitClipPlanes(captureCamera)
					// Off-screen at the output's own size, antialiased, rather than a
					// crop of the canvas (see `capture-render.ts`). Smaller only
					// where this GPU or device cannot hold that size.
					const size = resolveCaptureSize(options, readCaptureLimits(gl))
					const rendered = renderCapture(gl, scene, captureCamera, size)
					const dataUrl = await buildScreenshotDataUrl(
						rendered,
						{ x: 0, y: 0, ...size },
						true,
						{ ...options, ...size },
						backdrop
					)
					onScreenshot?.(dataUrl)
					return dataUrl
				} else {
					// No pose to resolve (an unknown camera, an empty model): the
					// live frame, cropped, without what the editor draws over it.
					const drawn = activeCamera.layers.isEnabled(CAMERA_LIMITS_LAYER)
					activeCamera.layers.disable(CAMERA_LIMITS_LAYER)
					try {
						gl.render(scene, activeCamera)
					} finally {
						if (drawn) activeCamera.layers.enable(CAMERA_LIMITS_LAYER)
					}
				}

				const dataUrl = await buildScreenshotDataUrl(
					canvas,
					region,
					false,
					options,
					backdrop
				)
				onScreenshot?.(dataUrl)
				return dataUrl
			} finally {
				gl.setViewport(viewport)
				// The render replaced the live frame with the capture's.
				invalidate()
			}
		},
		[
			backdrop,
			camera,
			cameraOptions,
			captureControls,
			controls,
			distanceLimits,
			fitClipPlanes,
			gl,
			invalidate,
			object,
			onScreenshot,
			openingPose,
			scene,
			storedView
		]
	)

	useLayoutEffect(() => {
		for (const drawn of drawnObjects) {
			drawn.traverse((child) => {
				if (child instanceof Mesh) {
					const { cast, receive } = meshShadows(child)
					child.castShadow = enableShadows && cast
					child.receiveShadow = enableShadows && receive
				}
			})
		}
	}, [enableShadows, drawnObjects, materialVariant])

	useLayoutEffect(() => {
		const anisotropy = Math.min(
			TEXTURE_ANISOTROPY,
			gl.capabilities.getMaxAnisotropy()
		)
		for (const drawn of drawnObjects) {
			drawn.traverse((child) => {
				if (!(child instanceof Mesh)) return
				const materials = Array.isArray(child.material)
					? child.material
					: [child.material]
				for (const material of materials) {
					for (const value of Object.values(material)) {
						if (!(value instanceof Texture) || value.anisotropy >= anisotropy)
							continue
						value.anisotropy = anisotropy
						// Sampler state is set on upload; a texture already on the GPU
						// (the same model shown again) has to be re-uploaded to take it.
						value.needsUpdate = true
					}
				}
			})
		}
	}, [gl, drawnObjects, materialVariant])

	// Refit when normalization toggles, or a new model loads while normalization
	// is already on. Keyed on the frame rather than the object: a rendition of the
	// same model (an optimization pass) must leave the camera where the user put
	// it. Skips the initial mount when normalization is off so SceneCamera can
	// handle first framing.
	const objectRef = useRef(object)
	objectRef.current = object
	const mountedRef = useRef(false)
	useEffect(() => {
		const isFirstMount = !mountedRef.current
		mountedRef.current = true
		if (isFirstMount && !normalizationOptions?.enabled) return
		// The fit frames the model for this viewport, whatever camera was in view,
		// and its limits must not clamp it to that camera's fit.
		framingReset?.current?.()
		// Framing only — near/far are handled dynamically by the useFrame above, so
		// rescaling/normalization no longer leaves stale clipping planes behind.
		bounds.refresh(objectRef.current).fit()
	}, [bounds, framingReset, normalizationOptions?.enabled, frame])

	useEffect(() => {
		onScreenshotCaptureReady?.(captureScreenshot)

		return () => {
			onScreenshotCaptureReady?.(null)
		}
	}, [captureScreenshot, onScreenshotCaptureReady])

	return (
		<group
			ref={focusGroupRef}
			name="focus-target"
			scale={normalizedScale}
			dispose={null}
		>
			<group visible={!displayedObject}>
				<primitive object={object} />
			</group>
			{displayedObject && <primitive object={displayedObject} />}
		</group>
	)
})
export default SceneModel
