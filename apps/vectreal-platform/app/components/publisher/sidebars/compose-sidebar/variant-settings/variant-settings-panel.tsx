import { Toggle } from '@shared/components/ui/toggle'
import { useAtomValue } from 'jotai/react'
import { Layers, SwatchBook } from 'lucide-react'
import { useState } from 'react'

import { stageMaterialVariantsAtom } from '../../../../../lib/stores/publisher-config-store'
import { InlineNotice } from '../../../../layout-components'
import { DrillDown, DrillDownView } from '../../drill-down'
import { List, ListItem } from '../../list-item'
import { SettingGroup } from '../../sidebar-section'
import { useMaterialVariantSetting } from './use-material-variant-setting'

const VARIANT_VIEW = 'variant'

/** What the viewer's picker and this list call the model's own materials. */
const OWN_MATERIALS = 'Original'

const variantName = (variant: string | null) => variant ?? OWN_MATERIALS

/**
 * Compose › Variants: the finishes a model carries as material variants
 * (`KHR_materials_variants`). A press shows one on the stage, so the
 * Materials tool edits the materials it puts on; the scene opens on the one
 * marked so, and visitors switch with the viewer's picker where it is on.
 */
const VariantSettingsPanel = () => {
	const setting = useMaterialVariantSetting()
	const onStage = useAtomValue(stageMaterialVariantsAtom).variant
	const [path, setPath] = useState<string[]>([])
	const [opened, setOpened] = useState<string | null>(null)

	const pickerSwitch = (
		<Toggle
			label="Visitor picker"
			description={
				setting.available
					? 'Visitors switch between the variants at the bottom of the viewer.'
					: 'Shown once the model has two variants.'
			}
			checked={setting.pickerShown}
			// Off stays in reach for a picker saved on a model that lost a variant.
			disabled={!setting.available && !setting.pickerShown}
			onCheckedChange={setting.setPickerShown}
		/>
	)

	if (setting.names.length === 0) {
		return (
			<>
				{setting.pickerShown && pickerSwitch}
				<InlineNotice tone="neutral">
					This model has no material variants. A model carries them as glTF
					material variants (KHR_materials_variants), such as one chair in
					several fabrics. Export them with the model from your 3D tool, then
					upload it again.
				</InlineNotice>
			</>
		)
	}

	const choices: (string | null)[] = [null, ...setting.names]
	const summaryOf = (variant: string | null) =>
		variant === setting.opening
			? 'Opens the scene'
			: variant === onStage
				? 'On the stage'
				: undefined
	// The picker needs a variant to open on: the model's own materials cannot
	// open the scene, and the variant it opens on cannot be turned off.
	const isOpeningLocked =
		setting.requiresOpening && (opened === null || opened === setting.opening)

	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="Variants">
			<DrillDownView id="root">
				{pickerSwitch}
				<SettingGroup
					label="Variants"
					description="Press one to show it on the stage, where the Materials tool edits its materials."
				>
					<List>
						{choices.map((variant) => (
							<ListItem
								key={variantName(variant)}
								open={{
									to: VARIANT_VIEW,
									focusKey: `variant:${variantName(variant)}`,
									onSelect: () => {
										setOpened(variant)
										setting.show(variant)
									}
								}}
								leading={variant === null ? <Layers /> : <SwatchBook />}
								label={variantName(variant)}
								summary={summaryOf(variant)}
							/>
						))}
					</List>
				</SettingGroup>
			</DrillDownView>
			<DrillDownView
				id={VARIANT_VIEW}
				title={variantName(opened)}
				caption={
					opened === null
						? "On the stage now: the model's own materials, as the file has them."
						: 'On the stage now, so the Materials tool lists the materials it puts on.'
				}
			>
				<Toggle
					label="Opens the scene"
					description={
						!isOpeningLocked
							? 'Visitors see this first.'
							: opened === null
								? 'With the visitor picker on, the scene opens on one of the variants.'
								: 'With the visitor picker on, the scene opens on a variant. Choose another to change it.'
					}
					checked={opened === setting.opening}
					disabled={isOpeningLocked}
					onCheckedChange={(checked) =>
						setting.setOpening(checked ? opened : null)
					}
				/>
			</DrillDownView>
		</DrillDown>
	)
}

export default VariantSettingsPanel
