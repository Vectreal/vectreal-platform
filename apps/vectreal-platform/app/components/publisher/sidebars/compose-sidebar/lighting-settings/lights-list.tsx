import { Button } from '@shared/components/ui/button'
import { Toggle } from '@shared/components/ui/toggle'
import { cn } from '@shared/utils'
import {
	MAX_LOCAL_LIGHTS,
	resolveLighting,
	type SceneLightRole,
	type SceneLocalLightType
} from '@vctrl/core'
import { formatHeight, formatTurn } from '@vctrl/core/scene-camera'
import { Cone, Lightbulb, Plus, Sun } from 'lucide-react'

import {
	isInside,
	placeOf,
	withLocalLightAdded
} from '../../../../../lib/domain/scene/scene-local-light-placement'
import { useDrillDownNavigation } from '../../drill-down'
import { ListRow, ListRows } from '../../list-row'
import { PanelCaption, SidebarSection } from '../../sidebar-section'
import { LIGHT_LABELS, lightViewId } from './light-views'
import {
	LIGHT_ROLES,
	withLight,
	withLightAdded,
	withLocalLight
} from './lighting-edits'
import {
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
	to,
	focusKey,
	onSelect,
	icon: Icon,
	color,
	name,
	place,
	enabled,
	onEnabledChange
}: {
	/** The view the row opens. */
	to: string
	focusKey?: string
	/** Selects the light, before its view opens. */
	onSelect?: () => void
	icon: (typeof LIGHT_ICONS)[keyof typeof LIGHT_ICONS]
	color: string
	name: string
	place: string | null
	enabled: boolean
	onEnabledChange: (enabled: boolean) => void
}) {
	return (
		<ListRow
			to={to}
			focusKey={focusKey}
			onSelect={onSelect}
			label={name}
			description={place ?? undefined}
			// A light that is off is shown, but quieter.
			dimmed={!enabled}
			leading={
				<span
					className={cn('flex items-center gap-2', !enabled && 'opacity-60')}
				>
					<Icon aria-hidden className="size-4 shrink-0" />
					<span
						style={{ backgroundColor: color }}
						className="ring-foreground/30 size-2 shrink-0 rounded-full ring-1"
					/>
				</span>
			}
			trailing={
				<Toggle
					layout="switch"
					label={`${name} on`}
					checked={enabled}
					onCheckedChange={onEnabledChange}
				/>
			}
		/>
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
				<ListRows>
					{resolved.lights.map((light) => (
						<LightRow
							key={light.role}
							to={lightViewId(light.role)}
							icon={LIGHT_ICONS.studio}
							color={light.color}
							name={LIGHT_LABELS[light.role]}
							place={formatLightPlace(light)}
							enabled={light.enabled}
							onEnabledChange={(enabled) =>
								commit((prev) => withLight(prev, light.role, { enabled }))
							}
						/>
					))}
				</ListRows>
			)}
		</SidebarSection>
	)
}

/**
 * The scene lights: lamps placed in the scene, around or inside the model,
 * with no shadow. Add puts a new one, shining all around, on the light
 * balloon around the model, where its knob in the scene moves it, and opens
 * it.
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
	const lights = resolveLighting({ lighting }).localLights
	const atCap = lights.length >= MAX_LOCAL_LIGHTS

	const open = (id: string) => {
		onOpenLocalLight(id)
		push(LOCAL_LIGHT_VIEW, id)
	}

	const add = () => {
		if (!bounds || atCap) return
		const id = crypto.randomUUID()
		commit((prev) => withLocalLightAdded(prev, 'glow', bounds, id))
		open(id)
	}

	return (
		<SidebarSection
			title="Scene lights"
			action={
				<AddButton
					label="Add scene light"
					disabled={atCap || !bounds}
					onClick={add}
				/>
			}
		>
			{lights.length > 0 ? (
				<ListRows>
					{lights.map((light) => (
						<LightRow
							key={light.id}
							to={LOCAL_LIGHT_VIEW}
							focusKey={light.id}
							onSelect={() => onOpenLocalLight(light.id)}
							icon={LIGHT_ICONS[light.type]}
							color={light.color}
							name={localLightLabel(light)}
							place={
								bounds && formatLightPlace(placeOf(light.position, bounds))
							}
							enabled={light.enabled}
							onEnabledChange={(enabled) =>
								commit((prev) => withLocalLight(prev, light.id, { enabled }))
							}
						/>
					))}
				</ListRows>
			) : (
				<PanelCaption>None yet.</PanelCaption>
			)}
			{atCap && (
				<PanelCaption>
					A scene can have {MAX_LOCAL_LIGHTS} scene lights.
				</PanelCaption>
			)}
		</SidebarSection>
	)
}
