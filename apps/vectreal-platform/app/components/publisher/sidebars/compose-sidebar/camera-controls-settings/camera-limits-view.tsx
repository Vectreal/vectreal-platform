import { Button } from '@shared/components/ui/button'
import { Slider } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { CopyCheck } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { toast } from 'sonner'

import { ZOOM_FACTOR_MAX } from '../../../../../lib/domain/scene/camera-limits'
import {
	cameraLimitsFocusAtom,
	canEditCameraSettingsAtom
} from '../../../../../lib/stores/publisher-config-store'
import { SettingGroup } from '../../sidebar-section'

import type { SceneCameras } from './use-scene-cameras'
import type { CameraLimitsFocus } from '@vctrl/viewer'

type LimitsControl = CameraLimitsFocus['control']
type LimitsEdge = NonNullable<CameraLimitsFocus['limit']>

/**
 * The controls for one kind of limit. While the pointer is over them, or the
 * keyboard is in them, the viewport draws what they govern.
 */
function ControlArea({
	control,
	children
}: {
	control: LimitsControl
	children: ReactNode
}) {
	const setFocus = useSetAtom(cameraLimitsFocusAtom)
	// A slider being moved keeps its limit until it is let go, including
	// through the focus its own press moves to it.
	const enter = () => setFocus((focus) => (focus?.limit ? focus : { control }))
	// Let go only once neither the pointer nor the keyboard is in the controls.
	const leave = (stillIn: boolean) =>
		setFocus((focus) => (focus?.limit ? focus : stillIn ? { control } : null))
	return (
		<div
			data-limits-control={control}
			className="space-y-2"
			onPointerEnter={enter}
			onPointerLeave={(event) =>
				leave(event.currentTarget.contains(document.activeElement))
			}
			onFocus={enter}
			onBlur={(event) =>
				leave(
					event.currentTarget.contains(event.relatedTarget as Node | null) ||
						event.currentTarget.matches(':hover')
				)
			}
		>
			{children}
		</div>
	)
}

/** The keys that move a slider's value. */
const VALUE_KEYS = new Set([
	'ArrowUp',
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
	'PageUp',
	'PageDown',
	'Home',
	'End'
])

/**
 * One slider's limit. While it is moved, by pointer or by key, a ghost camera
 * stands at that limit in the viewport; letting go, or leaving the slider,
 * takes the ghost away.
 */
function LimitHandle({
	control,
	limit,
	disabled,
	children
}: {
	control: LimitsControl
	limit: LimitsEdge
	disabled: boolean
	children: ReactNode
}) {
	const setFocus = useSetAtom(cameraLimitsFocusAtom)
	return (
		<div
			onPointerDownCapture={(event) => {
				if (disabled) return
				const area = event.currentTarget.closest('[data-limits-control]')
				setFocus({ control, limit })
				const release = () => {
					window.removeEventListener('pointerup', release)
					window.removeEventListener('pointercancel', release)
					const stillIn =
						area?.matches(':hover') || area?.contains(document.activeElement)
					setFocus(stillIn ? { control } : null)
				}
				window.addEventListener('pointerup', release)
				window.addEventListener('pointercancel', release)
			}}
			onKeyDownCapture={(event) => {
				if (!disabled && VALUE_KEYS.has(event.key)) {
					setFocus({ control, limit })
				}
			}}
			// Its own limit only: a press on the next slider has already set
			// that one's. Before the controls' own blur, which then lets go.
			onBlur={() =>
				setFocus((focus) => (focus?.limit === limit ? { control } : focus))
			}
		>
			{children}
		</div>
	)
}

/** The default the orbit sliders start at when an orbit limit is first set. */
const ORBIT_START = 45

const formatFactor = (value: number) =>
	value >= ZOOM_FACTOR_MAX ? 'No limit' : `${value}×`
const factorOf = (value: number) =>
	value >= ZOOM_FACTOR_MAX ? undefined : value
const formatDegrees = (value: number) => `${Math.round(value)}°`

/**
 * How far a visitor can move away from the selected camera's view: zoom, pan,
 * and the angles they can look from. Applies to visitors and in Preview; the
 * editor always moves freely.
 */
