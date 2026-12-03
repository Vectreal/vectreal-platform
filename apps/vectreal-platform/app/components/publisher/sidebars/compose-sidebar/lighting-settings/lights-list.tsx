import { Button } from '@shared/components/ui/button'
import { ChoiceList } from '@shared/components/ui/choice-list'
import { Toggle } from '@shared/components/ui/toggle'
import { cn } from '@shared/utils'
import {
	MAX_LOCAL_LIGHTS,
	resolveLighting,
	type SceneLightRole,
	type SceneLocalLightType
} from '@vctrl/core'
import { formatHeight, formatTurn } from '@vctrl/core/scene-camera'
import { ChevronRight, Cone, Lightbulb, Plus, Sun } from 'lucide-react'
import { useState } from 'react'

import {
	isInside,
	placeOf,
	withLocalLightAdded
} from '../../../../../lib/domain/scene/scene-local-light-placement'
import { useDrillDownNavigation } from '../../drill-down'
import { PanelCaption, SidebarSection } from '../../sidebar-section'
import { LIGHT_LABELS, lightViewId } from './light-views'
import {
	LIGHT_ROLES,
	withLight,
	withLightAdded,
	withLocalLight
} from './lighting-edits'
import {
	LOCAL_LIGHT_TYPE_OPTIONS,
	LOCAL_LIGHT_VIEW,
	localLightLabel,
	useModelBounds
} from './local-light-views'

import type { useLightingDraft } from './use-lighting-draft'
import type { ComponentType, ReactNode } from 'react'

type LightingDraft = ReturnType<typeof useLightingDraft>

/** Each kind of light's icon on its row: a sun for the environment lights. */
export const LIGHT_ICONS: Record<
	'studio' | SceneLocalLightType,
	ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
> = {
	studio: Sun,
	glow: Lightbulb,
	spot: Cone
}

/** Where a light is, in a few words: "45° right · 35° up" or "Inside · 0.30×". */
export const formatLightPlace = (place: {
	azimuth: number
	elevation: number
	distance?: number
}) =>
	place.distance !== undefined &&
	isInside({ ...place, distance: place.distance })
		? `Inside · ${place.distance.toFixed(2)}×`
		: `${formatTurn(place.azimuth)} · ${formatHeight(place.elevation)}`

/**
 * One light: its row opens its settings, and its switch turns it on or off.
 * Its name and its place stack, so neither is cut short beside the switch.
 */
function LightRow({
	focusKey,
	icon: Icon,
	color,
	name,
	place,
	enabled,
	onOpen,
	onEnabledChange
}: {
	focusKey: string
	icon: (typeof LIGHT_ICONS)[keyof typeof LIGHT_ICONS]
	color: string
	name: string
	place: string | null
	enabled: boolean
	onOpen: () => void
	onEnabledChange: (enabled: boolean) => void
}) {
	return (
		<div className="flex items-center gap-2">
			<button
				type="button"
				data-drill-down-trigger={focusKey}
				onClick={onOpen}
				className={cn(
					'shell-focus ds-field-interactive flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left',
					!enabled && 'text-muted-foreground'
				)}
			>
				<Icon aria-hidden className="size-4 shrink-0" />
				<span
					aria-hidden
					style={{ backgroundColor: color }}
					className="ring-foreground/30 size-2 shrink-0 rounded-full ring-1"
				/>
				<span className="min-w-0 flex-1">
					<span className="block truncate text-sm font-medium">{name}</span>
					{place && (
						<span className="text-muted-foreground block truncate text-xs tabular-nums">
							{place}
						</span>
					)}
				</span>
				<ChevronRight
					aria-hidden
					className="text-muted-foreground size-4 shrink-0"
				/>
			</button>
			<Toggle
				layout="switch"
				label={`${name} on`}
				checked={enabled}
				onCheckedChange={onEnabledChange}
			/>
		</div>
	)
}

/** A section's Add, on its heading row, named for what it adds. */
function AddButton({
	label,
	disabled,
	onClick
}: {
	label: string
	disabled: boolean
	onClick: () => void
}) {
	return (
		<Button
			variant="ghost"
			size="sm"
			aria-label={label}
			disabled={disabled}
			onClick={onClick}
			className="shell-focus -my-1 h-7 gap-1.5 px-2"
		>
			<Plus aria-hidden className="size-3.5" />
			Add
		</Button>
	)
}

