import { VectrealViewer } from '@vctrl/viewer'
import { useState } from 'react'

/*
  Two hosts that size the viewer differently. `?sizing-case=unsized` puts it
  in a plain div with no height, where it takes its own default size.
  `?sizing-case=stage` is an app shell: a header, then a stage that grows to
  fill the rest of the screen. The stage is a flex item without
  `min-height: 0`, so its height can never drop below its content's, the way
  the Publisher's stage was. A button outside the viewer turns its camera
  switcher off and on, as the Publisher's settings do.
*/
export function SizingCase({ host }: { host: 'stage' | 'unsized' }) {
	const [showCameraControls, setShowCameraControls] = useState(true)

	const viewer = (
		<VectrealViewer
			label="A sized box"
			showFullscreenButton
			showCameraControls={showCameraControls}
			cameraOptions={{
				cameras: [
					{
						cameraId: 'front',
						name: 'Front',
						initial: true,
						position: [0, 0.5, 6]
					},
					{ cameraId: 'side', name: 'Side', position: [6, 0.5, 0] }
				]
			}}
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
	)

	if (host === 'unsized') return <div data-testid="viewer-box">{viewer}</div>

	return (
		<div
			style={{
				display: 'flex',
				flexDirection: 'column',
				height: '100vh',
				width: '100vw',
				overflow: 'hidden'
			}}
		>
			<header style={{ height: 56, flexShrink: 0 }}>
				<button
					type="button"
					onClick={() => setShowCameraControls((shown) => !shown)}
				>
					Toggle camera switcher
				</button>
			</header>
			<div data-testid="viewer-box" style={{ flexGrow: 1, overflow: 'clip' }}>
				<div style={{ height: '100%' }}>{viewer}</div>
			</div>
		</div>
	)
}
