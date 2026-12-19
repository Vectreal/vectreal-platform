import { Button } from '@shared/components/ui/button'
import { Slider } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { cn } from '@shared/utils'
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'

import {
	MATERIAL_FIELD_LABELS,
	canEditMaterial,
	editedFields,
	patchOf,
	sourceValue,
	withMaterialEdit,
	materialEditsBySource,
	type MaterialField,
	type MaterialPatch
} from '../../../../../lib/domain/scene/material-edit'
import { materialEditsMatch } from '../../../../../lib/domain/scene/material-edits'
import {
	materialWarningCount,
	materialWarnings
} from '../../../../../lib/domain/scene/material-warnings'
import {
	materialHighlightAtom,
	materialPickAtom,
	materialPreviewAtom
} from '../../../../../lib/stores/publisher-config-store'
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

/** The source's materials, and whether a pass checks their digests. */
interface MaterialSources {
	sources: readonly MaterialDescription[]
	byFingerprint: boolean
}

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

/** A row's state in a few words: its edits, and the values worth a look. */
const rowSummary = (edits: number, warnings: number) =>
	[
		edits === 0 ? null : edits === 1 ? '1 edit' : `${edits} edits`,
		warnings === 0 ? null : `${warnings} to check`
	]
		.filter(Boolean)
		.join(' · ') || undefined

/**
 * One material's values: the source's, with the author's edits on top, and
 * the field being dragged on top of those.
 */
