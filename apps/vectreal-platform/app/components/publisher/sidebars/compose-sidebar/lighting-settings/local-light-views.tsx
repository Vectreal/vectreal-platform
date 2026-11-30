import { Button } from '@shared/components/ui/button'
import { ChoiceList } from '@shared/components/ui/choice-list'
import { Input } from '@shared/components/ui/input'
import { Slider, type SliderPreset } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import { valueMappings } from '@shared/utils'
import {
	LOCAL_LIGHT_BEAM_RANGE,
	MAX_LOCAL_LIGHTS,
	resolveLighting,
	type ResolvedLocalLight,
	type SceneLocalLightType
} from '@vctrl/core'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom } from 'jotai/react'
import { Lamp, Plus, Target, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import {
	modelRadiusOf,
	withLocalLightPlaced
} from '../../../../../lib/domain/scene/scene-local-light-placement'
import {
	localLightMoveAtom,
	localLightPickAtom,
	localLightPlacementAtom
} from '../../../../../lib/stores/publisher-config-store'
import { InlineNotice } from '../../../../layout-components'
import {
	DrillDownTrigger,
	isEditableTarget,
	useDrillDownNavigation
} from '../../drill-down'
import { useSidebarCoversCanvas } from '../../dynamic-sidebar'
import { PanelCaption, SettingGroup } from '../../sidebar-section'
import { AXES, AxisField } from '../hotspot-settings/axis-field'
import {
	hexToKelvin,
	kelvinToHex,
	MAX_KELVIN,
	MIN_KELVIN
} from './color-temperature'
import { COLOR_PRESETS, STRENGTH_PRESETS } from './light-views'
import { withLocalLight, withLocalLightRemoved } from './lighting-edits'

import type { useLightingDraft } from './use-lighting-draft'

type LightingDraft = ReturnType<typeof useLightingDraft>

/** The view that edits the selected local light, and its Advanced view. */
export const LOCAL_LIGHT_VIEW = 'local-light'
export const LOCAL_LIGHT_ADVANCED_VIEW = 'local-light-advanced'

export const LOCAL_LIGHTS_CAPTION = "These lights don't cast shadows."

const TYPE_OPTIONS = [
	{
		value: 'glow',
		label: 'Glow',
		detail: 'Lights everything around it, like a bulb.'
	},
	{
		value: 'spot',
		label: 'Spot',
		detail: 'Lights in one direction, in a cone.'
	}
] as const

const TYPE_LABELS: Record<SceneLocalLightType, string> = {
	glow: 'Glow',
	spot: 'Spot'
}

/** What a light is called in a list or a title. */
export const localLightLabel = (
	light: Pick<ResolvedLocalLight, 'name' | 'type'>
) => light.name?.trim() || TYPE_LABELS[light.type]

const BEAM_PRESETS: SliderPreset[] = [
	{ value: 20, label: 'Narrow' },
	{ value: 45, label: 'Medium' },
	{ value: 90, label: 'Wide' }
]

const SOFTNESS_PRESETS: SliderPreset[] = [
	{ value: 0, label: 'Sharp' },
	{ value: 0.5, label: 'Soft' },
	{ value: 1, label: 'Softest' }
]

/** A coordinate typed into a field, or nothing while it is not one yet. */
const typedNumber = (raw: string) => {
	const value = Number(raw)
	return raw.trim() === '' || !Number.isFinite(value) ? null : value
}

/**
 * The local light placement, owned by the Lighting panel, which stays mounted
 * for as long as the canvas can be armed (the editor arms it only while the
 * Lighting tool is open). Its views come and go, so none of them owns it.
 *
 * - A click the canvas caught is applied here, through the draft, so a
 *   slider edit still waiting to settle is kept.
 * - Escape disarms, except in a field, where it reverts the edit. It is
 *   caught before the drill-down, which would go back a view instead.
 * - Leaving the panel disarms.
 *
 * Moving between views disarms too; the panel does that where it handles
 * navigation, through the returned `disarm`.
 */
export function useLocalLightPlacementState({
	commit,
	onPlaced
}: Pick<LightingDraft, 'commit'> & {
	/** Called with a new light's id once its click has placed it. */
	onPlaced: (id: string) => void
}) {
	const [placement, setPlacement] = useAtom(localLightPlacementAtom)
	const [pick, setPick] = useAtom(localLightPickAtom)
	const [move, setMove] = useAtom(localLightMoveAtom)

	// A drag of a light's handles in the scene, through the draft as a click
	// is, and to the scene at once: the handle follows the light the scene
	// draws, and a local light is no input to the ground bake, which a
	// slider's drag waits to spare.
	useEffect(() => {
		if (!move) return
		setMove(null)
		commit((prev) => withLocalLight(prev, move.id, move.move))
	}, [move, setMove, commit])

	useEffect(() => {
		if (!pick) return
		setPick(null)
		commit((prev) =>
			withLocalLightPlaced(prev, pick.request, pick.hit, pick.radius)
		)
		if (pick.request.kind === 'add') onPlaced(pick.request.id)
	}, [pick, setPick, commit, onPlaced])

	useEffect(() => {
		if (!placement) return
		const cancel = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return
			if (event.target && isEditableTarget(event.target)) return
			event.stopPropagation()
			setPlacement(null)
		}
		window.addEventListener('keydown', cancel, true)
		return () => window.removeEventListener('keydown', cancel, true)
	}, [placement, setPlacement])

	useEffect(
		() => () => {
			setPlacement(null)
			setPick(null)
			setMove(null)
		},
		[setPlacement, setPick, setMove]
	)

	return useCallback(() => setPlacement(null), [setPlacement])
}

