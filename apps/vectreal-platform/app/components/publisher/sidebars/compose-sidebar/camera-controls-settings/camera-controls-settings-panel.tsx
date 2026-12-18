import { Toggle } from '@shared/components/ui/toggle'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { memo, useCallback, useEffect } from 'react'

import {
	cameraToolOpenRequestAtom,
	cameraToolPathAtom,
	modelCamerasAtom
} from '../../../../../lib/stores/publisher-config-store'
import { exitHotspotCameraAtom } from '../../../../../lib/stores/scene-settings-store'
import {
	DrillDown,
	DrillDownView,
	useDrillDownNavigation
} from '../../drill-down'
import { SidebarSection } from '../../sidebar-section'
import { useAnnouncer } from '../reorder-list'
import {
	CAMERA_ADVANCED_VIEW,
	CameraAdvancedView
} from './camera-advanced-view'
import { CameraLimitsView } from './camera-limits-view'
import {
	FeelSetting,
	FineTuneFields,
	TransitionsTrigger
} from './camera-movement-settings'
import {
	CAMERA_REORDER_HINT_ID,
	CameraDetail,
	CameraList
} from './camera-views'
import { TransitionSettings } from './transition-settings'
import { useCameraSwitcherSetting } from './use-camera-switcher-setting'
import { useSceneCameras } from './use-scene-cameras'

import type { ModelCamera } from '@vctrl/viewer'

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
 * the selected camera only while its view is open. It outlives the panel,
 * which steps aside while looking through a camera and comes back on the
 * camera's view; `ToolSidebar` clears it once the Camera tool is not open,
 * so the tool opens on the list each time.
 *
 * Stepping back out of a hotspot camera's view puts back the camera the
 * author had before. Closing the tool does too, and `ToolSidebar` owns that,
 * because the mode can be entered before this panel ever mounts.
 */
function useCameraToolPath() {
	const [path, setPath] = useAtom(cameraToolPathAtom)
	const exitHotspotCamera = useSetAtom(exitHotspotCameraAtom)

	const onPathChange = useCallback(
		(next: string[]) => {
			if (!next.includes('camera')) exitHotspotCamera()
			setPath(next)
		},
		[exitHotspotCamera, setPath]
	)

	return { path, onPathChange }
}

const SKIP_REASONS = {
	animated: 'it moves in an animation',
	orthographic: 'it has no perspective'
} as const satisfies Record<
	Extract<ModelCamera, { skipped: unknown }>['skipped'],
	string
>

/** The model's own cameras that were not added, each with why. */
function SkippedModelCameras() {
	const { cameras, import: phase } = useAtomValue(modelCamerasAtom)
	// Only where the others were added: an upload's first open.
	if (phase !== 'done') return null
	const skipped = cameras.filter((camera) => 'skipped' in camera)
	if (skipped.length === 0) return null
	return (
		<p className="text-muted-foreground text-label-xs px-1">
			Not added from the model:{' '}
			{skipped
				.map(({ name, skipped: reason }) => `${name}, ${SKIP_REASONS[reason]}`)
				.join('; ')}
			.
		</p>
	)
}

const CameraControlsSettingsPanel = memo(() => {
	const { path, onPathChange } = useCameraToolPath()
	const cameras = useSceneCameras()
	const { announce, regions } = useAnnouncer()
	const switcher = useCameraSwitcherSetting()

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
					<SkippedModelCameras />
					<SidebarSection title="Between cameras">
						<TransitionsTrigger />
					</SidebarSection>
					{/*
					  For the whole scene, unlike each camera's limits: how dragging
					  feels does not change from one view to the next.
					*/}
					<SidebarSection title="Moving">
						<FeelSetting />
					</SidebarSection>
					{/*
					  Beside the cameras it steps through; Publish › What visitors
					  see shows the same switch.
					*/}
					<SidebarSection title="Visitors">
						<Toggle
							label="Camera switcher"
							description={
								switcher.available
									? 'Lets visitors step between the cameras in the published scene.'
									: 'Shown once the scene has two cameras to switch between.'
							}
							checked={switcher.shown}
							disabled={!switcher.available}
							onCheckedChange={switcher.setShown}
						/>
					</SidebarSection>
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
					id="transitions"
					title="Transitions"
					caption="How the view moves when a visitor switches cameras."
				>
					<TransitionSettings />
				</DrillDownView>

				<DrillDownView
					id="fine-tune"
					title="Fine-tune"
					caption="Responsiveness is how closely the camera tracks the pointer. Settings for interactions that are off are disabled."
				>
					<FineTuneFields />
				</DrillDownView>

				<DrillDownView
					id="limits"
					title="Limits"
					caption="How far visitors can move from this camera's view, in Preview and once published. The editor always moves freely."
				>
					<CameraLimitsView cameras={cameras} />
				</DrillDownView>

				<DrillDownView id={CAMERA_ADVANCED_VIEW} title="Advanced">
					<CameraAdvancedView cameras={cameras} />
				</DrillDownView>
			</DrillDown>
		</>
	)
})

CameraControlsSettingsPanel.displayName = 'CameraControlsSettingsPanel'

export default CameraControlsSettingsPanel
