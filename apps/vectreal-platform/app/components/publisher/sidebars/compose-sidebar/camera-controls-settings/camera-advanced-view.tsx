import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { cn } from '@shared/utils'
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

/** One choice of a setting: its toggle's label and the caption under it. */
interface Choice {
	label: string
	caption: string
}

/** Every choice a camera can store, so a new one is a compile error here. */
const NARROW_SCREENS_CHOICES: Record<
	CameraNarrowScreens | typeof AUTOMATIC,
	Choice
> = {
	[AUTOMATIC]: {
		label: 'Automatic',
		caption:
			'A camera inside the model widens the view; one outside it moves back.'
	},
	'move-back': {
		label: 'Move back',
		caption:
			'The camera moves back from the point it looks at until the width it framed fits.'
	},
	widen: {
		label: 'Widen the view',
		caption:
			'The camera stays where it is and widens its view, up to 110°, so the width it framed fits.'
	},
	keep: {
		label: 'Keep exactly',
		caption: 'The camera shows the same view and the screen crops its sides.'
	}
}

const KEEP_OUTSIDE_CHOICES = {
	[AUTOMATIC]: {
		label: 'Automatic',
		caption:
			'On for a camera saved outside the model, off for one saved inside it.'
	},
	on: {
		label: 'On',
		caption:
			"Visitors' zoom and turns stop at the model's outer box. A view that starts inside it moves freely until it leaves."
	},
	off: {
		label: 'Off',
		caption: 'Visitors can move the view into the model.'
	}
} satisfies Record<string, Choice>

/**
 * A setting as a single-choice toggle group, with the current choice's caption
 * under it. Each setting of the Advanced view is one.
 */
function ChoiceGroup<Value extends string>({
	label,
	description,
	choices,
	value,
	disabled,
	onChange
}: {
	label: string
	description: string
	choices: Record<Value, Choice>
	value: Value
	disabled: boolean
	onChange: (value: Value) => void
}) {
	const entries = Object.entries(choices) as [Value, Choice][]
	return (
		<SettingGroup label={label} description={description}>
			<ToggleGroup
				type="single"
				aria-label={label}
				disabled={disabled}
				value={value}
				onValueChange={(next) => {
					if (next) onChange(next as Value)
				}}
				// Three choices fit one row; more take rows of two.
				className={cn(
					'grid',
					entries.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
				)}
			>
				{entries.map(([choice, { label: choiceLabel }]) => (
					<ToggleGroupItem key={choice} value={choice}>
						{choiceLabel}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			<PanelCaption>{choices[value].caption}</PanelCaption>
		</SettingGroup>
	)
}

/**
 * The selected camera's less common settings, one choice group each, so a
 * further one is one more group.
 */
export function CameraAdvancedView({ cameras }: { cameras: SceneCameras }) {
	const canEdit = useAtomValue(canEditCameraSettingsAtom)
	const { selectedCamera, setNarrowScreens, setKeepOutside } = cameras
	if (!selectedCamera) return null
	// A value this editor does not know reads as Automatic, as the viewer
	// reads it.
	const { narrowScreens, keepOutside } = selectedCamera

	return (
		<div className="space-y-6">
			<ChoiceGroup
				label="On narrow screens"
				description="How the camera fits a screen narrower than the one it was framed on, such as a phone."
				choices={NARROW_SCREENS_CHOICES}
				value={isCameraNarrowScreens(narrowScreens) ? narrowScreens : AUTOMATIC}
				disabled={!canEdit}
				onChange={(next) =>
					setNarrowScreens(next === AUTOMATIC ? undefined : next)
				}
			/>
			<ChoiceGroup
				label="Keep outside the model"
				description="Whether visitors' moves stop just outside the box around the model while this camera is in view. You can always place cameras anywhere."
				choices={KEEP_OUTSIDE_CHOICES}
				value={
					keepOutside === true
						? 'on'
						: keepOutside === false
							? 'off'
							: AUTOMATIC
				}
				disabled={!canEdit}
				onChange={(next) =>
					setKeepOutside(next === AUTOMATIC ? undefined : next === 'on')
				}
			/>
		</div>
	)
}