export function CameraLimitsView({ cameras }: { cameras: SceneCameras }) {
	const isLocked = !useAtomValue(canEditCameraSettingsAtom)
	const setFocus = useSetAtom(cameraLimitsFocusAtom)
	const { limits, setLimits } = cameras
	// Nothing is drawn once the Limits view is left or shows another camera.
	const cameraId = cameras.selectedCamera?.cameraId
	useEffect(() => () => setFocus(null), [setFocus, cameraId])
	if (!limits) return null

	const zoomOn = limits.zoom?.enabled !== false
	const lowest = limits.tilt?.lowest ?? -90
	const highest = limits.tilt?.highest ?? 90

	return (
		<>
			<ControlArea control="zoom">
				<Toggle
					label="Zoom"
					description="Visitors can zoom in and out from this view."
					checked={zoomOn}
					disabled={isLocked}
					onCheckedChange={(enabled) =>
						setLimits({ ...limits, zoom: { ...limits.zoom, enabled } })
					}
				/>
				{zoomOn && (
					<>
						<LimitHandle control="zoom" limit="closer" disabled={isLocked}>
							<Slider
								label="Closer"
								min={1}
								max={ZOOM_FACTOR_MAX}
								step={0.5}
								formatValue={formatFactor}
								disabled={isLocked}
								value={limits.zoom?.closer ?? ZOOM_FACTOR_MAX}
								onValueChange={(value) =>
									setLimits({
										...limits,
										zoom: { ...limits.zoom, closer: factorOf(value) }
									})
								}
							/>
						</LimitHandle>
						<LimitHandle control="zoom" limit="farther" disabled={isLocked}>
							<Slider
								label="Farther"
								min={1}
								max={ZOOM_FACTOR_MAX}
								step={0.5}
								formatValue={formatFactor}
								disabled={isLocked}
								value={limits.zoom?.farther ?? ZOOM_FACTOR_MAX}
								onValueChange={(value) =>
									setLimits({
										...limits,
										zoom: { ...limits.zoom, farther: factorOf(value) }
									})
								}
							/>
						</LimitHandle>
					</>
				)}
			</ControlArea>

			<ControlArea control="pan">
				<Toggle
					label="Pan"
					description="Visitors can move the point they turn around. It stays inside the model."
					checked={limits.pan !== false}
					disabled={isLocked}
					onCheckedChange={(pan) => setLimits({ ...limits, pan })}
				/>
			</ControlArea>

			<ControlArea control="angle">
				<SettingGroup
					label="Angle"
					description="0° is level, 90° looks straight down. The range always takes in this camera's own view."
				>
					<div className="space-y-2">
						<LimitHandle control="angle" limit="lowest" disabled={isLocked}>
							<Slider
								label="Lowest angle"
								min={-90}
								max={90}
								step={1}
								formatValue={formatDegrees}
								disabled={isLocked}
								value={lowest}
								onValueChange={(value) =>
									setLimits({
										...limits,
										tilt: { lowest: Math.min(value, highest), highest }
									})
								}
							/>
						</LimitHandle>
						<LimitHandle control="angle" limit="highest" disabled={isLocked}>
							<Slider
								label="Highest angle"
								min={-90}
								max={90}
								step={1}
								formatValue={formatDegrees}
								disabled={isLocked}
								value={highest}
								onValueChange={(value) =>
									setLimits({
										...limits,
										tilt: { lowest, highest: Math.max(value, lowest) }
									})
								}
							/>
						</LimitHandle>
					</div>
				</SettingGroup>
			</ControlArea>

			<ControlArea control="orbit">
				<Toggle
					label="All the way round"
					description={
						limits.orbit
							? 'Off: visitors turn only as far as set below. Auto rotate stays off for this camera.'
							: 'Visitors can turn all the way around the model.'
					}
					checked={!limits.orbit}
					disabled={isLocked}
					onCheckedChange={(allRound) => {
						const { orbit: _orbit, ...rest } = limits
						setLimits(
							allRound
								? rest
								: { ...rest, orbit: { left: ORBIT_START, right: ORBIT_START } }
						)
					}}
				/>
				{limits.orbit && (
					<>
						<LimitHandle control="orbit" limit="left" disabled={isLocked}>
							<Slider
								label="Left"
								min={0}
								max={180}
								step={1}
								formatValue={formatDegrees}
								disabled={isLocked}
								value={limits.orbit.left}
								onValueChange={(left) =>
									limits.orbit &&
									setLimits({ ...limits, orbit: { ...limits.orbit, left } })
								}
							/>
						</LimitHandle>
						<LimitHandle control="orbit" limit="right" disabled={isLocked}>
							<Slider
								label="Right"
								min={0}
								max={180}
								step={1}
								formatValue={formatDegrees}
								disabled={isLocked}
								value={limits.orbit.right}
								onValueChange={(right) =>
									limits.orbit &&
									setLimits({ ...limits, orbit: { ...limits.orbit, right } })
								}
							/>
						</LimitHandle>
					</>
				)}
			</ControlArea>

			<Button
				variant="secondary"
				className="w-full"
				disabled={isLocked}
				onClick={() => {
					cameras.applyLimitsToAll()
					toast.success('Every camera now has these limits.')
				}}
			>
				<CopyCheck className="size-4" />
				Apply to all cameras
			</Button>
		</>
	)
}
