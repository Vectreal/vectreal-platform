import { Button } from '@shared/components/ui/button'
import { Input } from '@shared/components/ui/input'
import { Slider, type SliderPreset } from '@shared/components/ui/slider'
import { Toggle } from '@shared/components/ui/toggle'
import { cn } from '@shared/utils'
import { DEFAULT_CAMERA_FOV } from '@vctrl/core/scene-camera'
import { useAtomValue, useSetAtom } from 'jotai/react'
import {
	ArrowUpToLine,
	Camera,
	Focus,
	Frame,
	Link,
	Plus,
	ScanEye,
	Trash2
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { describeCameraLimits } from '../../../../../lib/domain/scene/camera-limits'
import {
	activeCameraPropertyAtom,
	canEditCameraSettingsAtom
} from '../../../../../lib/stores/publisher-config-store'
import { lookThroughAtom } from '../../../../../lib/stores/scene-settings-store'
import {
	LOOK_THROUGH_BUTTON_ID,
	useLookThrough
} from '../../../look-through/use-look-through'
import { DrillDownTrigger } from '../../drill-down'
import { List, ListGroup, ListItem } from '../../list-item'
import { SettingGroup, SettingRow } from '../../sidebar-section'
import { CAMERA_ADVANCED_VIEW } from './camera-advanced-view'
import { CameraPositionControls } from './camera-position-controls'

import type { ReorderOutcome } from '../reorder-list'
import type { SceneCameras } from './use-scene-cameras'
import type { PointerEvent } from 'react'

const FOV_PRESETS: SliderPreset[] = [
	{ value: 35, label: 'Telephoto' },
	{ value: 60, label: 'Standard' },
	{ value: 90, label: 'Wide' }
]

/** Camera editing is read-only in preview, where cameras are only reviewed. */
const useIsCameraEditingLocked = () => !useAtomValue(canEditCameraSettingsAtom)

interface CamerasProps {
	cameras: SceneCameras
	announce: (message: string) => void
}

const cameraName = (entry: { name?: string }) => entry.name || 'Unnamed camera'

/**
 * Tells the scene the camera's `property` is being dragged, from a primary
 * press on its control until the pointer lets go anywhere, a menu opens or
 * the window loses focus, so the scene draws its guide whole meanwhile. The handler
 * goes on the control's wrapper; a locked control passes `disabled`.
 */
function useHeldCameraProperty(property: 'fov', disabled: boolean) {
	const setActive = useSetAtom(activeCameraPropertyAtom)
	const [held, setHeld] = useState(false)
	useEffect(() => {
		if (!held) return
		setActive(property)
		const release = () => setHeld(false)
		window.addEventListener('pointerup', release)
		window.addEventListener('pointercancel', release)
		window.addEventListener('blur', release)
		// A menu (a right- or ctrl-click) takes the release itself.
		window.addEventListener('contextmenu', release)
		return () => {
			window.removeEventListener('pointerup', release)
			window.removeEventListener('pointercancel', release)
			window.removeEventListener('blur', release)
			window.removeEventListener('contextmenu', release)
			setActive(null)
		}
	}, [held, property, setActive])
	return (event: PointerEvent) => {
		if (!disabled && event.button === 0) setHeld(true)
	}
}

/** The opening view is the news in a move, so it is what a landing at the top says. */
const describeCameraMove = (
	name: string,
	{ position, total }: ReorderOutcome
) =>
	position === 1
		? `${name} moved to position 1 of ${total}. The scene now opens on it.`
		: `${name} moved to position ${position} of ${total}.`

/**
 * One camera: it opens the camera's view, and says which is the opening view.
 * A function, not a component: `List` reads each item's id and label.
 */
function cameraItem(
	cameras: SceneCameras,
	entry: SceneCameras['cameras'][number],
	isLocked: boolean
) {
	const isDefault = entry.cameraId === cameras.defaultCameraId
	const linkedHotspot = cameras.hotspotNameByCameraId[entry.cameraId]
	return (
		<ListItem
			key={entry.cameraId}
			id={entry.cameraId}
			open={{
				to: 'camera',
				focusKey: `camera:${entry.cameraId}`,
				onSelect: () => cameras.select(entry.cameraId)
			}}
			disabled={isLocked}
			leading={linkedHotspot ? <Link /> : <Camera />}
			label={cameraName(entry)}
			summary={isDefault ? 'Opening view' : linkedHotspot}
		/>
	)
}

/**
 * Every camera, scene cameras first and draggable. Their order is the order
 * the switcher steps through and the first is the opening view; a hotspot's
 * camera is reached through its marker, so it sits after them and stays put.
 */
function CameraItems({
	cameras,
	announce,
	isLocked
}: CamerasProps & { isLocked: boolean }) {
	const { reorder } = cameras
	const items = (entries: SceneCameras['cameras']) =>
		entries.map((entry) => cameraItem(cameras, entry, isLocked))

	return (
		<ListGroup className="space-y-1">
			{/* Locked (preview) has nothing to drag, so no item keeps a handle. */}
			<List
				reorder={
					isLocked
						? undefined
						: {
								onReorder: reorder,
								announce,
								describeMove: describeCameraMove,
								instructions:
									'Drag, or use the arrow keys, Home and End, to move a camera through the order visitors step through. Space opens the moves as a menu. The scene opens on the first camera.'
							}
				}
			>
				{items(cameras.sceneCameras)}
			</List>
			{cameras.otherCameras.length > 0 && (
				<List handleSpace={!isLocked}>{items(cameras.otherCameras)}</List>
			)}
		</ListGroup>
	)
}

/**
 * The drill-down's root: every camera, in the order visitors step through.
 * How visitors move between them is set under Transitions in this tool.
 */
export function CameraList({ cameras, announce }: CamerasProps) {
	const isLocked = useIsCameraEditingLocked()
	const isLookingThrough = useAtomValue(lookThroughAtom) !== null

	return (
		<>
			{/* The fastest way to make a camera: from what your view sees. */}
			<Button
				className="w-full"
				disabled={isLocked || isLookingThrough}
				onClick={() => {
					void cameras.add()
				}}
			>
				<Plus className="size-4" />
				Save view as camera
			</Button>
			<SettingGroup
				label="Cameras"
				description="Drag to set the order visitors step through. The scene opens on the first camera."
			>
				<CameraItems
					cameras={cameras}
					announce={announce}
					isLocked={isLocked}
				/>
			</SettingGroup>
		</>
	)
}

/** One camera: its name, its view, its lens, and whether it opens the scene. */
export function CameraDetail({
	cameras,
	announce,
	onDeleted
}: CamerasProps & { onDeleted: () => void }) {
	const isLocked = useIsCameraEditingLocked()
	const isLookingThrough = useAtomValue(lookThroughAtom) !== null
	const lookThrough = useLookThrough()
	const { selectedCamera } = cameras
	// Dragging Field of view draws the camera's view whole in the scene.
	const holdFov = useHeldCameraProperty('fov', isLocked)
	// A hotspot's camera is not in the switcher's order, so it has no top to move to.
	const isOrderedCamera =
		!!selectedCamera && cameras.sceneCameras.includes(selectedCamera)
	const savedName = selectedCamera?.name ?? ''
	const [nameDraft, setNameDraft] = useState(savedName)
	useEffect(() => {
		setNameDraft(savedName)
	}, [selectedCamera?.cameraId, savedName])

	// "Move camera to this view" leaves once used, with focus in it; focus goes
	// to the camera's heading rather than dropping to the page. The heading is
	// found before the action runs, since the action unmounts the button.
	const headingFocuser = (from: HTMLElement) => {
		const heading = from
			.closest('section')
			?.querySelector<HTMLElement>('[data-drill-down-heading]')
		return () => requestAnimationFrame(() => heading?.focus())
	}

	return (
		<>
			<SettingRow label="Name">
				<Input
					value={nameDraft}
					disabled={isLocked}
					onChange={(event) => setNameDraft(event.target.value)}
					onBlur={() => cameras.renameSelected(nameDraft)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') {
							event.preventDefault()
							cameras.renameSelected(nameDraft)
						} else if (event.key === 'Escape') {
							event.preventDefault()
							setNameDraft(savedName)
						}
					}}
					placeholder="Enter camera name..."
					className="min-w-0 text-sm"
				/>
				{selectedCamera?.cameraId && (
					<p className="text-muted-foreground truncate px-0.5 font-mono text-xs">
						{selectedCamera.cameraId}
					</p>
				)}
			</SettingRow>

			{!isLookingThrough && selectedCamera && (
				<div className="space-y-2">
					<div
						className={cn(
							'grid gap-2',
							cameras.isViewOffCamera ? 'grid-cols-2' : 'grid-cols-1'
						)}
					>
						<Button
							id={LOOK_THROUGH_BUTTON_ID}
							variant="secondary"
							disabled={isLocked}
							onClick={() => void lookThrough.enter(selectedCamera.cameraId)}
						>
							<ScanEye className="size-4" />
							Look through
						</Button>
						{/* From inside the camera there is nothing to show. */}
						{cameras.isViewOffCamera && (
							<Button variant="ghost" onClick={cameras.show}>
								<Focus className="size-4" />
								Show
							</Button>
						)}
					</div>
					{cameras.isViewOffCamera && !isLocked && (
						<Button
							variant="secondary"
							className="w-full"
							onClick={async (event) => {
								const focusHeading = headingFocuser(event.currentTarget)
								if (await cameras.captureCurrentView()) focusHeading()
							}}
						>
							<Camera className="size-4" />
							Move camera to this view
						</Button>
					)}
				</div>
			)}

			{!isLookingThrough && (
				<CameraPositionControls
					cameras={cameras}
					announce={announce}
					disabled={isLocked}
				/>
			)}

			<div onPointerDownCapture={holdFov}>
				<Slider
					label="Field of view"
					min={20}
					max={120}
					step={1}
					presets={FOV_PRESETS}
					formatValue={(value) => `${Math.round(value)}°`}
					disabled={isLocked}
					// A camera without a lens of its own shows this one
					// (`resolveCameraPose`), so the slider reads the same.
					value={cameras.selectedCamera?.fov ?? DEFAULT_CAMERA_FOV}
					onValueChange={cameras.setFov}
				/>
			</div>

			{cameras.limits && (
				<DrillDownTrigger
					to="limits"
					icon={<Frame />}
					label="Limits"
					summary={describeCameraLimits(cameras.limits)}
				/>
			)}

			{cameras.motion && (
				<div className="space-y-1">
					<Toggle
						label="Auto rotate"
						checked={cameras.motion.autoRotate && !cameras.limits?.orbit}
						disabled={isLocked || !!cameras.limits?.orbit}
						description={
							cameras.limits?.orbit
								? "This camera's limits stop it partway round, so it does not turn by itself."
								: 'Visitors see the view turn slowly until they move it.'
						}
						onCheckedChange={(autoRotate) => cameras.setMotion({ autoRotate })}
					/>
					<Toggle
						label="Double-click focus"
						checked={cameras.motion.focusOnDoubleClick}
						disabled={isLocked}
						description="A double-click on the model turns around that spot; on the background, the view frames again."
						onCheckedChange={(focusOnDoubleClick) =>
							cameras.setMotion({ focusOnDoubleClick })
						}
					/>
				</div>
			)}

			<DrillDownTrigger to={CAMERA_ADVANCED_VIEW} label="Advanced" />

			<div className="grid grid-cols-2 gap-2">
				{/*
				  On the opening camera the button is aria-disabled, not disabled:
				  it turns into "Opening view" in the same commit as its own click,
				  and a disabled button drops keyboard focus to the page.
				*/}
				<Button
					variant="secondary"
					disabled={isLocked || !isOrderedCamera}
					aria-disabled={cameras.isEditingDefaultCamera || undefined}
					className="aria-disabled:cursor-default aria-disabled:opacity-50"
					onClick={() => {
						if (cameras.isEditingDefaultCamera) return
						if (cameras.moveSelectedToTop() && selectedCamera) {
							announce(
								`${cameraName(selectedCamera)} moved to the top. The scene now opens on it.`
							)
						}
					}}
				>
					<ArrowUpToLine className="size-4" />
					{cameras.isEditingDefaultCamera ? 'Opening view' : 'Move to top'}
				</Button>
				<Button
					variant="ghost"
					onClick={() => {
						cameras.removeSelected()
						onDeleted()
					}}
					disabled={isLocked || !cameras.canDeleteSelected}
				>
					<Trash2 className="size-4" />
					Delete
				</Button>
			</div>
		</>
	)
}
