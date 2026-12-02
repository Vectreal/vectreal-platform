import { Button } from '@shared/components/ui/button'
import { Slider, type SliderPreset } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import { valueMappings } from '@shared/utils'
import { resolveLighting } from '@vctrl/core'
import { formatHeight, formatTurn } from '@vctrl/core/scene-camera'
import { Trash2 } from 'lucide-react'

import { useDrillDownNavigation } from '../../drill-down'
import {
	hexToKelvin,
	kelvinToHex,
	MAX_KELVIN,
	MIN_KELVIN,
	NEUTRAL_KELVIN
} from './color-temperature'
import { withLight, withLightRemoved, wrapDegrees } from './lighting-edits'

import type { useLightingDraft } from './use-lighting-draft'
import type { SceneLightRole } from '@vctrl/core'

type LightingDraft = ReturnType<typeof useLightingDraft>

export const LIGHT_LABELS: Record<SceneLightRole, string> = {
	key: 'Key light',
	fill: 'Fill light',
	rim: 'Rim light'
}

export const LIGHT_CAPTIONS: Record<SceneLightRole, string> = {
	key: 'The main light. It shapes the model and casts the shadow it stands on.',
	fill: 'Softens the shadows the key leaves on the model.',
	rim: 'Lights the model from behind, to lift its edge off the background.'
}

/** What each mark on the Turn globe does, a few words each, for its glossary. */
export const LIGHT_GLOSSARY: Record<SceneLightRole, string> = {
	key: 'Main light, casts the shadow',
	fill: "Softens the key's shadows",
	rim: 'Lifts the edge from behind'
}

export const BRIGHT_SPOT_LABEL = 'Bright spot'
export const BRIGHT_SPOT_GLOSSARY = 'Where the environment glows'

/** The view id of a light's own settings. */
export const lightViewId = (role: SceneLightRole) => `light-${role}`

export const STRENGTH_PRESETS: SliderPreset[] = [
	{ value: 0.3, label: 'Subtle' },
	{ value: 1, label: 'Even' },
	{ value: 3, label: 'Strong' }
]

const SOFTNESS_PRESETS: SliderPreset[] = [
	{ value: 5, label: 'Crisp' },
	{ value: 25, label: 'Soft' },
	{ value: 70, label: 'Diffuse' }
]

const HEIGHT_PRESETS: SliderPreset[] = [
	{ value: 15, label: 'Low' },
	{ value: 45, label: 'Mid' },
	{ value: 85, label: 'Overhead' }
]

export const COLOR_PRESETS: SliderPreset[] = [
	{ value: 3200, label: 'Warm' },
	{ value: NEUTRAL_KELVIN, label: 'Neutral' },
	{ value: 9000, label: 'Cool' }
]

const formatDegrees = (value: number) => `${Math.round(value)}°`

/** A light's own settings. */
export function LightSettings({
	role,
	lighting,
	commit,
	preview
}: LightingDraft & { role: SceneLightRole }) {
	const { pop } = useDrillDownNavigation()
	const light = resolveLighting({ lighting }).lights.find(
		(entry) => entry.role === role
	)

	if (!light) return null

	return (
		<>
			<Toggle
				label="On"
				checked={light.enabled}
				onCheckedChange={(enabled) =>
					commit((prev) => withLight(prev, role, { enabled }))
				}
			/>
			<Slider
				label="Strength"
				min={0}
				max={5}
				step={0.05}
				mapping={valueMappings.quadratic}
				presets={STRENGTH_PRESETS}
				formatValue={(value) => `${value.toFixed(2)}×`}
				disabled={!light.enabled}
				value={light.intensity}
				onValueChange={(intensity) =>
					preview((prev) => withLight(prev, role, { intensity }))
				}
			/>
			<Slider
				label="Softness"
				min={1}
				max={120}
				step={1}
				mapping={valueMappings.quadratic}
				presets={SOFTNESS_PRESETS}
				formatValue={formatDegrees}
				disabled={!light.enabled}
				value={light.size}
				onValueChange={(size) =>
					preview((prev) => withLight(prev, role, { size }))
				}
			/>
			<Slider
				label="Turn"
				min={-180}
				max={180}
				step={1}
				formatValue={formatTurn}
				disabled={!light.enabled}
				value={wrapDegrees(light.azimuth)}
				onValueChange={(azimuth) =>
					preview((prev) => withLight(prev, role, { azimuth }))
				}
			/>
			<Slider
				label="Height"
				min={0}
				max={90}
				step={1}
				presets={HEIGHT_PRESETS}
				formatValue={formatHeight}
				disabled={!light.enabled}
				value={light.elevation}
				onValueChange={(elevation) =>
					preview((prev) => withLight(prev, role, { elevation }))
				}
			/>
			<Slider
				label="Color"
				min={MIN_KELVIN}
				max={MAX_KELVIN}
				step={100}
				presets={COLOR_PRESETS}
				formatValue={(value) => `${value} K`}
				disabled={!light.enabled}
				value={hexToKelvin(light.color)}
				onValueChange={(kelvin) =>
					preview((prev) =>
						withLight(prev, role, { color: kelvinToHex(kelvin) })
					)
				}
			/>
			<Button
				variant="ghost"
				size="sm"
				className="text-destructive self-start"
				onClick={() => {
					pop()
					commit((prev) => withLightRemoved(prev, role))
				}}
			>
				<Trash2 aria-hidden />
				Remove light
			</Button>
		</>
	)
}