/**
 * The environment lights (Key, Fill, Rim): light from far away that belongs
 * to the environment, on the globe (`children`) and the balloon, casting
 * every shadow. Add brings back the first role the lighting has none of.
 */
export function EnvironmentLights({
	lighting,
	commit,
	children
}: Pick<LightingDraft, 'lighting' | 'commit'> & { children: ReactNode }) {
	const { push } = useDrillDownNavigation()
	const resolved = resolveLighting({ lighting })
	const missing = LIGHT_ROLES.find(
		(role) => !(lighting.lights ?? []).some((light) => light.role === role)
	)

	const open = (role: SceneLightRole) =>
		push(lightViewId(role), lightViewId(role))

	return (
		<SidebarSection
			title="Environment lights"
			action={
				<AddButton
					label="Add environment light"
					disabled={!missing}
					onClick={() => {
						if (!missing) return
						commit((prev) => withLightAdded(prev, missing))
						open(missing)
					}}
				/>
			}
		>
			{children}
			{resolved.lights.length > 0 && (
				<div className="space-y-2">
					{resolved.lights.map((light) => (
						<LightRow
							key={light.role}
							focusKey={lightViewId(light.role)}
							icon={LIGHT_ICONS.studio}
							color={light.color}
							name={LIGHT_LABELS[light.role]}
							place={formatLightPlace(light)}
							enabled={light.enabled}
							onOpen={() => open(light.role)}
							onEnabledChange={(enabled) =>
								commit((prev) => withLight(prev, light.role, { enabled }))
							}
						/>
					))}
				</div>
			)}
		</SidebarSection>
	)
}

/**
 * The scene lights: Glow and Spot lamps placed in the scene, around or
 * inside the model, with no shadow. Add puts a new one on the light balloon
 * around the model, where its knob in the scene moves it, and opens it.
 */
export function SceneLights({
	lighting,
	commit,
	onOpenLocalLight
}: Pick<LightingDraft, 'lighting' | 'commit'> & {
	/** Selects a scene light, before its view opens. */
	onOpenLocalLight: (id: string) => void
}) {
	const { push } = useDrillDownNavigation()
	const bounds = useModelBounds()
	const [choosing, setChoosing] = useState(false)
	const lights = resolveLighting({ lighting }).localLights
	const atCap = lights.length >= MAX_LOCAL_LIGHTS

	const open = (id: string) => {
		onOpenLocalLight(id)
		push(LOCAL_LIGHT_VIEW, id)
	}

	const add = (type: SceneLocalLightType) => {
		setChoosing(false)
		if (!bounds || atCap) return
		const id = crypto.randomUUID()
		commit((prev) => withLocalLightAdded(prev, type, bounds, id))
		open(id)
	}

	return (
		<SidebarSection
			title="Scene lights"
			action={
				<AddButton
					label="Add scene light"
					disabled={atCap || !bounds || choosing}
					onClick={() => setChoosing(true)}
				/>
			}
		>
			{lights.length > 0 ? (
				<div className="space-y-2">
					{lights.map((light) => (
						<LightRow
							key={light.id}
							focusKey={light.id}
							icon={LIGHT_ICONS[light.type]}
							color={light.color}
							name={localLightLabel(light)}
							place={
								bounds && formatLightPlace(placeOf(light.position, bounds))
							}
							enabled={light.enabled}
							onOpen={() => open(light.id)}
							onEnabledChange={(enabled) =>
								commit((prev) => withLocalLight(prev, light.id, { enabled }))
							}
						/>
					))}
				</div>
			) : (
				!choosing && <PanelCaption>None yet.</PanelCaption>
			)}

			{choosing && (
				<>
					<ChoiceList
						aria-label="Scene light to add"
						options={LOCAL_LIGHT_TYPE_OPTIONS}
						value={undefined}
						onValueChange={add}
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
			)}
			{atCap && (
				<PanelCaption>
					A scene can have {MAX_LOCAL_LIGHTS} scene lights.
				</PanelCaption>
			)}
		</SidebarSection>
	)
}
