import { useIsMobile } from '@shared/components/hooks/use-mobile'
import { cn } from '@shared/utils'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom, useAtomValue, useStore } from 'jotai/react'
import { useCallback, useEffect } from 'react'
import { Box3 } from 'three'

import {
	isPreviewModeAtom,
	phoneFrameAtom,
	showPublishPanelAtom,
	toolSidebarStateAtom
} from '../../../lib/stores/publisher-config-store'
import { optimizationModalAtom } from '../../../lib/stores/scene-optimization-store'
import { PUBLISHER_BESIDE_TOOL_PANEL } from './shell-layout'

import type { KeptFraming } from '../sidebars/compose-sidebar/camera-controls-settings/camera-state'
import type { CSSProperties, ReactNode } from 'react'

/**
 * The shape the phone frame shows the stage at: width over height of a
 * current phone held upright, 9:19.5.
 */
export const PHONE_FRAME_ASPECT = 9 / 19.5

/**
 * The narrowest the frame gets. The surfaces it keeps clear of can take more
 * than the stage's width (the Optimize drawer and the publish panel open
 * together, on a small desktop), and the free space would size the frame, and
 * the canvas in it, to nothing. Below this it lies partly under them instead.
 * Only a lack of width raises it: the stage's height still caps the frame, so
 * a short window never cuts off its bottom.
 */
export const PHONE_FRAME_MIN_WIDTH = '12rem'

/**
 * Whether the stage shows the phone frame (`phoneFrameAtom`), and what the
 * stage needs to hold it.
 *
 * From `md` up, where the tool bar offers it: a phone's stage already is one.
 * The frame is centered in the stage the floating surfaces leave free: below
 * the tool bar, beside an open tool panel or the Optimize drawer, and left of
 * the publish card's column (`w-60` and its insets), which stands beside the
 * publish panel while that is open and leaves in Preview. So nothing covers
 * the frame and the viewer's controls need no inset.
 *
 * `insetClassName` is the stage's left and right padding alone, for a label
 * centered on the stage (absolute, so the padding does not reach it) to
 * center on the frame instead.
 */
export function usePhoneFrameStage(): {
	isPhoneFrame: boolean
	stageClassName?: string
	stageStyle?: CSSProperties
	insetClassName?: string
} {
	const isMobile = useIsMobile()
	const [isOn, setPhoneFrame] = useAtom(phoneFrameAtom)
	// Below `md` the stage is a phone's, and the tool bar no longer offers the
	// frame: it goes off rather than waiting to come back, so what it means
	// (`usePhoneFrameFraming`) never outlives the frame on screen.
	useEffect(() => {
		if (isMobile && isOn) setPhoneFrame(false)
	}, [isMobile, isOn, setPhoneFrame])
	const { showSidebar } = useAtomValue(toolSidebarStateAtom)
	const showPublishPanel = useAtomValue(showPublishPanelAtom)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	const isOptimizing = useAtomValue(optimizationModalAtom).isOpen

	if (!isOn || isMobile) return { isPhoneFrame: false }
	// From `md`, as the frame is, so a label's own panel inset at `md` gives
	// way to these (`cn` keeps the last of two at one breakpoint).
	const insetClassName = cn(
		// The drawer is 34rem inside its 1rem inset, then the 12px gap.
		isOptimizing
			? 'md:pl-[35.75rem]'
			: showSidebar
				? PUBLISHER_BESIDE_TOOL_PANEL
				: 'md:pl-3',
		isPreviewMode
			? 'md:pr-3'
			: showPublishPanel
				? 'md:pr-[calc(var(--container-detail-panel)+17.5rem)]'
				: 'md:pr-66'
	)
	return {
		isPhoneFrame: true,
		// Below the tool bar: its inset, its height and the gap (70px).
		stageClassName: cn('pt-17.5 pb-3', insetClassName),
		// The frame is sized in the stage's container units.
		stageStyle: { containerType: 'size' },
		insetClassName
	}
}

/**
 * What a capture into a camera keeps while the phone frame is on: the
 * camera's own framing (`applySnapshotToCamera`), so the phone frame checks
 * how each camera fits a phone and never redefines it. Null otherwise. On a
 * phone, where the stage is the phone an author frames for, the frame is
 * never on (`usePhoneFrameStage`). Read when the capture is made, with the
 * model's bounds as they stand then.
 */
export function usePhoneFrameFraming(): () => null | KeptFraming {
	const store = useStore()
	const { file } = useModelContext()
	const model = file?.model ?? null
	return useCallback(() => {
		if (!store.get(phoneFrameAtom)) return null
		if (!model) return {}
		model.updateWorldMatrix(true, true)
		return { modelBounds: new Box3().setFromObject(model) }
	}, [model, store])
}

/**
 * The viewer's box on the stage. Always rendered, so the frame turning on or
 * off never remounts the viewer.
 *
 * In the phone frame it takes the phone's shape and the canvas really renders
 * at it, so each camera fits it as it does on a phone. The stage around it is
 * dimmed, as Look through dims outside a camera's frame.
 */
export function PhoneFrame({
	active,
	children
}: {
	active: boolean
	children: ReactNode
}) {
	return (
		<div
			data-phone-frame={active || undefined}
			className={cn(
				'relative flex',
				active
					? 'm-auto shrink-0 shadow-[0_0_0_100vmax_rgb(0_0_0/0.18)]'
					: 'h-full w-full'
			)}
			style={
				active
					? {
							width: `min(max(${PHONE_FRAME_MIN_WIDTH}, 100cqw), ${PHONE_FRAME_ASPECT * 100}cqh)`,
							aspectRatio: PHONE_FRAME_ASPECT
						}
					: undefined
			}
		>
			{children}
		</div>
	)
}
