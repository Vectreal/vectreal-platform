import { useAtomValue, useSetAtom } from 'jotai/react'
import { memo, useCallback, useEffect } from 'react'

import {
	arePublisherActionsDisabledAtom,
	cameraToolOpenRequestAtom,
	cameraToolPathAtom,
	lightingToolPathAtom,
	openComposeToolAtom,
	processAtom,
	toolSidebarStateAtom
} from '../../../lib/stores/publisher-config-store'
import {
	exitHotspotCameraAtom,
	leaveHotspotCameraViewAtom,
	lookThroughAtom
} from '../../../lib/stores/scene-settings-store'
import {
	PUBLISHER_BELOW_TOOL_BAR,
	PUBLISHER_LAYER
} from '../shell/shell-layout'
import { ComposeSidebar } from './compose-sidebar'
import { getComposeToolDefinition } from './compose-sidebar/compose-tools'
import { DynamicSidebar } from './dynamic-sidebar'

interface ToolSidebarProps {
	isMobile?: boolean
}

/**
 * The open compose tool's panel. The tools themselves are chosen from the
 * `ToolBar`; this only hosts whichever one is selected, under the bar on
 * desktop and as a bottom sheet on mobile.
 */
export const ToolSidebar = memo(({ isMobile = false }: ToolSidebarProps) => {
	const { activeComposeTool, showSidebar } = useAtomValue(toolSidebarStateAtom)
	const arePublisherActionsDisabled = useAtomValue(
		arePublisherActionsDisabledAtom
	)
	const setProcessState = useSetAtom(processAtom)
	const activeToolDefinition = getComposeToolDefinition(activeComposeTool)
	// Looking through a camera takes the stage, as Preview does: the panel
	// steps aside until Done or Cancel, so nothing covers the camera's shot,
	// while the tool stays the open one.
	const isLookingThrough = useAtomValue(lookThroughAtom) !== null

	// A request to open the Camera tool on one camera belongs to the opening
	// that made it, and so do looking through a hotspot's camera there and the
	// view the tool has open (it opens on the list each time). All end once
	// the Camera tool is not the open tool, so a switch away before
	// its panel mounts cannot leave them for later: a hotspot camera left
	// active would move the view with every marker placed in the Hotspot tool.
	const setCameraToolOpenRequest = useSetAtom(cameraToolOpenRequestAtom)
	const setCameraToolPath = useSetAtom(cameraToolPathAtom)
	const exitHotspotCamera = useSetAtom(exitHotspotCameraAtom)
	const leaveHotspotCameraView = useSetAtom(leaveHotspotCameraViewAtom)
	const isCameraToolOpen =
		useAtomValue(openComposeToolAtom) === 'camera-controls'
	useEffect(() => {
		if (isCameraToolOpen) return
		setCameraToolOpenRequest(null)
		setCameraToolPath([])
		exitHotspotCamera()
		leaveHotspotCameraView()
	}, [
		exitHotspotCamera,
		isCameraToolOpen,
		leaveHotspotCameraView,
		setCameraToolOpenRequest,
		setCameraToolPath
	])

	// The Lighting tool's open view ends with it too, so it opens on its root.
	const setLightingToolPath = useSetAtom(lightingToolPathAtom)
	const isLightingToolOpen = useAtomValue(openComposeToolAtom) === 'lighting'
	useEffect(() => {
		if (!isLightingToolOpen) setLightingToolPath([])
	}, [isLightingToolOpen, setLightingToolPath])

	const handleOpenChange = useCallback(
		(open: boolean) => {
			if (arePublisherActionsDisabled) {
				return
			}

			setProcessState((prev) =>
				prev.showSidebar === open ? prev : { ...prev, showSidebar: open }
			)
		},
		[arePublisherActionsDisabled, setProcessState]
	)

	return (
		<DynamicSidebar
			open={showSidebar && !isLookingThrough}
			onOpenChange={handleOpenChange}
			isMobile={isMobile}
			direction="left"
			title={activeToolDefinition.label}
			description={activeToolDefinition.description}
			showDesktopHeader={true}
			zIndexClassName={PUBLISHER_LAYER.sidebar}
			containerClassName={PUBLISHER_BELOW_TOOL_BAR}
			className={isMobile ? undefined : 'w-[21rem]'}
		>
			<div className="no-scrollbar min-h-0 flex-1 scroll-pt-8 overflow-auto overflow-x-clip">
				{/*
				  The padding sits inside the scroller, as in the Publish sidebar:
				  on the scroller itself it would hold a drill-down's sticky back
				  link 1rem below the top, with rows showing above it. The link
				  rises by this 1rem top padding to sit snug under the header, so a
				  different top padding sets `--drill-down-inset-top`. `scroll-pt-8`
				  keeps a focused control clear of that link, and `overflow-x-clip`
				  holds the full-width link inside while a view slides.
				*/}
				<div className="px-4 py-4">
					<ComposeSidebar activeTool={activeComposeTool} />
				</div>
			</div>
		</DynamicSidebar>
	)
})

ToolSidebar.displayName = 'ToolSidebar'
