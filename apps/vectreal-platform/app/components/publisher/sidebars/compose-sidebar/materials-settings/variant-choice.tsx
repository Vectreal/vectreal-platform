import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { Toggle } from '@shared/components/ui/toggle'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { useAtomValue } from 'jotai/react'

import { stageMaterialVariantsAtom } from '../../../../../lib/stores/publisher-config-store'
import { SettingGroup } from '../../sidebar-section'
import { useMaterialVariantSetting } from './use-material-variant-setting'

/** What the viewer's picker and this control call the model's own materials. */
const OWN_MATERIALS = 'Original'

const variantName = (variant: string | null) => variant ?? OWN_MATERIALS

/**
 * Past this many choices, or past this long a name, a track stops being one
 * glance in the sidebar's width and a segment would cut its name short, so
 * the choices go in a select, as the viewer's picker goes to its stepper.
 */
const TRACK_LIMIT = 3
const TRACK_NAME_LIMIT = 12

/**
 * The top of Materials on a model with material variants: which one is on
 * the stage, which Materials then lists and edits, and whether the scene
 * opens on it. The choice follows the stage, so a visitor's picker used on
 * the stage moves it too.
 */
export function VariantChoice() {
	const setting = useMaterialVariantSetting()
	const onStage = useAtomValue(stageMaterialVariantsAtom).variant
	if (setting.names.length === 0) return null

	const choices: (string | null)[] = [null, ...setting.names]
	// Radix takes string values, and a variant may be named anything, so a
	// choice goes by its place.
	const value = String(Math.max(0, choices.indexOf(onStage)))
	const choose = (key: string) => {
		const variant = choices[Number(key)]
		if (key !== '' && variant !== undefined) setting.show(variant)
	}
	const fitsTrack =
		choices.length <= TRACK_LIMIT &&
		choices.every((variant) => variantName(variant).length <= TRACK_NAME_LIMIT)
	// The picker needs a variant to open on: the model's own materials cannot
	// open the scene, and the variant it opens on cannot be turned off.
	const isOpeningLocked =
		setting.requiresOpening && (onStage === null || onStage === setting.opening)

	return (
		<>
			<SettingGroup
				label="On the stage"
				tooltip="The model in another finish. Materials edits the materials of the one on the stage; rows marked Per variant change with it."
			>
				{fitsTrack ? (
					<ToggleGroup
						type="single"
						aria-label="On the stage"
						value={value}
						onValueChange={choose}
					>
						{choices.map((variant, place) => (
							<ToggleGroupItem key={place} value={String(place)}>
								{variantName(variant)}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				) : (
					<Select value={value} onValueChange={choose}>
						<SelectTrigger
							size="sm"
							aria-label="On the stage"
							className="w-full"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{choices.map((variant, place) => (
								<SelectItem key={place} value={String(place)}>
									{variantName(variant)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			</SettingGroup>
			<Toggle
				label="Opens the scene"
				description={
					!isOpeningLocked
						? 'Visitors see this variant first.'
						: onStage === null
							? 'With the visitor picker on, the scene opens on one of the variants.'
							: 'With the visitor picker on, the scene opens on a variant. Choose another to change it.'
				}
				checked={onStage === setting.opening}
				disabled={isOpeningLocked}
				onCheckedChange={(checked) =>
					setting.setOpening(checked ? onStage : null)
				}
			/>
		</>
	)
}
