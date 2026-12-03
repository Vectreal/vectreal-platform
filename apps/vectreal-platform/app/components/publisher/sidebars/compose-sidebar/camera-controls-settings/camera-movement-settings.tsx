import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { resolveCameraMotion } from '@vctrl/core/scene-camera'
import { useAtom, useAtomValue } from 'jotai/react'
import { Gauge, Route } from 'lucide-react'
import { useCallback } from 'react'

import {
	INTERACTION_FEELS,
	type InteractionFeel
} from '../../../../../constants/viewer-defaults'
import {
	cameraAtom,
	controlsAtom
} from '../../../../../lib/stores/scene-settings-store'
import { DrillDownTrigger } from '../../drill-down'
import { FieldSlider } from '../../field-slider'
import { SettingGroup } from '../../sidebar-section'
import { TRANSITION_TYPE_OPTIONS } from './camera-state'
import { CAMERA_CONTROLS_FIELDS, defaultControlsOptions } from './constants'
import { useSceneTransition } from './use-scene-transition'

import type { FieldConfig } from '../../../../../types/settings-field'
import type { ControlsProps } from '@vctrl/core'

const FEEL_LABELS: Record<InteractionFeel, string> = {
	floaty: 'Floaty',
	balanced: 'Balanced',
	snappy: 'Snappy'
}

const FINE_TUNE_KEYS = [
	'dampingFactor',
	'rotateSpeed',
	'panSpeed',
	'zoomSpeed',
	'autoRotateSpeed'
]

const fineTuneFields = FINE_TUNE_KEYS.flatMap((key) =>
	CAMERA_CONTROLS_FIELDS.filter((field) => field.key === key)
)

/** The feel whose every value the controls carry, or '' once any is tuned. */
function matchingFeel(controls: ControlsProps): InteractionFeel | '' {
	const feels = Object.entries(INTERACTION_FEELS) as [
		InteractionFeel,
		(typeof INTERACTION_FEELS)[InteractionFeel]
	][]
	const match = feels.find(([, values]) =>
		Object.entries(values).every(
			([key, value]) =>
				Math.abs(
					((controls[key as keyof ControlsProps] as number | undefined) ??
						NaN) - value
				) < 1e-6
		)
	)
	return match?.[0] ?? ''
}

/**
 * How dragging the scene feels, for the whole scene: the three presets and the
 * way into Fine-tune (`FineTuneFields`). Visitors and Preview get it; the
 * editor always moves freely.
 */
export function FeelSetting() {
	const [controls, setControls] = useAtom(controlsAtom)
	const feel = matchingFeel(controls)

	return (
		<>
			<SettingGroup
				label="Feel"
				description={
					feel
						? 'How closely the scene follows a viewer dragging it.'
						: 'Custom. Pick a feel to replace the fine-tuned values.'
				}
			>
				<ToggleGroup
					type="single"
					aria-label="Feel"
					value={feel}
					onValueChange={(next) => {
						if (!next) return
						setControls((prev) => ({
							...prev,
							enableDamping: true,
							...INTERACTION_FEELS[next as InteractionFeel]
						}))
					}}
				>
					{(Object.keys(FEEL_LABELS) as InteractionFeel[]).map((key) => (
						<ToggleGroupItem key={key} value={key}>
							{FEEL_LABELS[key]}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			</SettingGroup>
			<DrillDownTrigger to="fine-tune" icon={<Gauge />} label="Fine-tune" />
		</>
	)
}

/** The values a feel sets, one by one, and how fast the scene turns by itself. */
export function FineTuneFields() {
	const [controls, setControls] = useAtom(controlsAtom)
	const cameras = useAtomValue(cameraAtom).cameras ?? []
	// The speed is the scene's; it matters once any camera turns by itself.
	const anyCameraTurns =
		cameras.length > 0
			? cameras.some(
					(camera) =>
						!camera.constraints?.orbit &&
						resolveCameraMotion(camera, controls).autoRotate
				)
			: controls.autoRotate === true

	const setControl = useCallback(
		(key: string, value: boolean | number) => {
			setControls((prev) => ({ ...prev, [key]: value }))
		},
		[setControls]
	)

	const valueOf = (field: FieldConfig) =>
		(controls[field.key as keyof typeof controls] as number) ??
		(defaultControlsOptions[
			field.key as keyof typeof defaultControlsOptions
		] as number)

	return fineTuneFields.map((field) => (
		<FieldSlider
			key={field.key}
			field={field}
			value={valueOf(field)}
			onChange={setControl}
			disabled={field.key === 'autoRotateSpeed' && !anyCameraTurns}
		/>
	))
}

/** The way into Transitions, naming the one in use. */
export function TransitionsTrigger() {
	const { transition } = useSceneTransition()
	const label = TRANSITION_TYPE_OPTIONS.find(
		(option) => option.value === transition.type
	)?.label

	return (
		<DrillDownTrigger
			to="transitions"
			icon={<Route />}
			label="Transitions"
			summary={label}
		/>
	)
}
