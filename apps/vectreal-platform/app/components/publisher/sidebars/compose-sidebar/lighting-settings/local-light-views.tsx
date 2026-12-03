import { Button } from '@shared/components/ui/button'
import { Input } from '@shared/components/ui/input'
import { Slider, type SliderPreset } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { valueMappings } from '@shared/utils'
import {
	LOCAL_LIGHT_BEAM_RANGE,
	resolveLighting,
	type ResolvedLocalLight,
	type SceneLocalLightType
} from '@vctrl/core'
import {
	formatDistance,
	formatHeight,
	formatTurn
} from '@vctrl/core/scene-camera'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom } from 'jotai/react'
import { Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo } from 'react'

import {
	AROUND_DISTANCE,
	INSIDE_DISTANCE,
	isInside,
	LAMP_LABEL,
	LOCAL_LIGHT_DISTANCE,
	modelBoundsOf,
	modelRadiusOf,
	placeOf,
	positionAt,
	withLocalLightPlaced,
	type LocalLightPlace,
	type ModelBounds
} from '../../../../../lib/domain/scene/scene-local-light-placement'
import {
	localLightMoveAtom,
	localLightPickAtom,
	localLightPlacementAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	DrillDownTrigger,
	isEditableTarget,
	useDrillDownNavigation
} from '../../drill-down'
import { useSidebarCoversCanvas } from '../../dynamic-sidebar'
import { SettingGroup } from '../../sidebar-section'
import { AXES, AxisField } from '../hotspot-settings/axis-field'
import {
	hexToKelvin,
	kelvinToHex,
	MAX_KELVIN,
	MIN_KELVIN
} from './color-temperature'
import { COLOR_PRESETS, STRENGTH_PRESETS } from './light-views'
import {
	withLocalLight,
	withLocalLightRemoved,
	withLocalLightShining
} from './lighting-edits'

import type { useLightingDraft } from './use-lighting-draft'

type LightingDraft = ReturnType<typeof useLightingDraft>

/** The view that edits the selected local light, and its Advanced view. */
export const LOCAL_LIGHT_VIEW = 'local-light'
export const LOCAL_LIGHT_ADVANCED_VIEW = 'local-light-advanced'

/** How a scene light shines: the stored `type`, in the panel's words. */
const SHINES_OPTIONS: { value: SceneLocalLightType; label: string }[] = [
	{ value: 'glow', label: 'All around' },
	{ value: 'spot', label: 'One way' }
]

/** What a light is called in a list or a title. */
export const localLightLabel = (light: Pick<ResolvedLocalLight, 'name'>) =>
	light.name?.trim() || LAMP_LABEL

const BEAM_PRESETS: SliderPreset[] = [
	{ value: 20, label: 'Narrow' },
	{ value: 45, label: 'Medium' },
	{ value: 90, label: 'Wide' }
]

const HAZE_PRESETS: SliderPreset[] = [
	{ value: 0.15, label: 'Faint' },
	{ value: 0.4, label: 'Soft' },
	{ value: 0.8, label: 'Dense' }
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
 * - A click the canvas caught (Move to a point, Pick a point) is applied
 *   here, through the draft, so a slider edit still waiting to settle is
 *   kept.
 * - Escape disarms, except in a field, where it reverts the edit. It is
 *   caught before the drill-down, which would go back a view instead.
 * - Leaving the panel disarms.
 *
 * Moving between views disarms too; the panel does that where it handles
 * navigation, through the returned `disarm`.
 */
export function useLocalLightPlacementState({
	lighting,
	commit
}: Pick<LightingDraft, 'lighting' | 'commit'>) {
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
	}, [pick, setPick, commit])

	// An aim is picked only for a light shining one way: one turned to shine
	// all around, by Shines or by an undo, has no aim left to pick.
	const aimed =
		placement?.kind === 'aim'
			? lighting.localLights?.find((light) => light.id === placement.id)
			: undefined
	useEffect(() => {
		if (aimed && aimed.type !== 'spot') setPlacement(null)
	}, [aimed, setPlacement])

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

