import { Toggle } from '@shared/components/ui/toggle'
import { useAtom, useSetAtom } from 'jotai/react'
import { useCallback, type FC } from 'react'

import {
	shouldShowFullscreenButton,
	shouldShowInfoPopover,
	shouldShowInteractionHint
} from '../../../../../lib/domain/scene/scene-presentation'
import {
	litVisitorControlAtom,
	processAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	animationAtom,
	presentationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { DetailPanelSection } from '../../../../layout-components'
import {
	VISITOR_CONTROL_ORDER,
	VISITOR_CONTROLS
} from '../../../visitor-controls'
import { useCameraSwitcherSetting } from '../../compose-sidebar/camera-controls-settings/use-camera-switcher-setting'
import { useSceneViewReturnSetting } from '../../compose-sidebar/use-scene-view-return-setting'
import { useSidebarCoversCanvas } from '../../dynamic-sidebar'
import { PanelCaption } from '../../sidebar-section'

import type {
	ComposeTool,
	VisitorControl
} from '../../../../../types/publisher-config'

interface VisitorControlSetting {
	shown: boolean
	setShown: (shown: boolean) => void
	/** Why the switch would change nothing yet, where it would not. */
	unavailableReason?: string
}

/**
 * Each visitor control's one stored setting, read and written as its tool
 * does, so a switch here and its twin in that tool are the same switch.
 */
function useVisitorControlSettings(): Record<
	VisitorControl,
	VisitorControlSetting
> {
	const [presentation, setPresentation] = useAtom(presentationAtom)
	const [animation, setAnimation] = useAtom(animationAtom)
	const switcher = useCameraSwitcherSetting()
	const sceneViewReturn = useSceneViewReturnSetting()

	const setPresentationFlag = useCallback(
		(
			key: 'showInfoPopover' | 'showInteractionHint' | 'showFullscreenButton',
			shown: boolean
		) => setPresentation((previous) => ({ ...previous, [key]: shown })),
		[setPresentation]
	)

	return {
		info: {
			shown: shouldShowInfoPopover(presentation),
			setShown: (shown) => setPresentationFlag('showInfoPopover', shown)
		},
		hints: {
			shown: shouldShowInteractionHint(presentation),
			setShown: (shown) => setPresentationFlag('showInteractionHint', shown)
		},
		fullscreen: {
			shown: shouldShowFullscreenButton(presentation),
			setShown: (shown) => setPresentationFlag('showFullscreenButton', shown)
		},
		switcher: {
			shown: switcher.shown,
			setShown: switcher.setShown,
			unavailableReason: switcher.available
				? undefined
				: 'Shown once the scene has two cameras to switch between.'
		},
		playback: {
			shown: animation?.showControls === true,
			setShown: (showControls) =>
				setAnimation((previous) =>
					previous ? { ...previous, showControls } : previous
				),
			unavailableReason: animation?.enabled
				? undefined
				: 'Shown once the scene plays an animation.'
		},
		back: {
			shown: sceneViewReturn.shown,
			setShown: sceneViewReturn.setShown,
			unavailableReason: sceneViewReturn.available
				? undefined
				: 'Shown once a hotspot has its own camera.'
		}
	}
}

/**
 * Publish › What visitors see: every control the published viewer draws, one
 * row each, with where it sits and, where it belongs to a tool, a way there.
 *
 * While this view is open the canvas draws the visitor controls
 * (`showsVisitorChromeAtom`), and pointing at or focusing a row outlines its
 * control there (`litVisitorControlAtom`), so the list and the canvas name
 * the same thing.
 */
export const WhatVisitorsSee: FC = () => {
	const settings = useVisitorControlSettings()
	const setLit = useSetAtom(litVisitorControlAtom)
	const setProcess = useSetAtom(processAtom)
	// In the phone's sheet the canvas is out of reach, so nothing points there.
	const coversCanvas = useSidebarCoversCanvas()

	const openTool = useCallback(
		(tool: ComposeTool) => {
			setLit(null)
			setProcess((previous) => ({
				...previous,
				mode: 'compose',
				activeComposeTool: tool,
				showSidebar: true,
				showPublishPanel: false
			}))
		},
		[setLit, setProcess]
	)

	const shownNames = VISITOR_CONTROL_ORDER.filter(
		(key) => settings[key].shown && !settings[key].unavailableReason
	).map((key) => VISITOR_CONTROLS[key].label)

	return (
		<DetailPanelSection
			title="What visitors see"
			headingLevel="h4"
			collapsible={{
				value: 'visitors',
				hint: shownNames.length > 0 ? shownNames.join(' · ') : 'No controls'
			}}
			contentClassName="space-y-1"
		>
			{!coversCanvas && (
				<PanelCaption>
					The canvas shows the published viewer. Point at a row to find its
					control.
				</PanelCaption>
			)}
			{VISITOR_CONTROL_ORDER.map((key) => {
				const { label, where, home } = VISITOR_CONTROLS[key]
				const setting = settings[key]
				const light = () => setLit(key)
				const unlight = () =>
					setLit((current) => (current === key ? null : current))
				return (
					<div
						key={key}
						data-visitor-control={key}
						className="hover:bg-accent -mx-2 rounded-lg px-2 py-2 transition-colors"
						onPointerEnter={light}
						onPointerLeave={unlight}
						onFocus={light}
						onBlur={unlight}
					>
						<Toggle
							label={label}
							checked={setting.shown}
							disabled={Boolean(setting.unavailableReason)}
							onCheckedChange={setting.setShown}
							description={
								<>
									{setting.unavailableReason ?? where}
									{home && (
										<>
											{' '}
											Also in{' '}
											<button
												type="button"
												className="hover:text-foreground cursor-pointer underline underline-offset-2"
												onClick={() => openTool(home.tool)}
											>
												{home.label}
											</button>
											.
										</>
									)}
								</>
							}
						/>
					</div>
				)
			})}
		</DetailPanelSection>
	)
}