function useMaterialEditor(
	material: MaterialDescription,
	{ sources, byFingerprint }: MaterialSources
) {
	const store = useStore()
	const setEdits = useSetAtom(materialsAtom)
	const [drag, setDrag] = useAtom(materialPreviewAtom)
	const place = sources.indexOf(material)
	/** The material's edit in `edits`, as a pass finds it. */
	const editIn = (edits: readonly MaterialOverride[]) =>
		materialEditsBySource(sources, edits, byFingerprint)[place]?.edit
	const edit = editIn(useAtomValue(materialsAtom))
	const dragging =
		drag?.index === material.index && drag.name === material.name
			? drag.patch
			: {}

	// A drag the editor closed on ends with it: nothing is left to release it.
	useEffect(() => () => setDrag(null), [setDrag])

	const valueOf = <F extends MaterialField>(
		field: F
	): NonNullable<MaterialOverride[F]> =>
		dragging[field] ?? edit?.[field] ?? sourceValue(material, field)

	/** Shows a value on the model while it is being chosen. */
	const show = (patch: MaterialPatch) =>
		setDrag({ index: material.index, name: material.name, patch })

	/** Ends a drag that did not become an edit: released where it began. */
	const endDrag = () => setDrag(null)

	/**
	 * Makes a value the scene's: one undo step, one derive. The model shows it
	 * from the edit until the derive carrying it lands.
	 */
	const commit = (patch: MaterialPatch) => {
		const edits = store.get(materialsAtom)
		setEdits(
			withMaterialEdit(edits, material, patch, {
				existing: editIn(edits),
				byFingerprint
			})
		)
		setDrag(null)
	}

	const reset = (field: MaterialField) => commit(patchOf(field, undefined))

	const resetAll = () => {
		const edits = store.get(materialsAtom)
		const existing = editIn(edits)
		setEdits(edits.filter((entry) => entry !== existing))
		setDrag(null)
	}

	return { edit, valueOf, show, endDrag, commit, reset, resetAll }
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

/**
 * A color field. It shows each color picked on the model, and makes the one
 * the picker closes on an edit: the native `change`, which React's `onChange`
 * (the `input` event) is not.
 */
function MaterialColorInput({
	label,
	value,
	onShow,
	onCommit,
	onEnd
}: {
	label: string
	value: string
	onShow: (hex: string) => void
	onCommit: (hex: string) => void
	onEnd: () => void
}) {
	const ref = useRef<HTMLInputElement>(null)
	const commitRef = useRef(onCommit)
	commitRef.current = onCommit
	useEffect(() => {
		const input = ref.current
		if (!input) return
		const commit = () => commitRef.current(input.value)
		input.addEventListener('change', commit)
		return () => input.removeEventListener('change', commit)
	}, [])

	return (
		<input
			ref={ref}
			type="color"
			aria-label={label}
			value={value}
			onChange={(event) => onShow(event.target.value)}
			onBlur={onEnd}
			className="ds-field focus-visible:outline-ring h-10 w-full cursor-pointer appearance-none rounded-xl p-2 focus-visible:outline-2 focus-visible:outline-offset-2 [&::-moz-color-swatch]:rounded-lg [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-lg [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
		/>
	)
}

/**
 * Where the edits stand: being put on the model, or refused by it. The line
 * keeps its height either way, so the fields below never move under a
 * pointer.
 */
function MaterialsStatus({ progress }: { progress: boolean }) {
	const edits = useAtomValue(materialsAtom)
	const isUpdating = useAtomValue(isModelUpdatingAtom)
	const { failedMaterials } = useAtomValue(optimizationRuntimeAtom)
	const failed =
		failedMaterials !== null && materialEditsMatch(edits, failedMaterials)

	if (failed && !progress) {
		return (
			<InlineNotice tone="warning">
				The model could not be updated with these edits, so it shows them
				without. Undo the last edit to save the scene again.
			</InlineNotice>
		)
	}
	if (!progress) return null
	return (
		<p
			role="status"
			className={cn(
				'min-h-4 text-xs',
				failed ? 'text-warning-muted-foreground' : 'text-muted-foreground'
			)}
		>
			{failed
				? 'Not on the model. Undo the last edit to save again.'
				: isUpdating
					? 'Applying to the model…'
					: ''}
		</p>
	)
}

function MaterialEditor({
	material,
	sources,
	editable
}: {
	material: MaterialDescription
	sources: MaterialSources
	/**
	 * Whether an edit can find this material: no edit is contested for it, and
	 * a first one would find it. Edits that find nothing apply nowhere, so the
	 * editor would show values the model does not have.
	 */
	editable: boolean
}) {
	const { edit, valueOf, show, endDrag, commit, reset, resetAll } =
		useMaterialEditor(material, sources)
	const edited = new Set(editedFields(edit))

	if (!editable) {
		return (
			<InlineNotice tone="neutral">
				This material shares its name with another, or with an edit that no
				longer finds its material, so an edit here could not tell it apart.
			</InlineNotice>
		)
	}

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
				<MaterialColorInput
					label={label}
					value={hex}
					onShow={(next) => show(patchOf(field, fromHex(next)))}
					onCommit={(next) => commit(patchOf(field, fromHex(next)))}
					onEnd={endDrag}
				/>
			</SettingGroup>
		)
	}

	return (
		<>
			<MaterialsStatus progress />

			{materialWarnings(material, edit).map((warning) => (
				<InlineNotice key={warning.kind} tone="warning">
					<p>{warning.reason}</p>
					<div className="mt-2 flex flex-wrap gap-2">
						{warning.fixes.map((fix) => (
							<Button
								key={fix.label}
								variant="outline"
								size="sm"
								onClick={() => commit(fix.patch)}
								className="shell-focus h-7 px-2"
							>
								{fix.label}
							</Button>
						))}
					</div>
				</InlineNotice>
			))}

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
						{/*
						  A drag let go where it began commits nothing, so the
						  release itself ends it; it bubbles here after the commit.
						*/}
						<div onPointerUp={endDrag} onPointerCancel={endDrag}>
							<Slider
								label={label}
								min={0}
								max={max}
								step={step}
								value={valueOf(field)}
								onValueChange={(value) => show(patchOf(field, value))}
								onValueCommit={(value) => commit(patchOf(field, value))}
							/>
						</div>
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
	const { materials, byFingerprint } = useSourceMaterials()
	const edits = useAtomValue(materialsAtom)
	const bySource = useMemo(
		() => materialEditsBySource(materials, edits, byFingerprint),
		[materials, edits, byFingerprint]
	)
	// Another source (another model, or its original once loaded) has other
	// materials: a material opened on the last one is not this one's.
	useEffect(() => {
		setPath([])
		setSelected(null)
	}, [materials])
	// A material picked on the model opens here.
	const [pick, setPick] = useAtom(materialPickAtom)
	useEffect(() => {
		if (!pick) return
		setSelected(pick.place)
		setPath([MATERIAL_VIEW])
		// Taken: reopening the tool, or another model, must not open it again.
		setPick(null)
	}, [pick, setPick])
	const setHighlight = useSetAtom(materialHighlightAtom)
	// Leaving the tool leaves nothing lit.
	useEffect(() => () => setHighlight(null), [setHighlight])
	/**
	 * Whether an edit can find the material at `place`: none is contested for
	 * it, and it has one or a first one would find it.
	 */
	const isEditable = (place: number) => {
		const material = materials[place]
		return (
			material !== undefined &&
			!bySource[place]?.contested &&
			(bySource[place]?.edit !== undefined ||
				canEditMaterial(materials, material, byFingerprint))
		)
	}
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
				<MaterialsStatus progress={false} />
				{!byFingerprint && (
					<PanelCaption>
						{unreadable
							? 'The original could not be read, so a reset returns to the saved version.'
							: 'This scene keeps no original, so a reset returns to the saved version.'}
					</PanelCaption>
				)}
				<div
					className="space-y-1"
					onKeyDown={moveFocus}
					onPointerLeave={() => setHighlight(null)}
					onBlur={(event) => {
						if (!event.currentTarget.contains(event.relatedTarget)) {
							setHighlight(null)
						}
					}}
				>
					{materials.map((entry, place) => {
						const editable = isEditable(place)
						const count = editedFields(bySource[place]?.edit).length
						return (
							<div
								key={entry.index}
								// Points the row's material out on the model.
								onPointerEnter={() => setHighlight(place)}
								onFocus={() => setHighlight(place)}
							>
								<DrillDownTrigger
									to={MATERIAL_VIEW}
									focusKey={`material-${entry.index}`}
									onSelect={() => {
										setSelected(entry.index)
										// The row leaves the screen without a pointer or focus
										// leaving it, so its light is put out here.
										setHighlight(null)
									}}
									label={materialName(entry)}
									icon={
										<span
											aria-hidden
											style={{ backgroundColor: toHex(entry.baseColor) }}
											className="ring-foreground/30 block size-4 rounded-full ring-1"
										/>
									}
									summary={rowSummary(
										count,
										editable
											? materialWarningCount(entry, bySource[place]?.edit)
											: 0
									)}
								/>
							</div>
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
					<MaterialEditor
						key={material.index}
						material={material}
						sources={{ sources: materials, byFingerprint }}
						editable={isEditable(materials.indexOf(material))}
					/>
				)}
			</DrillDownView>
		</DrillDown>
	)
}

export default MaterialsSettings