/** Short of straight up or down, where a light's turn could not be read back. */
const MAX_HEIGHT = 89

/**
 * The model's bounds, or none before a model has loaded: measured once per
 * model, as the light's drawing in the scene measures them, so the panel and
 * the knob agree.
 */
export function useModelBounds(): ModelBounds | null {
	const { file } = useModelContext()
	const model = file?.model
	return useMemo(() => (model ? modelBoundsOf(model) : null), [model])
}

/**
 * A light's place around the model, as its knob in the scene moves it: Where
 * (around the model, on the light balloon, or inside it), then Turn, Height
 * and Distance from the model's center.
 */
function LocalLightPlaceSettings({
	position,
	bounds,
	disabled,
	onPlaceChange
}: {
	position: [number, number, number]
	bounds: ModelBounds
	disabled: boolean
	onPlaceChange: (position: [number, number, number]) => void
}) {
	const place = placeOf(position, bounds)
	// Short of straight up or down, where a turn could not move it: a light
	// moved to the top of a model stands there exactly. Only a turn tips it
	// off; a Distance or Where change leaves it on top.
	const height = Math.min(MAX_HEIGHT, Math.max(-MAX_HEIGHT, place.elevation))
	const moveTo = (change: Partial<LocalLightPlace>) =>
		onPlaceChange(
			positionAt(
				{
					...place,
					...('azimuth' in change ? { elevation: height } : {}),
					...change
				},
				bounds
			)
		)

	return (
		<>
			<SettingGroup label="Where">
				<ToggleGroup
					type="single"
					aria-label="Where"
					disabled={disabled}
					value={isInside(place) ? 'inside' : 'around'}
					onValueChange={(where) => {
						if (where)
							moveTo({
								distance: where === 'inside' ? INSIDE_DISTANCE : AROUND_DISTANCE
							})
					}}
				>
					<ToggleGroupItem value="around">Around the model</ToggleGroupItem>
					<ToggleGroupItem value="inside">Inside the model</ToggleGroupItem>
				</ToggleGroup>
			</SettingGroup>
			<Slider
				label="Turn"
				min={-180}
				max={180}
				step={1}
				formatValue={formatTurn}
				disabled={disabled}
				value={place.azimuth}
				onValueChange={(azimuth) => moveTo({ azimuth })}
			/>
			<Slider
				label="Height"
				min={-MAX_HEIGHT}
				max={MAX_HEIGHT}
				step={1}
				formatValue={formatHeight}
				disabled={disabled}
				value={height}
				onValueChange={(elevation) => moveTo({ elevation })}
			/>
			<Slider
				label="Distance"
				min={LOCAL_LIGHT_DISTANCE.min}
				max={LOCAL_LIGHT_DISTANCE.max}
				step={0.01}
				mapping={valueMappings.log}
				formatValue={formatDistance}
				disabled={disabled}
				value={Math.min(
					LOCAL_LIGHT_DISTANCE.max,
					Math.max(LOCAL_LIGHT_DISTANCE.min, place.distance)
				)}
				onValueChange={(distance) => moveTo({ distance })}
			/>
		</>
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
	const bounds = useModelBounds()
	const light = resolveLighting({ lighting }).localLights.find(
		(entry) => entry.id === id
	)
	if (!light) return null

	const aiming = placement?.kind === 'aim' && placement.id === light.id

	return (
		<>
			<Input
				aria-label="Name"
				placeholder={LAMP_LABEL}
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
			<SettingGroup label="Shines">
				<ToggleGroup
					type="single"
					aria-label="Shines"
					disabled={!light.enabled}
					value={light.type}
					onValueChange={(type: SceneLocalLightType | '') => {
						if (!type) return
						commit((prev) =>
							withLocalLightShining(prev, light.id, type, bounds?.center)
						)
					}}
				>
					{SHINES_OPTIONS.map((option) => (
						<ToggleGroupItem key={option.value} value={option.value}>
							{option.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			</SettingGroup>
			{bounds && (
				<LocalLightPlaceSettings
					position={light.position}
					bounds={bounds}
					disabled={!light.enabled}
					onPlaceChange={(position) =>
						preview((prev) => withLocalLight(prev, light.id, { position }))
					}
				/>
			)}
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
			<Toggle
				label="Visible beam"
				description={
					light.type === 'spot'
						? 'Shows its light in the air, as a soft cone.'
						: 'Shows its light in the air, as a soft halo.'
				}
				checked={light.beamVisible}
				disabled={!light.enabled}
				onCheckedChange={(beamVisible) =>
					commit((prev) => withLocalLight(prev, light.id, { beamVisible }))
				}
			/>
			{light.beamVisible && (
				<Slider
					label="Haze"
					min={0}
					max={1}
					step={0.05}
					presets={HAZE_PRESETS}
					formatValue={(value) => `${Math.round(value * 100)}%`}
					disabled={!light.enabled}
					value={light.haze}
					onValueChange={(haze) =>
						preview((prev) => withLocalLight(prev, light.id, { haze }))
					}
				/>
			)}

			{light.type === 'spot' && (
				<SettingGroup label="Aims at">
					{bounds && (
						<Button
							variant="ghost"
							size="sm"
							className="self-start"
							onClick={() =>
								commit((prev) =>
									withLocalLight(prev, light.id, { target: bounds.center })
								)
							}
						>
							The center
						</Button>
					)}
					{!coversCanvas && (
						<Toggle
							label="Pick a point"
							description={
								aiming
									? 'Click on the model where the light should point.'
									: 'Then click on the model.'
							}
							checked={aiming}
							onCheckedChange={(on) =>
								setPlacement(on ? { kind: 'aim', id: light.id } : null)
							}
						/>
					)}
					<PointFields
						name="aim"
						point={light.target}
						onChange={(target) =>
							preview((prev) => withLocalLight(prev, light.id, { target }))
						}
					/>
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

/** A point as three typed coordinates, each applied once it is a number. */
function PointFields({
	name,
	point,
	onChange
}: {
	name?: string
	point: [number, number, number]
	onChange: (point: [number, number, number]) => void
}) {
	return (
		<div className="grid grid-cols-3 gap-2">
			{AXES.map((axis, index) => (
				<AxisField
					key={axis}
					axis={axis}
					name={name}
					value={point[index]}
					onChange={(raw) => {
						const value = typedNumber(raw)
						if (value === null) return
						const next = [...point] as [number, number, number]
						next[index] = value
						onChange(next)
					}}
				/>
			))}
		</div>
	)
}

/** Its exact position, reach, and a Spot's beam and edge. */
export function LocalLightAdvancedSettings({
	id,
	lighting,
	preview
}: LightingDraft & { id: string | null }) {
	const { file } = useModelContext()
	const [placement, setPlacement] = useAtom(localLightPlacementAtom)
	const coversCanvas = useSidebarCoversCanvas()
	const light = resolveLighting({ lighting }).localLights.find(
		(entry) => entry.id === id
	)
	if (!light) return null
	const moving = placement?.kind === 'move' && placement.id === light.id
	// Shown and set as a share of the model's size, which a creative user can
	// picture; stored in scene units. Measured as drawn now, so it follows a
	// normalization change, which rescales the model and every reach with it.
	const radius = file?.model ? modelRadiusOf(file.model) : 0
	const size = radius > 0 ? radius : 1

	return (
		<>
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
						onCheckedChange={(on) =>
							setPlacement(on ? { kind: 'move', id: light.id } : null)
						}
					/>
				)}
				<PointFields
					point={light.position}
					onChange={(position) =>
						preview((prev) => withLocalLight(prev, light.id, { position }))
					}
				/>
			</SettingGroup>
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