/**
 * The Lights in the scene list: one row per local light, and Add light, which
 * asks for the type and then for a click on the model.
 */
export function LocalLightList({
	lighting,
	onSelect
}: Pick<LightingDraft, 'lighting'> & { onSelect: (id: string) => void }) {
	const lights = resolveLighting({ lighting }).localLights
	const [placement, setPlacement] = useAtom(localLightPlacementAtom)
	const [choosing, setChoosing] = useState(false)
	const coversCanvas = useSidebarCoversCanvas()
	const atCap = lights.length >= MAX_LOCAL_LIGHTS
	const adding = placement?.kind === 'add' ? placement : null

	return (
		<SettingGroup
			label="Lights in the scene"
			description={LOCAL_LIGHTS_CAPTION}
		>
			{lights.length > 0 && (
				<div className="space-y-2">
					{lights.map((light) => (
						<DrillDownTrigger
							key={light.id}
							to={LOCAL_LIGHT_VIEW}
							focusKey={light.id}
							onSelect={() => onSelect(light.id)}
							icon={light.type === 'spot' ? <Target /> : <Lamp />}
							label={localLightLabel(light)}
							summary={light.enabled ? `${light.intensity.toFixed(1)}×` : 'Off'}
						/>
					))}
				</div>
			)}

			{coversCanvas ? (
				<PanelCaption>Adding a light needs a wider screen.</PanelCaption>
			) : adding ? (
				<>
					<InlineNotice tone="warning" role="status">
						Click on the model where the light should go.
					</InlineNotice>
					<Button
						variant="ghost"
						size="sm"
						className="self-start"
						onClick={() => setPlacement(null)}
					>
						Cancel
					</Button>
				</>
			) : choosing ? (
				<>
					<ChoiceList
						aria-label="Light type"
						options={TYPE_OPTIONS.map((option) => ({
							value: option.value,
							label: option.label,
							meta: option.detail
						}))}
						value={undefined}
						onValueChange={(type) => {
							setChoosing(false)
							setPlacement({ kind: 'add', type, id: crypto.randomUUID() })
						}}
					/>
					<Button
						variant="ghost"
						size="sm"
						className="self-start"
						onClick={() => setChoosing(false)}
					>
						Cancel
					</Button>
				</>
			) : (
				<Button
					variant="ghost"
					size="sm"
					className="self-start"
					disabled={atCap}
					onClick={() => setChoosing(true)}
				>
					<Plus aria-hidden />
					Add light
				</Button>
			)}
			{atCap && !coversCanvas && (
				<PanelCaption>
					A scene can have {MAX_LOCAL_LIGHTS} lights of its own.
				</PanelCaption>
			)}
		</SettingGroup>
	)
}

