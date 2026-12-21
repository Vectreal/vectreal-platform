import { Button } from '@shared/components/ui/button'
import { Slider } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { cn } from '@shared/utils'
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { preload } from 'react-dom'

import {
	MATERIAL_FIELD_LABELS,
	canEditMaterial,
	editedFields,
	editedTextures,
	matchingPreset,
	presetPatch,
	patchOf,
	sourceValue,
	MATERIAL_PRESETS,
	materialEditsBySource,
	patchOfEdit,
	withMaterialsEdit,
	type MaterialField,
	type MaterialPatch
} from '../../../../../lib/domain/scene/material-edit'
import { materialEditsMatch } from '../../../../../lib/domain/scene/material-edits'
import { materialPresetThumbnail } from '../../../../../lib/domain/scene/material-preset-thumbnails'
import {
	materialWarningCount,
	materialWarnings
} from '../../../../../lib/domain/scene/material-warnings'
import { publishBakes } from '../../../../../lib/domain/scene/studio-finish'
import {
	materialClipboardAtom,
	materialHighlightAtom,
	materialPickAtom,
	materialPreviewAtom,
	stageMaterialVariantsAtom,
	uvCheckAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	isModelUpdatingAtom,
	keptOriginalAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import {
	lightingAtom,
	materialsAtom
} from '../../../../../lib/stores/scene-settings-store'
import { InlineNotice } from '../../../../layout-components'
import {
	useSourceMaterialVariants,
	useSourceMaterials
} from '../../../use-source-materials'
import { useThumbCache, type ThumbCache } from '../../../use-texture-thumbs'
import { DrillDown, DrillDownView } from '../../drill-down'
import { List, ListItem, useListSelection } from '../../list-item'
import {
	PanelCaption,
	SettingGroup,
	SidebarSection
} from '../../sidebar-section'
import { ThumbnailGrid } from '../../thumbnail-grid'
import { fromHex, toHex } from './material-color'
import {
	MaterialTexturesList,
	TextureChip,
	materialImages
} from './material-textures'
import { useMaterialVariantSetting } from './use-material-variant-setting'
import { UvCheckSettings } from './uv-check-settings'
import { VariantChoice } from './variant-choice'

import type { MaterialOverride } from '@vctrl/core'
import type {
	MaterialDescription,
	MaterialTextureInfo,
	TextureSlot
} from '@vctrl/core/material-overrides'

/** The source's materials, and whether a pass checks their digests. */
interface MaterialSources {
	sources: readonly MaterialDescription[]
	byFingerprint: boolean
}

const MATERIAL_VIEW = 'material'
const TEXTURES_VIEW = 'material-textures'

const materialName = (material: MaterialDescription) =>
	material.name || `Unnamed material ${material.index + 1}`

/** The factors a slider edits. */
type SliderField = Extract<
	MaterialField,
	| 'metallic'
	| 'roughness'
	| 'opacity'
	| 'clearcoat'
	| 'clearcoatRoughness'
	| 'emissiveStrength'
>

/** The range each slider takes. */
const SLIDER_RANGES: Record<SliderField, { max: number; step: number }> = {
	metallic: { max: 1, step: 0.01 },
	roughness: { max: 1, step: 0.01 },
	clearcoat: { max: 1, step: 0.01 },
	clearcoatRoughness: { max: 1, step: 0.01 },
	opacity: { max: 1, step: 0.01 },
	emissiveStrength: { max: 10, step: 0.1 }
}

/** The slot whose image a slider's value multiplies, if any. */
const SLIDER_SLOTS: Record<SliderField, TextureSlot | undefined> = {
	metallic: 'metallicRoughness',
	roughness: 'metallicRoughness',
	clearcoat: 'clearcoat',
	clearcoatRoughness: 'clearcoatRoughness',
	opacity: undefined,
	emissiveStrength: undefined
}

/** The presets as the grid shows them, each by its sphere. */
const PRESET_OPTIONS = MATERIAL_PRESETS.map(({ id, label }) => ({
	value: id,
	label,
	src: materialPresetThumbnail(id)
}))

const ALPHA_MODES = [
	{ value: 'OPAQUE', label: 'Solid' },
	{ value: 'MASK', label: 'Cutout' },
	{ value: 'BLEND', label: 'Blend' }
] as const

/**
 * A row's state in a few words: whether another variant swaps it, its edits,
 * and the values worth a look.
 */
const rowSummary = (perVariant: boolean, edits: number, warnings: number) =>
	[
		perVariant ? 'Per variant' : null,
		edits === 0 ? null : edits === 1 ? '1 edit' : `${edits} edits`,
		warnings === 0 ? null : `${warnings} to check`
	]
		.filter(Boolean)
		.join(' · ') || undefined

/**
 * Whether a section the material may not use is open: from the start when it
 * uses it, or once the author adds it. It stays open while the material does,
 * so a value dragged to 0 never takes its section away under the pointer.
 */
function useOptionalSection(used: boolean) {
	const [open, setOpen] = useState(used)
	const [added, setAdded] = useState(false)
	const ref = useRef<HTMLDivElement>(null)
	if (used && !open) setOpen(true)
	// The Add button is gone once the section opens, so focus goes to the
	// section, as the drill-down hands it to a view: Tab goes on into it.
	useEffect(() => {
		if (added) ref.current?.focus()
	}, [added])
	const add = () => {
		setOpen(true)
		setAdded(true)
	}
	return [open, add, ref] as const
}

/**
 * The values of a set of materials, one or several edited together: each
 * one's source, with the author's edits on top, and the field being dragged
 * on top of those. A change goes on every one of them in one write.
 */
function useMaterialEditor(
	materials: readonly MaterialDescription[],
	{ sources, byFingerprint }: MaterialSources
) {
	const store = useStore()
	const setEdits = useSetAtom(materialsAtom)
	const [drag, setDrag] = useAtom(materialPreviewAtom)
	/** Each material's edit in `edits`, as a pass finds it. */
	const editsIn = (edits: readonly MaterialOverride[]) => {
		const bySource = materialEditsBySource(sources, edits, byFingerprint)
		return materials.map(
			(material) => bySource[sources.indexOf(material)]?.edit
		)
	}
	const edits = editsIn(useAtomValue(materialsAtom))
	const dragging = drag?.materials.some(
		({ index, name }) =>
			index === materials[0]?.index && name === materials[0]?.name
	)
		? drag.patch
		: {}

	// A drag the editor closed on ends with it: nothing is left to release it.
	useEffect(() => () => setDrag(null), [setDrag])

	const valueAt = <F extends MaterialField>(
		field: F,
		at: number
	): NonNullable<MaterialOverride[F]> =>
		dragging[field] ?? edits[at]?.[field] ?? sourceValue(materials[at], field)

	/** The field's value, the first material's where they differ. */
	const valueOf = <F extends MaterialField>(field: F) => valueAt(field, 0)

	/** Whether the materials differ in `field`, until a change sets it. */
	const isMixed = (field: MaterialField) =>
		materials.some(
			(_, at) =>
				JSON.stringify(valueAt(field, at)) !== JSON.stringify(valueAt(field, 0))
		)

	/** Shows a value on the model while it is being chosen. */
	const show = (patch: MaterialPatch) =>
		setDrag({
			materials: materials.map(({ index, name }) => ({ index, name })),
			patch
		})

	/** Ends a drag that did not become an edit: released where it began. */
	const endDrag = () => setDrag(null)

	/**
	 * Makes a value the scene's, on every material at once: one undo step,
	 * one derive. The model shows it from the edits until the derive lands.
	 */
	const commit = (patch: MaterialPatch) => {
		setEdits(
			withMaterialsEdit(
				store.get(materialsAtom),
				sources,
				materials,
				patch,
				byFingerprint
			)
		)
		setDrag(null)
	}

	const reset = (field: MaterialField) => commit(patchOf(field, undefined))

	const resetAll = () => {
		const current = store.get(materialsAtom)
		const own = new Set(editsIn(current))
		setEdits(current.filter((entry) => !own.has(entry)))
		setDrag(null)
	}

	return {
		edits,
		valueAt,
		valueOf,
		isMixed,
		show,
		endDrag,
		commit,
		reset,
		resetAll
	}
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
			aria-label={`Reset ${label.toLowerCase()} to ${source}`}
			title={`To ${source}`}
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
	materials,
	sources,
	textures: texturesOf,
	thumbs,
	editable
}: {
	/** One material, or several edited together. */
	materials: readonly MaterialDescription[]
	sources: MaterialSources
	/** The images each material's slots read, in the order of `materials`. */
	textures: readonly MaterialTextureInfo[]
	thumbs: ThumbCache | null
	/**
	 * Whether an edit can find every one of them: no edit is contested for
	 * it, and a first one would find it. Edits that find nothing apply
	 * nowhere, so the editor would show values the model does not have.
	 */
	editable: boolean
}) {
	const {
		edits,
		valueAt,
		valueOf,
		isMixed,
		show,
		endDrag,
		commit,
		reset,
		resetAll
	} = useMaterialEditor(materials, sources)
	const [clipboard, setClipboard] = useAtom(materialClipboardAtom)
	const material = materials[0]
	const single = materials.length === 1
	const edit = single ? edits[0] : undefined
	const edited = new Set(edits.flatMap(editedFields))
	/** The images shown beside the values: one material's, none for several. */
	const textures: MaterialTextureInfo = (single && texturesOf[0]) || {}
	const anyTexture = (...slots: TextureSlot[]) =>
		texturesOf.some((info) => slots.some((slot) => info[slot]))
	/** Whether any of them uses `field`. */
	const anyUses = (field: MaterialField, uses: (value: unknown) => boolean) =>
		materials.some((_, at) => uses(valueAt(field, at)))
	// A studio finish the lighting asks for is made from the model's textures.
	const asked = publishBakes(useAtomValue(lightingAtom))
	const finishBaked = asked.occlusion || Boolean(asked.lights)
	const [coating, addCoating, coatingRef] = useOptionalSection(
		anyUses('clearcoat', (value) => Number(value) > 0) ||
			anyTexture('clearcoat', 'clearcoatRoughness')
	)
	const [emission, addEmission, emissionRef] = useOptionalSection(
		anyUses(
			'emissive',
			(value) => Array.isArray(value) && value.some((channel) => channel > 0)
		) || anyTexture('emissive')
	)

	if (!editable || !material) {
		return (
			<InlineNotice tone="neutral">
				{single
					? 'This material shares its name with another, or with an edit that no longer finds its material, so an edit here could not tell it apart.'
					: 'One of these materials shares its name with another, or with an edit that no longer finds its material, so they cannot be edited together.'}
			</InlineNotice>
		)
	}

	/** What a Reset returns to: the model's value, or each one's own. */
	const sourceLabel = (value: string) =>
		single ? `${value}, the model's` : "the model's value on each"
	const anySolid = materials.some(
		(_, at) => valueAt('alphaMode', at) === 'OPAQUE'
	)
	/** A switch's caption, saying so when the materials differ in it. */
	const mixedNote = (field: MaterialField, description?: string) =>
		isMixed(field)
			? [description, 'Mixed: a change sets it on every one.']
					.filter(Boolean)
					.join(' ')
			: description
	/** A mixed value reads as such until a change sets it on every one. */
	const shown = (field: MaterialField, value: string) =>
		isMixed(field) ? 'Mixed' : value

	const resetFor = (field: MaterialField, source: string) =>
		edited.has(field) ? (
			<ResetButton
				label={MATERIAL_FIELD_LABELS[field]}
				source={sourceLabel(source)}
				onReset={() => reset(field)}
			/>
		) : undefined

	/** The image that drives a value, shown beside its label. */
	const chipFor = (slot: TextureSlot) => {
		const texture = textures[slot]
		return texture ? (
			<TextureChip slot={slot} texture={texture} cache={thumbs} />
		) : undefined
	}
	const images = materialImages(textures).length

	const colorField = (field: 'baseColor' | 'emissive') => {
		const label = MATERIAL_FIELD_LABELS[field]
		const hex = toHex(valueOf(field))
		return (
			<SettingGroup
				label={label}
				value={
					<span className="inline-flex items-center gap-2">
						{chipFor(field)}
						{shown(field, hex.toUpperCase())}
					</span>
				}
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

	const warnings = single ? materialWarnings(material, edit) : []
	/** The preset every open material's values are, if they share one. */
	const presets = materials.map(
		(source, at) => matchingPreset(source, edits[at])?.id
	)
	const currentPreset = presets.every((id) => id === presets[0])
		? presets[0]
		: undefined
	/**
	 * Whether each open material that has a metal and roughness texture
	 * replaces it. One without the texture has nothing to keep or replace, so
	 * it never makes the choice read as mixed.
	 */
	const replaced = materials.flatMap((source, at) =>
		source.textures.metallicRoughness
			? [valueAt('removeTextures', at).length > 0]
			: []
	)
	const replacesTexture = replaced.some(Boolean)
	/** The warnings that name `field`, shown just above it. */
	const warningsAt = (field: MaterialField) =>
		warnings
			.filter((warning) => warning.field === field)
			.map((warning) => (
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
			))

	const slider = (field: SliderField) => {
		const { max, step } = SLIDER_RANGES[field]
		const label = MATERIAL_FIELD_LABELS[field]
		const source = material[field].toFixed(step < 0.1 ? 2 : 1)
		const slot = SLIDER_SLOTS[field]
		return (
			<>
				{warningsAt(field)}
				<SettingGroup
					label={label}
					value={slot && chipFor(slot)}
					description={
						field === 'opacity' && anySolid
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
							formatValue={isMixed(field) ? () => 'Mixed' : undefined}
							// A typed entry opens on the value, which mixed has none of.
							editable={!isMixed(field)}
							onValueChange={(value) => show(patchOf(field, value))}
							onValueCommit={(value) => commit(patchOf(field, value))}
						/>
					</div>
				</SettingGroup>
			</>
		)
	}

	/** Adds a section the material does not use yet, writing no value. */
	const addSection = (label: string, onAdd: () => void) => (
		<Button
			variant="outline"
			size="sm"
			onClick={onAdd}
			className="shell-focus h-7 self-start px-2"
		>
			{label}
		</Button>
	)

	return (
		<>
			<MaterialsStatus progress />

			<SidebarSection title="Look">
				<SettingGroup
					label="Preset"
					description="Sets metal, roughness, clearcoat, transparency and shadows. What a preset has no value for goes back to the model's."
				>
					<ThumbnailGrid
						label="Presets"
						options={PRESET_OPTIONS}
						value={currentPreset}
						onSelect={(id) => {
							const preset = MATERIAL_PRESETS.find((each) => each.id === id)
							if (preset) {
								commit(
									presetPatch(preset, { keptOriginal: sources.byFingerprint })
								)
							}
						}}
					/>
				</SettingGroup>
				{materials.some((source) => source.textures.metallicRoughness) && (
					<>
						<Toggle
							layout="row"
							label="Keep texture"
							description={[
								replacesTexture
									? "Replaces the model's metal and roughness texture."
									: "Metal and roughness scale the model's texture.",
								replacesTexture && finishBaked
									? 'The studio finish is made again.'
									: null,
								replacesTexture && !replaced.every(Boolean)
									? 'Mixed: a change sets it on every one.'
									: null
							]
								.filter(Boolean)
								.join(' ')}
							checked={!replacesTexture}
							onCheckedChange={(keep) =>
								commit(
									patchOf(
										'removeTextures',
										keep ? undefined : ['metallicRoughness']
									)
								)
							}
						/>
						{!sources.byFingerprint && replacesTexture && (
							<InlineNotice tone="warning">
								This model was saved with its edits and without its original, so
								once you save, a texture replaced here cannot be brought back.
							</InlineNotice>
						)}
					</>
				)}
			</SidebarSection>

			<SidebarSection title="Surface">
				{warningsAt('baseColor')}
				{colorField('baseColor')}
				{slider('metallic')}
				{slider('roughness')}
				{textures.normal && (
					<SettingGroup label="Normal" value={chipFor('normal')}>
						{null}
					</SettingGroup>
				)}
			</SidebarSection>

			{coating ? (
				<div ref={coatingRef} tabIndex={-1} className="outline-none">
					<SidebarSection title="Coating">
						{slider('clearcoat')}
						{slider('clearcoatRoughness')}
					</SidebarSection>
				</div>
			) : (
				addSection('Add coating', addCoating)
			)}

			<SidebarSection title="Transparency">
				<SettingGroup
					label={MATERIAL_FIELD_LABELS.alphaMode}
					value={isMixed('alphaMode') ? 'Mixed' : undefined}
					action={resetFor(
						'alphaMode',
						ALPHA_MODES.find((mode) => mode.value === material.alphaMode)
							?.label ?? material.alphaMode
					)}
				>
					<ToggleGroup
						type="single"
						aria-label={MATERIAL_FIELD_LABELS.alphaMode}
						value={isMixed('alphaMode') ? '' : valueOf('alphaMode')}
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
				{slider('opacity')}
			</SidebarSection>

			{emission ? (
				<div ref={emissionRef} tabIndex={-1} className="outline-none">
					<SidebarSection title="Emission">
						{colorField('emissive')}
						{slider('emissiveStrength')}
					</SidebarSection>
				</div>
			) : (
				addSection('Add emission', addEmission)
			)}

			<SidebarSection title="Shadows and sides">
				<Toggle
					layout="row"
					label={MATERIAL_FIELD_LABELS.doubleSided}
					description={mixedNote(
						'doubleSided',
						'Draws the back of each face too, for thin parts like leaves or cloth.'
					)}
					checked={!isMixed('doubleSided') && valueOf('doubleSided')}
					onCheckedChange={(doubleSided) => commit({ doubleSided })}
				/>
				<Toggle
					layout="row"
					label={MATERIAL_FIELD_LABELS.castShadow}
					description={mixedNote(
						'castShadow',
						'Off for glass and other parts that should let light through.'
					)}
					checked={!isMixed('castShadow') && valueOf('castShadow')}
					onCheckedChange={(castShadow) => commit({ castShadow })}
				/>
				<Toggle
					layout="row"
					label={MATERIAL_FIELD_LABELS.receiveShadow}
					description={mixedNote('receiveShadow')}
					checked={!isMixed('receiveShadow') && valueOf('receiveShadow')}
					onCheckedChange={(receiveShadow) => commit({ receiveShadow })}
				/>
			</SidebarSection>

			{images > 0 && (
				<List>
					<ListItem
						open={{ to: TEXTURES_VIEW }}
						label="Textures"
						summary={images === 1 ? '1 image' : `${images} images`}
					/>
				</List>
			)}

			<div className="flex flex-wrap gap-2">
				{single && (
					<Button
						variant="outline"
						size="sm"
						disabled={!edit}
						onClick={() => setClipboard(patchOfEdit(edit))}
						className="shell-focus h-7 px-2"
					>
						Copy edits
					</Button>
				)}
				{clipboard && (
					<Button
						variant="outline"
						size="sm"
						onClick={() => commit(clipboard)}
						className="shell-focus h-7 px-2"
					>
						Paste edits
					</Button>
				)}
			</div>

			{edited.size > 0 && (
				<Button
					variant="outline"
					onClick={resetAll}
					className="shell-focus w-full"
				>
					{single ? 'Reset material' : 'Reset these materials'}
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
	/** The places, in the source's list, of the materials the editor opens. */
	const [open, setOpen] = useState<number[]>([])
	// Requested as the tool opens, so the grid's spheres are cached by the
	// time a material's editor shows them.
	for (const { src } of PRESET_OPTIONS) preload(src, { as: 'image' })
	const { materials, textures, source, byFingerprint } = useSourceMaterials()
	const variants = useSourceMaterialVariants()
	const onStage = useAtomValue(stageMaterialVariantsAtom).variant
	/**
	 * The places listed: the materials on the model now. A model with
	 * variants carries materials only another variant puts on, and they are
	 * left out until that variant is on the stage.
	 */
	const listed = useMemo(() => {
		const shown = variants?.shown.get(onStage) ?? variants?.shown.get(null)
		return materials.flatMap((material, place) =>
			!shown || shown.has(material.index) ? [place] : []
		)
	}, [materials, variants, onStage])
	/**
	 * The materials, by their index in the file, every variant leaves on: the
	 * rest change with the variant. Null for a model without variants.
	 */
	const sharedByAll = useMemo(() => {
		if (!variants) return null
		const [first = new Set<number>(), ...rest] = [...variants.shown.values()]
		return new Set(
			[...first].filter((index) => rest.every((shown) => shown.has(index)))
		)
	}, [variants])
	// Leaving Materials puts the stage back on the variant the scene opens on.
	const { showOpening } = useMaterialVariantSetting()
	useEffect(() => showOpening, [showOpening])
	const thumbs = useThumbCache(source)
	const store = useStore()
	const setEdits = useSetAtom(materialsAtom)
	const clipboard = useAtomValue(materialClipboardAtom)
	const edits = useAtomValue(materialsAtom)
	const bySource = useMemo(
		() => materialEditsBySource(materials, edits, byFingerprint),
		[materials, edits, byFingerprint]
	)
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
	/** The rows ticked to edit together, by their place in the source's list. */
	const {
		selected: checked,
		toggle,
		clear: clearChecked
	} = useListSelection(listed, isEditable)
	// Another source (another model, or its original once loaded) has other
	// materials: a material opened on the last one is not this one's. Before
	// the pick below, so a pick waiting as the tool opens is not undone.
	useEffect(() => {
		setPath([])
		setOpen([])
		clearChecked()
	}, [materials, clearChecked])
	// Another variant on the stage lists other materials: a tick on the last
	// list's rows is not a choice from this one.
	useEffect(() => {
		clearChecked()
	}, [listed, clearChecked])
	// It took the opened material off the model, so its view edits nothing
	// the stage shows.
	useEffect(() => {
		if (open.some((place) => !listed.includes(place))) {
			setPath([])
			setOpen([])
		}
	}, [listed, open])
	// A material picked on the model opens here.
	const [pick, setPick] = useAtom(materialPickAtom)
	useEffect(() => {
		if (!pick) return
		setOpen([pick.place])
		setPath([MATERIAL_VIEW])
		// Taken: reopening the tool, or another model, must not open it again.
		setPick(null)
	}, [pick, setPick])
	const setHighlight = useSetAtom(materialHighlightAtom)
	// Leaving the tool leaves nothing lit.
	useEffect(() => () => setHighlight(null), [setHighlight])
	const { unmatchedMaterials } = useAtomValue(optimizationRuntimeAtom)
	const { stored, unreadable } = useAtomValue(keptOriginalAtom)
	const isCheckingUvs = useAtomValue(uvCheckAtom) !== null
	const opened = open.flatMap((place) => materials[place] ?? [])
	/** The images each opened material's slots read, as edited. */
	const openedTextures = open
		.filter((place) => materials[place])
		.map((place) =>
			editedTextures(
				textures[materials[place].index] ?? {},
				bySource[place]?.edit
			)
		)
	// A tick on a row that stopped being editable (an undo, say) counts for nothing.
	const ticked = [...checked].filter(isEditable).sort((a, b) => a - b)
	/** The copied edits on every ticked material, in one write. */
	const pasteOnTicked = () => {
		if (!clipboard) return
		setEdits(
			withMaterialsEdit(
				store.get(materialsAtom),
				materials,
				ticked.flatMap((place) => materials[place] ?? []),
				clipboard,
				byFingerprint
			)
		)
	}

	const root = () => {
		// The checker stands in for the materials, so none can be edited.
		if (isCheckingUvs) return <UvCheckSettings />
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
				<VariantChoice />
				<UvCheckSettings />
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
				<PanelCaption>
					{/* Chosen in CSS by pointer: a finger has no hover to point with. */}
					<span className="pointer-coarse:hidden">
						Point at a part of the model to find its material; click to open it.
					</span>
					<span className="hidden pointer-coarse:inline">
						Tap a part of the model to open its material.
					</span>
				</PanelCaption>
				{!byFingerprint && (
					<PanelCaption>
						{unreadable
							? 'The original could not be read, so a reset returns to the saved version.'
							: 'This scene keeps no original, so a reset returns to the saved version.'}
					</PanelCaption>
				)}
				{ticked.length > 0 && (
					<div className="flex flex-wrap items-center gap-2">
						<span
							aria-live="polite"
							className="text-muted-foreground mr-auto text-xs tabular-nums"
						>
							{ticked.length} selected
						</span>
						<Button
							size="sm"
							onClick={() => {
								setOpen(ticked)
								setPath([MATERIAL_VIEW])
								setHighlight(null)
							}}
							className="shell-focus h-7 px-2"
						>
							Edit together
						</Button>
						{clipboard && (
							<Button
								variant="outline"
								size="sm"
								onClick={pasteOnTicked}
								className="shell-focus h-7 px-2"
							>
								Paste edits
							</Button>
						)}
						<Button
							variant="ghost"
							size="sm"
							onClick={clearChecked}
							className="shell-focus h-7 px-2"
						>
							Clear
						</Button>
					</div>
				)}
				<List
					selection={{ selecting: ticked.length > 0, onClear: clearChecked }}
					onPointerLeave={() => setHighlight(null)}
					onBlur={(event) => {
						if (!event.currentTarget.contains(event.relatedTarget)) {
							setHighlight(null)
						}
					}}
				>
					{listed.map((place) => {
						const entry = materials[place]
						const editable = isEditable(place)
						const count = editedFields(bySource[place]?.edit).length
						return (
							<ListItem
								key={entry.index}
								// Points the row's material out on the model.
								onPointerEnter={() => setHighlight(place)}
								onFocus={() => setHighlight(place)}
								open={{
									to: MATERIAL_VIEW,
									focusKey: `material-${entry.index}`,
									onSelect: () => {
										setOpen([place])
										// The item leaves the screen without a pointer or focus
										// leaving it, so its light is put out here.
										setHighlight(null)
									}
								}}
								label={materialName(entry)}
								leading={
									<span
										aria-hidden
										style={{ backgroundColor: toHex(entry.baseColor) }}
										className="ring-foreground/30 block size-4 rounded-full ring-1"
									/>
								}
								selection={{
									selected: editable && checked.has(place),
									disabled: !editable,
									onToggle: (event) => toggle(place, event)
								}}
								summary={rowSummary(
									sharedByAll !== null && !sharedByAll.has(entry.index),
									count,
									editable
										? materialWarningCount(entry, bySource[place]?.edit)
										: 0
								)}
							/>
						)
					})}
				</List>
			</>
		)
	}

	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="Materials">
			<DrillDownView id="root">{root()}</DrillDownView>
			<DrillDownView
				id={MATERIAL_VIEW}
				title={
					opened.length > 1
						? `${opened.length} materials`
						: opened[0]
							? materialName(opened[0])
							: 'Material'
				}
				caption={
					opened.length > 1
						? 'A change sets it on every one of them.'
						: 'Every part of the model with this material changes with it.'
				}
			>
				{opened.length > 0 && (
					<MaterialEditor
						key={open.join(',')}
						materials={opened}
						sources={{ sources: materials, byFingerprint }}
						textures={openedTextures}
						thumbs={thumbs}
						editable={open.every(isEditable)}
					/>
				)}
			</DrillDownView>
			<DrillDownView
				id={TEXTURES_VIEW}
				title="Textures"
				caption="The images this material reads, and what each one drives."
			>
				{opened.length === 1 && (
					<MaterialTexturesList info={openedTextures[0] ?? {}} cache={thumbs} />
				)}
			</DrillDownView>
		</DrillDown>
	)
}

export default MaterialsSettings
