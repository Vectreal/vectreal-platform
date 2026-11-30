import { Slider } from '@shared/components/ui/slider'
import { valueMappings } from '@shared/utils'
import { resolveNormalizedScale } from '@vctrl/core'
import { useAtomValue } from 'jotai/react'
import { useEffect, useRef } from 'react'

import {
	normalizationAtom,
	rawModelDiagonalAtom
} from '../../../../../lib/stores/scene-settings-store'
import { SettingGroup } from '../../sidebar-section'

import type { SceneCameras } from './use-scene-cameras'

const DEGREES = 180 / Math.PI

/** How long the controls rest before the result is read out. */
export const POSITION_ANNOUNCE_DELAY_MS = 600

const DISTANCE_MIN = 0.1
const DISTANCE_MAX = 10

/** Turn around the model, from the front: "Front", "30° right", "Back". */
export function formatTurn(degrees: number): string {
	const rounded = Math.round(degrees)
	if (rounded === 0) return 'Front'
	if (Math.abs(rounded) >= 180) return 'Back'
	return rounded > 0 ? `${rounded}° right` : `${-rounded}° left`
}

/** Height above the model's level: "Level", "15° up", "10° down". */
export function formatHeight(degrees: number): string {
	const rounded = Math.round(degrees)
	if (rounded === 0) return 'Level'
	return rounded > 0 ? `${rounded}° up` : `${-rounded}° down`
}

/** Distance as a multiple of the model's size. */
export const formatDistance = (factor: number) => `${factor.toFixed(1)}×`

/**
 * The model's size on stage: its bounding-box diagonal after the viewer's
 * normalization, which is the scale camera positions are stored in.
 */
function useModelSize() {
	const rawDiagonal = useAtomValue(rawModelDiagonalAtom)
	const normalization = useAtomValue(normalizationAtom)
	const size = rawDiagonal * resolveNormalizedScale(rawDiagonal, normalization)
	// Before a model has loaded, distances read in scene units.
	return size > 0 ? size : 1
}

/**
 * The selected camera's place around the point it looks at: Turn, Height and
 * Distance, the sidebar path for everything the in-scene camera handles do.
 * Each change moves the camera at once; once the controls rest, a polite
 * announcement reads out where it now stands.
 */
export function CameraPositionControls({
	cameras,
	announce,
	disabled
}: {
	cameras: SceneCameras
	announce: (message: string) => void
	disabled: boolean
}) {
	const modelSize = useModelSize()
	const { orbit, setOrbit, selectedCamera } = cameras

	const turn = orbit ? orbit.anchor.azimuth * DEGREES : 0
	const height = orbit?.anchor.elevation ?? 0
	const distance = orbit ? orbit.anchor.distance / modelSize : 1
	const name = selectedCamera?.name || 'Unnamed camera'

	// Read out once the camera stops moving, not on every step, and not for
	// opening another camera.
	const where = `${formatTurn(turn)}, ${formatHeight(height)}, ${formatDistance(distance)} the model's size away`
	const cameraId = selectedCamera?.cameraId
	const last = useRef<{ cameraId?: string; where: string } | null>(null)
	useEffect(() => {
		if (last.current?.cameraId !== cameraId) {
			last.current = { cameraId, where }
			return
		}
		if (last.current.where === where) return
		const timer = setTimeout(() => {
			last.current = { cameraId, where }
			announce(`${name}: ${where}`)
		}, POSITION_ANNOUNCE_DELAY_MS)
		return () => clearTimeout(timer)
	}, [announce, cameraId, name, where])

	if (!orbit) return null

	return (
		<SettingGroup label="Position">
			<div className="space-y-2">
				<Slider
					label="Turn"
					min={-180}
					max={180}
					step={1}
					formatValue={formatTurn}
					disabled={disabled}
					value={turn}
					onValueChange={(degrees) => setOrbit({ azimuth: degrees / DEGREES })}
				/>
				<Slider
					label="Height"
					min={-89}
					max={89}
					step={1}
					formatValue={formatHeight}
					disabled={disabled}
					value={height}
					onValueChange={(elevation) => setOrbit({ elevation })}
				/>
				<Slider
					label="Distance"
					min={Math.min(DISTANCE_MIN, distance)}
					max={Math.max(DISTANCE_MAX, distance)}
					step={0.1}
					mapping={valueMappings.log}
					formatValue={formatDistance}
					disabled={disabled}
					value={distance}
					onValueChange={(factor) => setOrbit({ distance: factor * modelSize })}
				/>
			</div>
		</SettingGroup>
	)
}