/** A local light's own settings. */
export function LocalLightSettings({
	id,
	lighting,
	commit,
	preview
}: LightingDraft & { id: string | null }) {
	const { pop } = useDrillDownNavigation()
	const [placement, setPlacement] = useAtom(localLightPlacementAtom)
	const coversCanvas = useSidebarCoversCanvas()
	const light = resolveLighting({ lighting }).localLights.find(
		(entry) => entry.id === id
	)
	if (!light) return null

	const moving = placement?.kind === 'move' && placement.id === light.id
	const aiming = placement?.kind === 'aim' && placement.id === light.id
	const arm = (kind: 'move' | 'aim', on: boolean) =>
		setPlacement(on ? { kind, id: light.id } : null)
	const setPoint = (
		field: 'position' | 'target',
		index: number,
		raw: string
	) => {
		const value = typedNumber(raw)
		if (value === null) return
		const point = [...light[field]] as [number, number, number]
		point[index] = value
		preview((prev) => withLocalLight(prev, light.id, { [field]: point }))
	}

	return (
		<>
			<Input
				aria-label="Name"
				placeholder={TYPE_LABELS[light.type]}
				value={light.name ?? ''}
				onChange={(event) =>
					preview((prev) =>
						withLocalLight(prev, light.id, { name: event.target.value })
					)
				}
			/>
			<Toggle
				label="On"
				checked={light.enabled}
				onCheckedChange={(enabled) =>
					commit((prev) => withLocalLight(prev, light.id, { enabled }))
				}
			/>
			<Slider
				label="Brightness"
				min={0}
				max={5}
				step={0.05}
				mapping={valueMappings.quadratic}
				presets={STRENGTH_PRESETS}
				formatValue={(value) => `${value.toFixed(2)}×`}
				disabled={!light.enabled}
				value={light.intensity}
				onValueChange={(intensity) =>
					preview((prev) => withLocalLight(prev, light.id, { intensity }))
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
						withLocalLight(prev, light.id, { color: kelvinToHex(kelvin) })
					)
				}
			/>

			<SettingGroup label="Position">
				{!coversCanvas && (
					<Toggle
						label="Move to a point"
						description={
							moving
								? 'Click on the model where the light should go.'
								: 'Then click on the model.'
						}
						checked={moving}
						onCheckedChange={(on) => arm('move', on)}
					/>
				)}
				<div className="grid grid-cols-3 gap-2">
					{AXES.map((axis, index) => (
						<AxisField
							key={axis}
							axis={axis}
							value={light.position[index]}
							onChange={(raw) => setPoint('position', index, raw)}
						/>
					))}
				</div>
			</SettingGroup>

			{light.type === 'spot' && (
				<SettingGroup label="Aims at">
					{!coversCanvas && (
						<Toggle
							label="Pick a point"
							description={
								aiming
									? 'Click on the model where the light should point.'
									: 'Then click on the model.'
							}
							checked={aiming}
							onCheckedChange={(on) => arm('aim', on)}
						/>
					)}
					<div className="grid grid-cols-3 gap-2">
						{AXES.map((axis, index) => (
							<AxisField
								key={axis}
								axis={axis}
								name="aim"
								value={light.target[index]}
								onChange={(raw) => setPoint('target', index, raw)}
							/>
						))}
					</div>
				</SettingGroup>
			)}

			<DrillDownTrigger to={LOCAL_LIGHT_ADVANCED_VIEW} label="Advanced" />

			<Button
				variant="ghost"
				size="sm"
				className="text-destructive self-start"
				onClick={() => {
					pop()
					commit((prev) => withLocalLightRemoved(prev, light.id))
				}}
			>
				<Trash2 aria-hidden />
				Remove light
			</Button>
		</>
	)
}

/** Reach, and a Spot's beam and edge. */
export function LocalLightAdvancedSettings({
	id,
	lighting,
	preview
}: LightingDraft & { id: string | null }) {
	const { file } = useModelContext()
	const light = resolveLighting({ lighting }).localLights.find(
		(entry) => entry.id === id
	)
	if (!light) return null
	// Shown and set as a share of the model's size, which a creative user can
	// picture; stored in scene units. Measured as drawn now, so it follows a
	// normalization change, which rescales the model and every reach with it.
	const radius = file?.model ? modelRadiusOf(file.model) : 0
	const size = radius > 0 ? radius : 1

	return (
		<>
			<Slider
				label="Reach"
				min={0.05}
				max={4}
				step={0.05}
				mapping={valueMappings.quadratic}
				formatValue={(value) => `${value.toFixed(2)}× model`}
				value={light.reach / size}
				onValueChange={(share) =>
					preview((prev) =>
						withLocalLight(prev, light.id, { reach: share * size })
					)
				}
			/>
			{light.type === 'spot' && (
				<>
					<Slider
						label="Beam width"
						min={LOCAL_LIGHT_BEAM_RANGE[0]}
						max={LOCAL_LIGHT_BEAM_RANGE[1]}
						step={1}
						presets={BEAM_PRESETS}
						formatValue={(value) => `${Math.round(value)}°`}
						value={light.beam}
						onValueChange={(beam) =>
							preview((prev) => withLocalLight(prev, light.id, { beam }))
						}
					/>
					<Slider
						label="Edge softness"
						min={0}
						max={1}
						step={0.05}
						presets={SOFTNESS_PRESETS}
						formatValue={(value) => `${Math.round(value * 100)}%`}
						value={light.softness}
						onValueChange={(softness) =>
							preview((prev) => withLocalLight(prev, light.id, { softness }))
						}
					/>
				</>
			)}
		</>
	)
}
