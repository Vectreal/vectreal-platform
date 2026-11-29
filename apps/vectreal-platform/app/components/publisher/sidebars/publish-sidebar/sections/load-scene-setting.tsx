import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { useAtom } from 'jotai/react'

import { resolveInteractionStart } from '../../../../../lib/domain/scene/scene-presentation'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { SettingGroup } from '../../sidebar-section'

import type { SceneInteractionStart } from '@vctrl/core'

const LOADS: { value: SceneInteractionStart; label: string }[] = [
	{ value: 'immediate', label: 'Right away' },
	{ value: 'tap', label: 'On click' }
]

/**
 * When a published scene loads: as the page does, or only once a visitor
 * clicks its poster (stored as `interactionStart: 'tap'`).
 *
 * In the Publish view, not the Interaction tool where it started as "Start
 * moving": it decides what a page downloads and when, which is a delivery
 * choice, not a way of moving the scene.
 */
export const LoadSceneSetting = () => {
	const [presentation, setPresentation] = useAtom(presentationAtom)
	const load = resolveInteractionStart(presentation)

	return (
		<SettingGroup
			label="Load"
			description={
				load === 'tap'
					? 'Visitors see the thumbnail and View in 3D until they click.'
					: 'Visitors see the scene as the page loads.'
			}
		>
			<ToggleGroup
				type="single"
				aria-label="Load"
				value={load}
				onValueChange={(value) => {
					if (value)
						setPresentation((previous) => ({
							...previous,
							interactionStart: value as SceneInteractionStart
						}))
				}}
			>
				{LOADS.map(({ value, label }) => (
					<ToggleGroupItem key={value} value={value}>
						{label}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
		</SettingGroup>
	)
}
