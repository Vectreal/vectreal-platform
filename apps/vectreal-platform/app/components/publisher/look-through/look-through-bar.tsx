import { Button } from '@shared/components/ui/button'
import { cn } from '@shared/utils'
import { useAtomValue } from 'jotai/react'
import { useEffect } from 'react'

import {
	cameraToolPathAtom,
	isPreviewModeAtom,
	openComposeToolAtom
} from '../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	lookThroughAtom,
	selectedCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import {
	PUBLISHER_BELOW_TOOL_BAR,
	PUBLISHER_BESIDE_TOOL_PANEL,
	PUBLISHER_LAYER
} from '../shell/shell-layout'
import { isEditableTarget } from '../sidebars/drill-down'
import { LOOK_THROUGH_DONE_ID, useLookThrough } from './use-look-through'

/**
 * While looking through a camera: the bar that says so, with its one way out
 * (Cancel, or Esc, and Done), and the area outside the camera's frame dimmed,
 * so the author sees the frame visitors get.
 *
 * Also where Look through ends without being asked: another tool, another
 * camera selected, the camera's view closed, or Preview all write the view
 * into the camera, as Done does, with a toast that can revert it
 * (`useLookThrough`).
 */
export function LookThroughBar() {
	const lookThrough = useAtomValue(lookThroughAtom)
	const openComposeTool = useAtomValue(openComposeToolAtom)
	const selectedCameraId = useAtomValue(selectedCameraIdAtom)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	// The camera's detail, or its Limits on top of it.
	const isCameraViewOpen = useAtomValue(cameraToolPathAtom).includes('camera')
	const camera = useAtomValue(cameraAtom).cameras?.find(
		(entry) => entry.cameraId === lookThrough?.cameraId
	)
	const { finish } = useLookThrough()

	const hasLeft =
		!!lookThrough &&
		(openComposeTool !== 'camera-controls' ||
			!isCameraViewOpen ||
			selectedCameraId !== lookThrough.cameraId ||
			isPreviewMode)
	useEffect(() => {
		if (hasLeft) void finish('implicit')
	}, [finish, hasLeft])

	// Esc is Cancel. Read before anything else can take it (the drill-down's
	// back, the phone's tool drawer, which would end Look through by closing
	// the tool), except in a field, where Esc reverts the edit, and in a menu
	// or popover open on top, which it closes.
	const isActive = !!lookThrough
	useEffect(() => {
		if (!isActive) return
		const cancel = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || isEditableTarget(event.target!)) return
			if (
				event.target instanceof Element &&
				event.target.closest('[data-radix-popper-content-wrapper]')
			) {
				return
			}
			event.preventDefault()
			event.stopPropagation()
			void finish('cancel')
		}
		window.addEventListener('keydown', cancel, { capture: true })
		return () =>
			window.removeEventListener('keydown', cancel, { capture: true })
	}, [finish, isActive])

	if (!lookThrough || hasLeft) return null

	const name = camera?.name || lookThrough.before.name || 'Unnamed camera'
	const framingAspect = camera?.framingAspect

	return (
		<>
			{framingAspect && (
				// Sized in container units, so the frame fits the stage either way.
				<div
					aria-hidden
					className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
					style={{ containerType: 'size' }}
				>
					<div
						className="shrink-0 shadow-[0_0_0_100vmax_rgb(0_0_0/0.4)]"
						style={{
							width: `min(100cqw, ${framingAspect * 100}cqh)`,
							aspectRatio: framingAspect
						}}
					/>
				</div>
			)}
			<div
				className={cn(
					'pointer-events-none absolute inset-x-0 top-0 flex justify-center px-3',
					PUBLISHER_BELOW_TOOL_BAR,
					PUBLISHER_BESIDE_TOOL_PANEL,
					PUBLISHER_LAYER.toolBar
				)}
			>
				<div
					role="region"
					aria-label="Look through"
					className="ds-overlay pointer-events-auto flex min-w-0 items-center gap-2 rounded-full py-1 pr-1 pl-4"
				>
					<p className="min-w-0 truncate text-sm font-medium">
						Looking through “{name}”
					</p>
					<Button
						variant="ghost"
						size="sm"
						className="rounded-full"
						onClick={() => void finish('cancel')}
						aria-keyshortcuts="Escape"
					>
						Cancel
					</Button>
					<Button
						id={LOOK_THROUGH_DONE_ID}
						size="sm"
						className="rounded-full"
						autoFocus
						onClick={() => void finish('done')}
					>
						Done
					</Button>
				</div>
			</div>
		</>
	)
}
