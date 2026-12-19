import { Button } from '@shared/components/ui/button'
import { Slider } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useState, type KeyboardEvent } from 'react'

import {
	MATERIAL_FIELD_LABELS,
	editOf,
	editedFields,
	patchOf,
	sourceValue,
	withMaterialEdit,
	withoutMaterialEdit,
	type MaterialField,
	type MaterialPatch
} from '../../../../../lib/domain/scene/material-edit'
import { materialPreviewAtom } from '../../../../../lib/stores/publisher-config-store'
import {
	isModelUpdatingAtom,
	keptOriginalAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import { materialsAtom } from '../../../../../lib/stores/scene-settings-store'
import { InlineNotice } from '../../../../layout-components'
import { useSourceMaterials } from '../../../use-source-materials'
import { DrillDown, DrillDownTrigger, DrillDownView } from '../../drill-down'
import { PanelCaption, SettingGroup } from '../../sidebar-section'
import { fromHex, toHex } from './material-color'

import type { MaterialOverride } from '@vctrl/core'
import type { MaterialDescription } from '@vctrl/core/material-overrides'

const MATERIAL_VIEW = 'material'

const materialName = (material: MaterialDescription) =>
	material.name || `Unnamed material ${material.index + 1}`

/** The factors a slider edits, with the range each takes. */
const SLIDERS: Array<{
	field: Extract<
		MaterialField,
		| 'metallic'
		| 'roughness'
		| 'opacity'
		| 'clearcoat'
		| 'clearcoatRoughness'
		| 'emissiveStrength'
	>
	max: number
	step: number
}> = [
	{ field: 'metallic', max: 1, step: 0.01 },
	{ field: 'roughness', max: 1, step: 0.01 },
	{ field: 'clearcoat', max: 1, step: 0.01 },
	{ field: 'clearcoatRoughness', max: 1, step: 0.01 },
	{ field: 'opacity', max: 1, step: 0.01 },
	{ field: 'emissiveStrength', max: 10, step: 0.1 }
]

const ALPHA_MODES = [
	{ value: 'OPAQUE', label: 'Solid' },
	{ value: 'MASK', label: 'Cutout' },
	{ value: 'BLEND', label: 'Blend' }
] as const

/** Up and Down move between the rows, as in a list. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
	if (step === undefined) return
	const rows = [
		...event.currentTarget.querySelectorAll<HTMLElement>(
			'[data-drill-down-trigger]'
		)
	]
	const at = rows.findIndex((row) => row === document.activeElement)
	const next = rows[at + step]
	if (next) {
		event.preventDefault()
		next.focus()
	}
}

/**
 * One material's values: the source's, with the author's edits on top, and
 * the field being dragged on top of those.
 */
function useMaterialEditor(material: MaterialDescription) {
	const store = useStore()
	const edits = useAtomValue(materialsAtom)
	const setEdits = useSetAtom(materialsAtom)
	const [preview, setPreview] = useAtom(materialPreviewAtom)
	const edit = editOf(edits, material)
	const dragging =
		preview && !preview.committed && preview.name === material.name
			? preview.patch
			: {}

	const valueOf = <F extends MaterialField>(
		field: F
	): NonNullable<MaterialOverride[F]> =>
		dragging[field] ?? edit?.[field] ?? sourceValue(material, field)

	/** Shows a value on the model while it is being chosen. */
	const show = (patch: MaterialPatch) =>
		setPreview({ name: material.name, patch, committed: false })

	/** Makes a value the scene's: one undo step, one derive. */
	const commit = (patch: MaterialPatch) => {
		setEdits(withMaterialEdit(store.get(materialsAtom), material, patch))
		// Kept on the model until the model carrying the edit arrives.
		setPreview({ name: material.name, patch, committed: true })
	}

	const reset = (field: MaterialField) => commit(patchOf(field, undefined))

	const resetAll = () => {
		setEdits(withoutMaterialEdit(store.get(materialsAtom), material))
		setPreview(null)
	}

	return { edit, valueOf, show, commit, reset, resetAll }
}

/** A field's Reset, on its label row, once the field is edited. */
function ResetButton({
	label,
	source,
	onReset
}: {
	label: string
	source: string
	onReset: () => void
}) {
	return (
		<Button
			variant="ghost"
			size="sm"
			aria-label={`Reset ${label.toLowerCase()} to ${source}, the model's`}
			title={`The model's: ${source}`}
			onClick={onReset}
			className="shell-focus -my-1 h-7 px-2"
		>
			Reset
		</Button>
	)
}

function MaterialEditor({ material }: { material: MaterialDescription }) {
	const { edit, valueOf, show, commit, reset, resetAll } =
		useMaterialEditor(material)
	const isUpdating = useAtomValue(isModelUpdatingAtom)
	const edited = new Set(editedFields(edit))

	const resetFor = (field: MaterialField, source: string) =>
		edited.has(field) ? (
			<ResetButton
				label={MATERIAL_FIELD_LABELS[field]}
				source={source}
				onReset={() => reset(field)}
			/>
		) : undefined

	const colorField = (
		field: 'baseColor' | 'emissive',
		description?: string
	) => {
		const label = MATERIAL_FIELD_LABELS[field]
		const hex = toHex(valueOf(field))
		return (
			<SettingGroup
				label={label}
				value={hex.toUpperCase()}
				description={description}
				action={resetFor(field, toHex(material[field]).toUpperCase())}
			>
				<input
					type="color"
					aria-label={label}
					value={hex}
					onChange={(event) =>
						show(patchOf(field, fromHex(event.target.value)))
					}
					onBlur={(event) =>
						commit(patchOf(field, fromHex(event.target.value)))
					}
					className="ds-field focus-visible:outline-ring h-10 w-full cursor-pointer appearance-none rounded-xl p-2 focus-visible:outline-2 focus-visible:outline-offset-2 [&::-moz-color-swatch]:rounded-lg [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-lg [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
				/>
			</SettingGroup>
		)
	}

	return (
		<>
			{isUpdating && <PanelCaption>Applying to the model…</PanelCaption>}

			{colorField(
				'baseColor',
				material.textures.baseColor
					? "Tints the model's color texture."
					: undefined
			)}

			{SLIDERS.map(({ field, max, step }) => {
				const label = MATERIAL_FIELD_LABELS[field]
				const source = material[field].toFixed(step < 0.1 ? 2 : 1)
				return (
					<SettingGroup
						key={field}
						label={label}
						description={
							(field === 'metallic' || field === 'roughness') &&
							material.textures.metallicRoughness
								? "Scales the model's metal and roughness texture."
								: field === 'opacity' && valueOf('alphaMode') === 'OPAQUE'
									? 'Shows once Transparency is Cutout or Blend.'
									: undefined
						}
						action={resetFor(field, source)}
					>
						<Slider
							label={label}
							min={0}
							max={max}
							step={step}
							value={valueOf(field)}
							onValueChange={(value) => show(patchOf(field, value))}
							onValueCommit={(value) => commit(patchOf(field, value))}
						/>
					</SettingGroup>
				)
			})}

			{colorField('emissive')}

			<SettingGroup
				label={MATERIAL_FIELD_LABELS.alphaMode}
				action={resetFor(
					'alphaMode',
					ALPHA_MODES.find((mode) => mode.value === material.alphaMode)
						?.label ?? material.alphaMode
				)}
			>
				<ToggleGroup
					type="single"
					aria-label={MATERIAL_FIELD_LABELS.alphaMode}
					value={valueOf('alphaMode')}
					onValueChange={(value) => {
						const mode = ALPHA_MODES.find((entry) => entry.value === value)
						if (mode) commit({ alphaMode: mode.value })
					}}
				>
					{ALPHA_MODES.map((mode) => (
						<ToggleGroupItem key={mode.value} value={mode.value}>
							{mode.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			</SettingGroup>

			<Toggle
				layout="row"
				label={MATERIAL_FIELD_LABELS.doubleSided}
				description="Draws the back of each face too, for thin parts like leaves or cloth."
				checked={valueOf('doubleSided')}
				onCheckedChange={(doubleSided) => commit({ doubleSided })}
			/>
			<Toggle
				layout="row"
				label={MATERIAL_FIELD_LABELS.castShadow}
				description="Off for glass and other parts that should let light through."
				checked={valueOf('castShadow')}
				onCheckedChange={(castShadow) => commit({ castShadow })}
			/>
			<Toggle
				layout="row"
				label={MATERIAL_FIELD_LABELS.receiveShadow}
				checked={valueOf('receiveShadow')}
				onCheckedChange={(receiveShadow) => commit({ receiveShadow })}
			/>

			{edited.size > 0 && (
				<Button
					variant="outline"
					onClick={resetAll}
					className="shell-focus w-full"
				>
					Reset material
				</Button>
			)}
		</>
	)
}

/**
 * The Materials tool: the model's own materials, each opening its values.
 * Edits go into the scene's settings, and every derive of the model puts
 * them on it again.
 */
const MaterialsSettings = () => {
	const [path, setPath] = useState<string[]>([])
	const [selected, setSelected] = useState<number | null>(null)
	const materials = useSourceMaterials()
	const edits = useAtomValue(materialsAtom)
	const { unmatchedMaterials } = useAtomValue(optimizationRuntimeAtom)
	const { stored, unreadable } = useAtomValue(keptOriginalAtom)
	const material = materials.find((entry) => entry.index === selected)

	const root = () => {
		if (stored && !unreadable) {
			return (
				<InlineNotice tone="neutral">
					Loading the original, so your edits start from the model as it was
					uploaded.
				</InlineNotice>
			)
		}
		if (materials.length === 0) {
			return (
				<InlineNotice tone="neutral">
					This model has no materials of its own to edit.
				</InlineNotice>
			)
		}
		return (
			<>
				{unmatchedMaterials.length > 0 && (
					<InlineNotice tone="warning">
						{unmatchedMaterials.length === 1
							? 'An edit no longer finds its material'
							: `${unmatchedMaterials.length} edits no longer find their materials`}{' '}
						in this model (
						{unmatchedMaterials
							.map((edit) => edit.name || 'unnamed')
							.join(', ')}
						). They are kept and apply again if the material returns.
					</InlineNotice>
				)}
				{unreadable && (
					<PanelCaption>
						The original could not be read, so a reset returns to the saved
						version.
					</PanelCaption>
				)}
				<div className="space-y-1" onKeyDown={moveFocus}>
					{materials.map((entry) => {
						const count = editedFields(editOf(edits, entry)).length
						return (
							<DrillDownTrigger
								key={entry.index}
								to={MATERIAL_VIEW}
								focusKey={`material-${entry.index}`}
								onSelect={() => setSelected(entry.index)}
								label={materialName(entry)}
								icon={
									<span
										aria-hidden
										style={{ backgroundColor: toHex(entry.baseColor) }}
										className="ring-foreground/30 block size-4 rounded-full ring-1"
									/>
								}
								summary={
									count === 0
										? undefined
										: count === 1
											? '1 edit'
											: `${count} edits`
								}
							/>
						)
					})}
				</div>
			</>
		)
	}

	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="Materials">
			<DrillDownView id="root">{root()}</DrillDownView>
			<DrillDownView
				id={MATERIAL_VIEW}
				title={material ? materialName(material) : 'Material'}
				caption="Every part of the model with this material changes with it."
			>
				{material && (
					<MaterialEditor key={material.index} material={material} />
				)}
			</DrillDownView>
		</DrillDown>
	)
}

export default MaterialsSettings
