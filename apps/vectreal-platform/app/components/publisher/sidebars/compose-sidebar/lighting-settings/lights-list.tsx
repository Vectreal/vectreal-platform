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
import { PanelCaption, SettingGroup } from '../../sidebar-section'
import { LIGHT_GLOSSARY, LIGHT_LABELS, lightViewId } from './light-views'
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
import type { ComponentType } from 'react'

type LightingDraft = ReturnType<typeof useLightingDraft>

/** Each kind of light's icon on its row: a sun for the studio lights. */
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

/**
 * The Lights list: the studio lights (Key, Fill, Rim), then the scene's own
 * Glow and Spot lights, each with its place and an on switch, and Add. A new
 * Glow or Spot goes on the light balloon around the model, where its knob in
 * the scene moves it; a studio light the setup has none for comes back as
 * the setup would have it.
 */
export function LightsList({
	lighting,
	commit,
	onOpenLocalLight
}: Pick<LightingDraft, 'lighting' | 'commit'> & {
	/** Selects a Glow or Spot, before its view opens. */
	onOpenLocalLight: (id: string) => void
}) {
	const { push } = useDrillDownNavigation()
	const bounds = useModelBounds()
	const [choosing, setChoosing] = useState(false)
	const resolved = resolveLighting({ lighting })
	const missing = LIGHT_ROLES.filter(
		(role) => !(lighting.lights ?? []).some((light) => light.role === role)
	)
	const atCap = resolved.localLights.length >= MAX_LOCAL_LIGHTS

	const openStudioLight = (role: SceneLightRole) =>
		push(lightViewId(role), lightViewId(role))
	const openLocalLight = (id: string) => {
		onOpenLocalLight(id)
		push(LOCAL_LIGHT_VIEW, id)
	}

	const add = (choice: SceneLightRole | SceneLocalLightType) => {
		setChoosing(false)
		if (choice === 'glow' || choice === 'spot') {
			if (!bounds || atCap) return
			const id = crypto.randomUUID()
			commit((prev) => withLocalLightAdded(prev, choice, bounds, id))
			openLocalLight(id)
			return
		}
		commit((prev) => withLightAdded(prev, choice))
		openStudioLight(choice)
	}

	const choices = [
		...(atCap || !bounds ? [] : LOCAL_LIGHT_TYPE_OPTIONS),
		...missing.map((role) => ({
			value: role,
			label: LIGHT_LABELS[role],
			meta: LIGHT_GLOSSARY[role]
		}))
	]

	return (
		<SettingGroup label="Lights">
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
						onOpen={() => openStudioLight(light.role)}
						onEnabledChange={(enabled) =>
							commit((prev) => withLight(prev, light.role, { enabled }))
						}
					/>
				))}
				{resolved.localLights.map((light) => (
					<LightRow
						key={light.id}
						focusKey={light.id}
						icon={LIGHT_ICONS[light.type]}
						color={light.color}
						name={localLightLabel(light)}
						place={bounds && formatLightPlace(placeOf(light.position, bounds))}
						enabled={light.enabled}
						onOpen={() => openLocalLight(light.id)}
						onEnabledChange={(enabled) =>
							commit((prev) => withLocalLight(prev, light.id, { enabled }))
						}
					/>
				))}
			</div>

			{choosing ? (
				<>
					<ChoiceList
						aria-label="Light to add"
						options={choices}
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
			) : (
				<Button
					variant="ghost"
					size="sm"
					className="self-start"
					disabled={choices.length === 0}
					onClick={() => setChoosing(true)}
				>
					<Plus aria-hidden />
					Add
				</Button>
			)}
			{atCap && (
				<PanelCaption>
					A scene can have {MAX_LOCAL_LIGHTS} Glow and Spot lights.
				</PanelCaption>
			)}
		</SettingGroup>
	)
}
