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
	KEYBOARD_OWNERS,
	sceneHistoryShortcut
} from '../scene-history-controls'
import { isEditableTarget } from '../sidebars/drill-down'
import { useLookThrough } from './use-look-through'

/**
 * While looking through a camera, the area outside the camera's frame is
 * dimmed, so the author sees the frame visitors get, and Esc is Cancel. The
 * tool bar says which camera, with Cancel and Done (`ToolBar`).
 *
 * Also where Look through ends without being asked: another tool, another
 * camera selected, the camera's view closed, or Preview all write the view
 * into the camera, as Done does, with a toast that can revert it
 * (`useLookThrough`).
 */
export function LookThroughFrame() {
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

	// Esc is Cancel, and so is Cmd/Ctrl+Z: what the author means by undo here
	// is putting the camera back (Redo has nothing to put back yet). Read
	// before anything else can take them (the drill-down's back, the phone's
	// tool drawer, which would end Look through by closing the tool, the
	// Publisher's undo), except in a field, where they edit the text, and in a
	// dialog, menu or popover open on top, which owns its keys.
	const isActive = !!lookThrough
	useEffect(() => {
		if (!isActive) return
		const cancel = (event: KeyboardEvent) => {
			const history = sceneHistoryShortcut(event)
			if (event.key !== 'Escape' && !history) return
			if (isEditableTarget(event.target!)) return
			if (
				event.target instanceof Element &&
				event.target.closest(
					`${KEYBOARD_OWNERS}, [data-radix-popper-content-wrapper]`
				)
			) {
				return
			}
			event.preventDefault()
			event.stopPropagation()
			if (history === 'redo') return
			void finish('cancel')
		}
		window.addEventListener('keydown', cancel, { capture: true })
		return () =>
			window.removeEventListener('keydown', cancel, { capture: true })
	}, [finish, isActive])

	if (!lookThrough || hasLeft) return null

	const framingAspect = camera?.framingAspect
	if (!framingAspect) return null

	return (
		// Sized in container units, so the frame fits the stage either way.
		<div
			aria-hidden
			data-look-through-frame
			className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
			style={{ containerType: 'size' }}
		>
			{/*
			  A light dim, so the area outside the shot reads as outside it rather
			  than as an empty scene, and a thin line at the frame's edge in the
			  colour the editor draws cameras in.
			*/}
			<div
				className="shrink-0 shadow-[0_0_0_1px_rgb(var(--orange-rgb)/0.8),0_0_0_100vmax_rgb(0_0_0/0.18)]"
				style={{
					width: `min(100cqw, ${framingAspect * 100}cqh)`,
					aspectRatio: framingAspect
				}}
			/>
		</div>
	)
}
