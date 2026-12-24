import { useLoadModel } from '@vctrl/hooks'
import { VectrealViewer } from '@vctrl/viewer'
import { Component, useEffect, useState, type ReactNode } from 'react'

import { CameraEchoCase } from './CameraEchoCase'
import { OcclusionBakeCase } from './OcclusionBakeCase'
import { OffscreenCase } from './OffscreenCase'
import { SizingCase } from './SizingCase'
import { TapCase } from './TapCase'

/*
  Three hotspots covering the visibility contract, so a real browser proves what
  a jsdom seam test only asserts: a public marker draws, and the two a visitor
  must never see do not. `showInternalHotspots` is deliberately not passed - the
  viewer's own gate is the second of two, and it is the only one a consumer of
  this package gets, since nothing here went through the platform's redaction.
*/
const E2E_HOTSPOTS = [
	{
		id: 'public-hotspot',
		name: 'Public marker',
		worldPosition: [1.5, 0, 0] as [number, number, number],
		visible: true,
		internalOnly: false,
		stylePreset: 'dot' as const,
		occlusionEnabled: false
	},
	{
		id: 'internal-hotspot',
		name: 'Internal marker',
		worldPosition: [-1.5, 0, 0] as [number, number, number],
		visible: true,
		internalOnly: true,
		stylePreset: 'dot' as const,
		occlusionEnabled: false
	},
	{
		id: 'hidden-hotspot',
		name: 'Hidden marker',
		worldPosition: [0, 1.5, 0] as [number, number, number],
		visible: false,
		internalOnly: false,
		stylePreset: 'dot' as const,
		occlusionEnabled: false
	},
	{
		id: 'camera-hotspot',
		name: 'Camera marker',
		body: 'A marker that flies its own camera.',
		worldPosition: [0, -1.5, 0] as [number, number, number],
		linkedCameraId: 'camera-hotspot-view',
		visible: true,
		internalOnly: false,
		stylePreset: 'dot' as const,
		occlusionEnabled: false
	}
]

/*
  A scene camera to stand on and the camera the last marker flies to, so the
  way back out of a hotspot view is exercised from the published package.
*/
const E2E_CAMERAS = {
	cameras: [
		{
			cameraId: 'front',
			name: 'Front',
			initial: true,
			position: [0, 0.5, 6] as [number, number, number]
		},
		{
			cameraId: 'camera-hotspot-view',
			name: 'Camera marker view',
			kind: 'hotspot' as const,
			position: [1, -2, 3] as [number, number, number]
		}
	]
}

// Reusable error boundary: a render-time crash would otherwise be swallowed by
// React. We mirror it onto a window flag the e2e polls, and swap in a marker node.
class CrashBoundary extends Component<
	{ children: ReactNode; testid: string; onCrash: (message: string) => void },
	{ crashed: boolean }
> {
	state = { crashed: false }

	static getDerivedStateFromError() {
		return { crashed: true }
	}

	componentDidCatch(error: Error) {
		this.props.onCrash(error.message)
	}

	render() {
		if (this.state.crashed) {
			return <div data-testid={this.props.testid}>crashed</div>
		}
		return this.props.children
	}
}

// Exercises the @vctrl/hooks -> @vctrl/core externalized dependency graph at
// runtime. @vctrl/core is no longer bundled into hooks, so it must resolve as a
// real installed dependency. useLoadModel instantiates core's ModelLoader
// internally; calling it with no model just initializes idle loader state.
// Reaching the effect proves the published hooks + its core dependency resolved.
function HooksProbe() {
	useLoadModel()
	useEffect(() => {
		window.__HOOKS_E2E__ = { status: 'ok' }
	}, [])
	return null
}

/*
  `src`, from the published package: one model this app serves itself, loaded
  through the viewer's lazy parser chunk, and one address that is not a model,
  which has to end in the error fallback rather than a crash. Separate from the
  main page so its assertions do not count these viewers' markers or flags.
*/
function SrcCase() {
	return (
		<div
			style={{
				display: 'grid',
				gridTemplateColumns: '1fr 1fr 1fr',
				height: '100vh',
				width: '100vw'
			}}
		>
			{/*
			  Each cell positioned, as a real host's box would be: the viewer's
			  loader layer is anchored to it, and one still loading would
			  otherwise cover its neighbours.
			*/}
			<div data-testid="src-viewer" style={{ position: 'relative' }}>
				<VectrealViewer
					src="/box.glb"
					controlsOptions={{ focusOnDoubleClick: true }}
					onLoad={({ model }) => {
						let meshes = 0
						model.traverse((object) => {
							if ((object as { isMesh?: boolean }).isMesh) meshes += 1
						})
						window.__SRC_E2E__ = { status: 'loaded', meshes }
					}}
					onLoadError={(error) => {
						window.__SRC_E2E__ = { status: 'error', error: String(error) }
					}}
					onInteractionEvent={(event) => {
						if (event.type === 'viewer_ready') window.__SRC_READY__ = true
					}}
				/>
			</div>
			{/*
			  With children, which count as content of their own: the fallback
			  must still show rather than the loader ending on the light alone.
			*/}
			<div data-testid="src-missing" style={{ position: 'relative' }}>
				<VectrealViewer
					src="/not-a-model.glb"
					onLoadError={() => {
						window.__SRC_MISSING__ = [
							...(window.__SRC_MISSING__ ?? []),
							'default'
						]
					}}
				>
					<ambientLight />
				</VectrealViewer>
			</div>
			{/* A host that reports the failure itself. */}
			<div data-testid="src-silent" style={{ position: 'relative' }}>
				<VectrealViewer
					src="/not-a-model.glb"
					errorFallback={null}
					onLoadError={() => {
						window.__SRC_MISSING__ = [
							...(window.__SRC_MISSING__ ?? []),
							'silent'
						]
					}}
				/>
			</div>
		</div>
	)
}

