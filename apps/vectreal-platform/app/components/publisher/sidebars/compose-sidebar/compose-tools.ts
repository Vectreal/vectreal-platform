import {
	Camera,
	Clapperboard,
	Image,
	Lightbulb,
	Locate,
	Palette,
	SwatchBook
} from 'lucide-react'

import { AnimationToolSettings } from './animation-settings'
import { BackgroundSettings } from './background-settings'
import { CameraControlsSettings } from './camera-controls-settings'
import { HotspotsSettings } from './hotspot-settings'
import { LightingSettings } from './lighting-settings'
import { MaterialsSettings } from './materials-settings'
import { VariantSettings } from './variant-settings'

import type { ComposeTool } from '../../../../types/publisher-config'
import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

/**
 * The data a tool edits when the model may have none of it. A tool that
 * names one shows only while the model has it; the others always show,
 * because what they edit is the scene's own or something the author adds.
 */
type ComposeToolData = 'material-variants' | 'animation-clips'

interface ComposeToolDefinition {
	value: ComposeTool
	needs?: ComposeToolData
	label: string
	shortLabel: string
	description: string
	icon: LucideIcon
	component: ComponentType
}

const COMPOSE_TOOL_DEFINITIONS: ComposeToolDefinition[] = [
	{
		value: 'lighting',
		label: 'Lighting',
		shortLabel: 'Lighting',
		description:
			'Light the model with a studio setup: the environment, up to three environment lights and the shadows they cast, and up to four scene lights.',
		icon: Lightbulb,
		component: LightingSettings
	},
	{
		value: 'background',
		label: 'Background',
		shortLabel: 'Background',
		description:
			'Choose what sits behind the model: nothing, a color, a gradient or the environment itself.',
		icon: Image,
		component: BackgroundSettings
	},
	{
		value: 'materials',
		label: 'Materials',
		shortLabel: 'Materials',
		description:
			"Correct the model's own materials: color, metal, roughness, clearcoat, emission, transparency and shadows.",
		icon: Palette,
		component: MaterialsSettings
	},
	{
		value: 'variants',
		needs: 'material-variants',
		label: 'Variants',
		shortLabel: 'Variants',
		description:
			'Show the finishes the model carries as material variants, choose the one the scene opens on, and give visitors a picker.',
		icon: SwatchBook,
		component: VariantSettings
	},
	{
		value: 'camera-controls',
		label: 'Camera',
		shortLabel: 'Camera',
		description:
			'Save and order the views your scene opens on and switches between.',
		icon: Camera,
		component: CameraControlsSettings
	},
	{
		value: 'hotspots',
		label: 'Hotspots',
		shortLabel: 'Hotspots',
		description:
			'Add point-of-interest markers linked to saved camera positions.',
		icon: Locate,
		component: HotspotsSettings
	},
	{
		value: 'animation',
		needs: 'animation-clips',
		label: 'Animation',
		shortLabel: 'Animation',
		description:
			'Play the animation clips that come with the model, together or one after another.',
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
