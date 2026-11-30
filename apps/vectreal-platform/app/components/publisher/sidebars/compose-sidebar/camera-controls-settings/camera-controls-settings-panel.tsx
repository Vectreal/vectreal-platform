import { useAtom, useSetAtom, useStore } from 'jotai/react'
import { memo, useCallback, useEffect } from 'react'

import {
	cameraToolOpenRequestAtom,
	cameraToolPathAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	exitHotspotCameraAtom,
	lookThroughAtom
} from '../../../../../lib/stores/scene-settings-store'
import {
	DrillDown,
	DrillDownView,
	useDrillDownNavigation
} from '../../drill-down'
import { useAnnouncer } from '../reorder-list'
import { CameraLimitsView } from './camera-limits-view'
import {
	CAMERA_REORDER_HINT_ID,
	CameraDetail,
	CameraList
} from './camera-views'
import { useSceneCameras } from './use-scene-cameras'

/**
 * Opens the camera another tool linked to, once, as the panel mounts. It goes
 * through `push` like a click on that camera's row, so focus lands on the
 * view's heading and Back returns it to the row.
 */
function OpenRequestedCamera() {
	const [request, setRequest] = useAtom(cameraToolOpenRequestAtom)
	const { push } = useDrillDownNavigation()

	useEffect(() => {
		if (!request) return
		setRequest(null)
		push('camera', `camera:${request}`)
	}, [request, setRequest, push])

	return null
}

/**
 * The open view, in the store (`cameraToolPathAtom`) because the editor draws
 * the selected camera only while its view is open. The tool opens on the
 * list each time, so it is cleared as the panel unmounts, except while
 * looking through a camera: the panel steps aside for it (`ToolSidebar`) and
 * comes back on the camera's view.
 *
 * Stepping back out of a hotspot camera's view puts back the camera the
 * author had before. Closing the tool does too, and `ToolSidebar` owns that,
 * because the mode can be entered before this panel ever mounts.
 */
function useCameraToolPath() {
	const [path, setPath] = useAtom(cameraToolPathAtom)
	const exitHotspotCamera = useSetAtom(exitHotspotCameraAtom)
	const store = useStore()
	useEffect(
		() => () => {
			if (!store.get(lookThroughAtom)) setPath([])
		},
		[setPath, store]
	)

	const onPathChange = useCallback(
		(next: string[]) => {
			if (!next.includes('camera')) exitHotspotCamera()
			setPath(next)
		},
		[exitHotspotCamera, setPath]
	)

	return { path, onPathChange }
}

const CameraControlsSettingsPanel = memo(() => {
	const { path, onPathChange } = useCameraToolPath()
	const cameras = useSceneCameras()
	const { announce, regions } = useAnnouncer()

	return (
		<>
			{/*
			  Outside the drill-down, so an announcement made from one view (a
			  move to the top in a camera's view) is not unmounted with it.
			*/}
			{regions}
			<p id={CAMERA_REORDER_HINT_ID} className="sr-only">
				Use the up and down arrow keys to move a camera through the order
				visitors step through, or Home and End to send it to either end. The
				scene opens on the first camera.
			</p>
			<DrillDown path={path} onPathChange={onPathChange} rootTitle="Camera">
				<DrillDownView id="root">
					<OpenRequestedCamera />
					<CameraList cameras={cameras} announce={announce} />
				</DrillDownView>

				<DrillDownView
					id="camera"
					title={cameras.selectedCamera?.name || 'Unnamed camera'}
				>
					{/* The camera it showed is gone, so the view goes with it. */}
					<CameraDetail
						cameras={cameras}
						announce={announce}
						onDeleted={() => onPathChange([])}
					/>
				</DrillDownView>

				<DrillDownView
					id="limits"
					title="Limits"
					caption="How far visitors can move from this camera's view, in Preview and once published. The editor always moves freely."
				>
					<CameraLimitsView cameras={cameras} />
				</DrillDownView>
			</DrillDown>
		</>
	)
})

CameraControlsSettingsPanel.displayName = 'CameraControlsSettingsPanel'

export default CameraControlsSettingsPanel