/*
  The first-time hint, on a page of its own: it sits over the canvas, so on
  the main page it would change the very pixels other tests compare.
*/
function HintCase() {
	return (
		<div style={{ height: '100vh', width: '100vw' }}>
			<VectrealViewer
				showInteractionHint
				controlsOptions={{ enablePan: false }}
				onInteractionEvent={(event) => {
					if (event.type === 'viewer_ready') window.__VIEWER_READY__ = true
				}}
			>
				<ambientLight />
				<mesh>
					<boxGeometry args={[1, 1, 1]} />
					<meshStandardMaterial color="#60a5fa" />
				</mesh>
			</VectrealViewer>
		</div>
	)
}

const sizingHost = (name: string | null) =>
	name === 'unsized' || name === 'flow' ? name : 'stage'

export default function App() {
	const search = new URLSearchParams(window.location.search)
	if (search.has('src-case')) return <SrcCase />
	if (search.has('occlusion-bake')) return <OcclusionBakeCase />
	if (search.has('camera-echo')) return <CameraEchoCase />
	if (search.has('hint-case')) return <HintCase />
	if (search.has('sizing-case'))
		return <SizingCase host={sizingHost(search.get('sizing-case'))} />
	if (search.has('offscreen-case'))
		return <OffscreenCase unload={search.get('offscreen-case') !== 'pause'} />
	if (search.has('tap-case'))
		return (
			<TapCase
				interactionStart={
					search.get('tap-case') === 'immediate' ? 'immediate' : 'tap'
				}
				spin={search.has('spin')}
			/>
		)

	// Like a real host: an inline callback that re-renders the page on every
	// viewer event, so each render hands the viewer a new function. A camera a
	// marker flew to must survive that.
	const [lastEvent, setLastEvent] = useState('none')

	return (
		<div
			data-testid="viewer-host"
			data-last-viewer-event={lastEvent}
			style={{ height: '100vh', width: '100vw' }}
		>
			{/*
			  A host element sharing a class name with a utility the viewer ships.
			  The viewer's stylesheet must not reach it: an app using Tailwind
			  would see its own `hidden md:flex` stuck hidden.
			*/}
			<div data-testid="host-utility" className="hidden">
				host
			</div>
			<CrashBoundary
				testid="hooks-crashed"
				onCrash={(message) => {
					window.__HOOKS_E2E__ = { status: 'crashed', error: message }
				}}
			>
				<HooksProbe />
			</CrashBoundary>
			<CrashBoundary
				testid="viewer-crashed"
				onCrash={(message) => {
					window.__VIEWER_E2E__ = { status: 'crashed', error: message }
				}}
			>
				<VectrealViewer
					theme="dark"
					label="A blue box"
					showFullscreenButton
					showViewButtons
					controlsOptions={{ autoRotate: false }}
					hotspots={E2E_HOTSPOTS}
					cameraOptions={E2E_CAMERAS}
					onCameraSnapshotCaptureReady={(capture) => {
						window.__CAMERA__ = capture ?? undefined
					}}
					onInteractionEvent={(event) => {
						// The scene has framed and drawn: what the markers wait for.
						if (event.type === 'viewer_ready') window.__VIEWER_READY__ = true
						window.__VIEWER_EVENTS__ = [
							...(window.__VIEWER_EVENTS__ ?? []),
							event.type
						]
						setLastEvent(event.type)
					}}
					onCommandExecutorReady={() => {
						// Viewer scene graph is live and the imperative API is wired up.
						window.__VIEWER_E2E__ = { status: 'mounted' }
					}}
				>
					<ambientLight intensity={0.8} />
					<directionalLight position={[3, 4, 2]} intensity={1.4} />
					<mesh>
						<boxGeometry args={[1.2, 1.2, 1.2]} />
						<meshStandardMaterial color="#60a5fa" />
					</mesh>
				</VectrealViewer>
			</CrashBoundary>
		</div>
	)
}
