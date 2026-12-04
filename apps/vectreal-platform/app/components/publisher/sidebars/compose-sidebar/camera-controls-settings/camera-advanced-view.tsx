import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { isCameraNarrowScreens } from '@vctrl/core/scene-camera'
import { useAtomValue } from 'jotai/react'

import { canEditCameraSettingsAtom } from '../../../../../lib/stores/publisher-config-store'
import { PanelCaption, SettingGroup } from '../../sidebar-section'

import type { SceneCameras } from './use-scene-cameras'
import type { CameraNarrowScreens } from '@vctrl/core'

/** The drill-down view, reached from a camera's own view. */
export const CAMERA_ADVANCED_VIEW = 'camera-advanced'

/** The option that stores nothing, so the camera's place decides. */
const AUTOMATIC = 'automatic'

/** Every choice a camera can store, so a new one is a compile error here. */
const NARROW_SCREENS_LABELS: Record<CameraNarrowScreens, string> = {
	'move-back': 'Move back',
	widen: 'Widen the view',
	keep: 'Keep exactly'
}

/** What each choice does, read under the choices. */
const NARROW_SCREENS_CAPTIONS: Record<
	CameraNarrowScreens | typeof AUTOMATIC,
	string
> = {
	[AUTOMATIC]:
		'A camera inside the model widens the view; one outside it moves back.',
	'move-back':
		'The camera moves back from the point it looks at until the width it framed fits.',
	widen:
		'The camera stays where it is and widens its view, up to 110°, so the width it framed fits.',
	keep: 'The camera shows the same view and the screen crops its sides.'
}

const NARROW_SCREENS_OPTIONS = [
	{ value: AUTOMATIC, label: 'Automatic' },
	...Object.entries(NARROW_SCREENS_LABELS).map(([value, label]) => ({
		value,
		label
	}))
]

/**
 * The selected camera's less common settings, one setting group each, so a
 * further one is one more group.
 */
export function CameraAdvancedView({ cameras }: { cameras: SceneCameras }) {
	const canEdit = useAtomValue(canEditCameraSettingsAtom)
	const { selectedCamera, setNarrowScreens } = cameras
	if (!selectedCamera) return null
	// A value this editor does not know reads as Automatic, as the viewer
	// reads it.
	const stored = selectedCamera.narrowScreens
	const choice = isCameraNarrowScreens(stored) ? stored : AUTOMATIC

	return (
		<SettingGroup
			label="On narrow screens"
			description="How the camera fits a screen narrower than the one it was framed on, such as a phone."
		>
			<ToggleGroup
				type="single"
				aria-label="On narrow screens"
				disabled={!canEdit}
				value={choice}
				onValueChange={(value) => {
					if (!value) return
					setNarrowScreens(
						value === AUTOMATIC ? undefined : (value as CameraNarrowScreens)
					)
				}}
				className="grid grid-cols-2"
			>
				{NARROW_SCREENS_OPTIONS.map((option) => (
					<ToggleGroupItem key={option.value} value={option.value}>
						{option.label}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			<PanelCaption>{NARROW_SCREENS_CAPTIONS[choice]}</PanelCaption>
		</SettingGroup>
	)
}
