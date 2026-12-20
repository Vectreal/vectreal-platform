import { Toggle } from '@shared/components/ui/toggle'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'

import {
	isFinishDisplayedAtom,
	materialHighlightAtom,
	uvCheckAtom
} from '../../../../../lib/stores/publisher-config-store'
import { PanelCaption, SettingGroup } from '../../sidebar-section'

import type { UvCheckMode } from '../../../../../lib/domain/scene/uv-checker'

/** What each checker shows, and the sentence that says so. */
const MODES: ReadonlyArray<{
	value: UvCheckMode
	label: string
	caption: string
}> = [
	{
		value: 'layout',
		label: 'Layout',
		caption:
			"A checker on the model's own UVs. Stretched, squashed or uneven squares show how its textures are laid out."
	},
	{
		value: 'density',
		label: 'Density',
		caption:
			'Squares sized by each color image: large squares mean low resolution. Parts without an image show plain.'
	},
	{
		value: 'finish',
		label: 'Finish',
		caption:
			"A checker on the studio finish's UVs, sized by its light maps: large squares hold the least shadow detail."
	}
]

/**
 * Check UVs: shows a checker on the model in place of its materials, so a
 * badly laid out model can be told apart from a rendering problem. The
 * Finish checker is there only while the viewer draws a studio finish.
 */
export function UvCheckSettings() {
	const [mode, setMode] = useAtom(uvCheckAtom)
	const setHighlight = useSetAtom(materialHighlightAtom)
	const finishShown = useAtomValue(isFinishDisplayedAtom)
	const modes = finishShown
		? MODES
		: MODES.filter((entry) => entry.value !== 'finish')
	/*
	  While the finish is off screen (a held compare, a clip posing the model)
	  the Finish choice shows as Layout, which is what the model then shows:
	  no light maps to read. The choice itself is kept for the finish's return.
	*/
	const current =
		mode === null
			? null
			: (modes.find((entry) => entry.value === mode) ?? modes[0])

	return (
		<>
			<Toggle
				layout="row"
				label="Check UVs"
				checked={current !== null}
				onCheckedChange={(on) => {
					setMode(on ? 'layout' : null)
					// The list it pointed from gives way to the checker.
					setHighlight(null)
				}}
			/>
			{current && (
				<>
					<SettingGroup label="Checker">
						<ToggleGroup
							type="single"
							aria-label="Checker"
							value={current.value}
							onValueChange={(value) => {
								const next = modes.find((entry) => entry.value === value)
								if (next) setMode(next.value)
							}}
						>
							{modes.map((entry) => (
								<ToggleGroupItem key={entry.value} value={entry.value}>
									{entry.label}
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					</SettingGroup>
					<PanelCaption>{current.caption}</PanelCaption>
					<PanelCaption>Turn off Check UVs to edit.</PanelCaption>
				</>
			)}
		</>
	)
}
