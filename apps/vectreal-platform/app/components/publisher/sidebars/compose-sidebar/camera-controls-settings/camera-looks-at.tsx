import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { Toggle } from '@shared/components/ui/toggle'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom, useAtomValue } from 'jotai/react'
import { useEffect } from 'react'
import { Box3, Vector3 } from 'three'

import {
	cameraAimArmedAtom,
	cameraAimPickAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	hotspotsAtom,
	normalizationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { isEditableTarget } from '../../drill-down'
import { useSidebarCoversCanvas } from '../../dynamic-sidebar'
import { SettingGroup } from '../../sidebar-section'
import { hotspotDisplayName } from '../hotspot-settings/use-hotspot-edits'

import type { SceneCameras } from './use-scene-cameras'

type Point = [number, number, number]

const CENTER = 'center'
const PICKED = 'point'
const hotspotValue = (id: string) => `hotspot:${id}`

/** Within this share of the model's size, two points are the same point. */
const SAME_POINT = 1e-4

/**
 * The model's center on stage, from its world bounds: where the viewer has
 * put it, after its centering and normalization. Read each time rather than
 * kept, since both are applied to groups above the model and change under it;
 * normalization is subscribed to so a change shows here.
 */
function useModelCenter(): () => Point | null {
	const { file } = useModelContext()
	useAtomValue(normalizationAtom)
	const model = file?.model ?? null
	return () => {
		if (!model) return null
		model.updateWorldMatrix(true, true)
		const box = new Box3().setFromObject(model)
		return box.isEmpty()
			? null
			: (box.getCenter(new Vector3()).toArray() as Point)
	}
}

/**
 * What the selected camera looks at: the model's center, a hotspot, or a
 * point picked on the model. Choosing one moves the camera with it, keeping
 * its angles and distance (`setLooksAt`).
 *
 * Pick a point arms the next click on the model, as the Lighting tool's does:
 * the canvas catches it (`cameraAimPickAtom`) and this applies it. Escape
 * disarms, except in a field or an open menu; leaving the view disarms. It is not offered
 * where the panel covers the canvas, which has nowhere left to click.
 */
export function CameraLooksAt({
	cameras,
	disabled
}: {
	cameras: SceneCameras
	disabled: boolean
}) {
	const { orbit, setLooksAt } = cameras
	const modelCenter = useModelCenter()
	const center = modelCenter()
	const hotspots = useAtomValue(hotspotsAtom).filter(
		(hotspot) => hotspot.worldPosition
	)
	const [armed, setArmed] = useAtom(cameraAimArmedAtom)
	const [pick, setPick] = useAtom(cameraAimPickAtom)
	const coversCanvas = useSidebarCoversCanvas()

	useEffect(() => {
		if (!pick) return
		setPick(null)
		setLooksAt(pick)
	}, [pick, setPick, setLooksAt])

	useEffect(() => {
		if (!armed) return
		const cancel = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return
			if (event.target && isEditableTarget(event.target)) return
			// A menu open on top, such as this select's, takes Esc to close.
			if (
				event.target instanceof Element &&
				event.target.closest('[data-radix-popper-content-wrapper]')
			) {
				return
			}
			event.stopPropagation()
			setArmed(false)
		}
		window.addEventListener('keydown', cancel, true)
		return () => window.removeEventListener('keydown', cancel, true)
	}, [armed, setArmed])

	useEffect(
		() => () => {
			setArmed(false)
			setPick(null)
		},
		[setArmed, setPick]
	)

	if (!orbit) return null

	const target = orbit.target
	const scale = Math.max(orbit.anchor.distance, 1e-6)
	const isAt = (point: Point) =>
		Math.hypot(
			point[0] - target[0],
			point[1] - target[1],
			point[2] - target[2]
		) <=
		SAME_POINT * scale
	// A hotspot first: a hotspot camera aimed at its own hotspot, sitting at
	// the center, is that hotspot's.
	const current =
		hotspots.find((hotspot) => isAt(hotspot.worldPosition as Point))?.id ??
		(center && isAt(center) ? CENTER : null)
	const value =
		current === null
			? PICKED
			: current === CENTER
				? CENTER
				: hotspotValue(current)

	const choose = (next: string) => {
		const fresh = next === CENTER ? modelCenter() : null
		if (fresh) return setLooksAt(fresh)
		const hotspot = hotspots.find((entry) => hotspotValue(entry.id) === next)
		if (hotspot) setLooksAt(hotspot.worldPosition as Point)
	}

	return (
		<SettingGroup label="Looks at">
			<div className="space-y-2">
				<Select value={value} onValueChange={choose} disabled={disabled}>
					<SelectTrigger aria-label="Looks at" className="w-full min-w-0">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={CENTER} disabled={!center}>
							Center of model
						</SelectItem>
						{hotspots.map((hotspot) => (
							<SelectItem key={hotspot.id} value={hotspotValue(hotspot.id)}>
								<span className="truncate">{hotspotDisplayName(hotspot)}</span>
							</SelectItem>
						))}
						{value === PICKED && (
							<SelectItem value={PICKED} disabled>
								Another point
							</SelectItem>
						)}
					</SelectContent>
				</Select>
				{!coversCanvas && (
					<Toggle
						label="Pick a point"
						description={
							armed
								? 'Click on the model where the camera should look.'
								: 'Then click on the model.'
						}
						checked={armed}
						disabled={disabled}
						onCheckedChange={setArmed}
					/>
				)}
			</div>
		</SettingGroup>
	)
}
