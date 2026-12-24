import {
	Camera,
	Clapperboard,
	Image,
	Lightbulb,
	Locate,
	Palette
} from 'lucide-react'

import { COMPOSE_TOOL_LABELS } from '../../../../constants/compose-tool-labels'
import { AnimationToolSettings } from './animation-settings'
import { BackgroundSettings } from './background-settings'
import { CameraControlsSettings } from './camera-controls-settings'
import { HotspotsSettings } from './hotspot-settings'
import { LightingSettings } from './lighting-settings'
import { MaterialsSettings } from './materials-settings'

import type { ComposeTool } from '../../../../types/publisher-config'
import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

/**
 * The data a tool edits when the model may have none of it. A tool that
 * names one shows only while the model has it; the others always show,
 * because what they edit is the scene's own or something the author adds.
 */
type ComposeToolData = 'animation-clips'

interface ComposeToolDefinition {
	value: ComposeTool
	needs?: ComposeToolData
	label: string
	shortLabel: string
	/** The panel's description: two lines, `PANEL_DESCRIPTION_MAX_LENGTH`. */
	description: string
	/** What the description leaves out, behind the info button by the title. */
	tooltip?: string
	icon: LucideIcon
	component: ComponentType
}

const COMPOSE_TOOL_DEFINITIONS: ComposeToolDefinition[] = [
	{
		value: 'lighting',
		label: COMPOSE_TOOL_LABELS.lighting,
		shortLabel: COMPOSE_TOOL_LABELS.lighting,
		description:
			'Light the model with an environment, lights and the shadows they cast.',
		tooltip:
			'Up to three environment lights, with the shadows they cast, and up to four scene lights.',
		icon: Lightbulb,
		component: LightingSettings
	},
	{
		value: 'background',
		label: COMPOSE_TOOL_LABELS.background,
		shortLabel: COMPOSE_TOOL_LABELS.background,
		description: 'Choose what sits behind the model.',
		tooltip: 'Nothing, a color, a gradient or the environment itself.',
		icon: Image,
		component: BackgroundSettings
	},
	{
		value: 'materials',
		label: COMPOSE_TOOL_LABELS.materials,
		shortLabel: COMPOSE_TOOL_LABELS.materials,
		description:
			"Correct the colors and finishes of the model's own materials.",
		tooltip:
			'Color, metal, roughness, clearcoat, emission, transparency and shadows, for one material or several together.',
		icon: Palette,
		component: MaterialsSettings
	},
	{
		value: 'camera-controls',
		label: COMPOSE_TOOL_LABELS['camera-controls'],
		shortLabel: COMPOSE_TOOL_LABELS['camera-controls'],
		description:
			'Save and order the views your scene opens on and switches between.',
		icon: Camera,
		component: CameraControlsSettings
	},
	{
		value: 'hotspots',
		label: COMPOSE_TOOL_LABELS.hotspots,
		shortLabel: COMPOSE_TOOL_LABELS.hotspots,
		description:
			'Add point-of-interest markers linked to saved camera positions.',
		icon: Locate,
		component: HotspotsSettings
	},
	{
		value: 'animation',
		needs: 'animation-clips',
		label: COMPOSE_TOOL_LABELS.animation,
		shortLabel: COMPOSE_TOOL_LABELS.animation,
		description: 'Play the animation clips that come with the model.',
		tooltip: 'Clips play together or one after another.',
		icon: Clapperboard,
		component: AnimationToolSettings
	}
]

function getComposeToolDefinition(value: ComposeTool): ComposeToolDefinition {
	return (
		COMPOSE_TOOL_DEFINITIONS.find((tool) => tool.value === value) ??
		COMPOSE_TOOL_DEFINITIONS[0]
	)
}

export { COMPOSE_TOOL_DEFINITIONS, getComposeToolDefinition }
export type { ComposeToolData, ComposeToolDefinition }
