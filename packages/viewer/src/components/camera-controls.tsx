import { useMemo } from 'react'

import { formatMessage } from '../locales/en'
import ChoiceStepper from './choice-stepper'
import { useViewerMessages } from './viewer-messages'

export interface CameraControlsOption {
	cameraId: string
	name?: null | string
}

export interface CameraControlsProps {
	/** The scene cameras to step through, in order. */
	cameras: readonly CameraControlsOption[]
	/** The camera the view is on, as the viewer last reported it. */
	activeCameraId: null | string
	onSelect: (cameraId: string) => void
	/**
	 * What the view is called while it stands on a camera this list does not
	 * hold - a hotspot's, reached by clicking its marker. Without it the
	 * control would fall back to the first camera and claim that one was active.
	 */
	offListLabel?: null | string
	className?: string
}

/**
 * `‹ Camera name  2/5 ›`, the viewer's switcher between scene cameras: the
 * shared `ChoiceStepper`, in the cameras' words.
 *
 * Presentational, like `AnimationControls`: the viewer draws it from its own
 * camera state, and a host drawing its own layout can render it from the
 * `camera_changed` events and `activate_camera` commands instead.
 *
 * Bottom centre: the info popover holds bottom-left, the playback controls
 * bottom-right, and the way back from a hotspot top centre.
 */
const CameraControls = ({
	cameras,
	activeCameraId,
	onSelect,
	offListLabel,
	className
}: CameraControlsProps) => {
	const messages = useViewerMessages()
	const options = useMemo(
		() =>
			cameras.map((camera) => ({
				id: camera.cameraId,
				name: camera.name?.trim() || messages.unnamedCamera
			})),
		[cameras, messages]
	)
	const labels = useMemo(
		() => ({
			group: messages.cameras,
			previous: messages.previousCamera,
			next: messages.nextCamera,
			choose: (name: string) => formatMessage(messages.chooseCamera, { name })
		}),
		[messages]
	)
	return (
		<ChoiceStepper
			options={options}
			activeId={activeCameraId}
			onSelect={onSelect}
			offListLabel={offListLabel?.trim() || messages.hotspotView}
			labels={labels}
			rootClassName="vctrl-viewer-camera-controls"
			className={className}
		/>
	)
}

export default CameraControls
