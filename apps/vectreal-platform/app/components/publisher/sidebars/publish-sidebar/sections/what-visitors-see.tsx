import { Toggle } from '@shared/components/ui/toggle'
import { canTurn, resolveCameraConstraints } from '@vctrl/core/scene-camera'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback, useMemo, type FC } from 'react'

import {
	shouldShowFullscreenButton,
	shouldShowInfoPopover,
	shouldShowInteractionHint,
	shouldShowViewButtons
} from '../../../../../lib/domain/scene/scene-presentation'
import { litVisitorControlAtom } from '../../../../../lib/stores/publisher-config-store'
import {
	animationAtom,
	cameraAtom,
	controlsAtom,
	presentationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { InfoTooltip } from '../../../../info-tooltip'
import { DetailPanelSection } from '../../../../layout-components'
import {
	VISITOR_CONTROL_ORDER,
	VISITOR_CONTROLS
} from '../../../visitor-controls'
import { useCameraSwitcherSetting } from '../../compose-sidebar/camera-controls-settings/use-camera-switcher-setting'
import { useMaterialVariantSetting } from '../../compose-sidebar/materials-settings/use-material-variant-setting'
import { useSceneViewReturnSetting } from '../../compose-sidebar/use-scene-view-return-setting'
import { useSidebarCoversCanvas } from '../../dynamic-sidebar'
import { PanelCaption } from '../../sidebar-section'

import type { VisitorControl } from '../../../../../types/publisher-config'

interface VisitorControlSetting {
	shown: boolean
	setShown: (shown: boolean) => void
	/** Why the switch would change nothing yet, where it would not. */
	unavailableReason?: string
	/**
	 * Whether a switch saved on stays in reach to turn off while it would
	 * change nothing, rather than locked on.
	 */
	offStaysInReach?: boolean
}

/**
 * Whether the view buttons would draw anything: some camera a visitor can
 * stand on lets them zoom, or turn with room to move, read the way the viewer
 * reads its limits.
 * A scene with no saved camera is held to the scene-wide controls.
 */
function useCanZoomOrTurn(): boolean {
	const camera = useAtomValue(cameraAtom)
	const controls = useAtomValue(controlsAtom)
	return useMemo(() => {
		const cameras = camera?.cameras ?? []
		const limits = cameras.length
			? cameras.map((entry) =>
					resolveCameraConstraints(entry.constraints, controls)
				)
			: [resolveCameraConstraints(undefined, controls)]
		return limits.some((limit) => limit.zoom || canTurn(limit))
	}, [camera, controls])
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
	const variants = useMaterialVariantSetting()
	const sceneViewReturn = useSceneViewReturnSetting()
	const canZoomOrTurn = useCanZoomOrTurn()

	const setPresentationFlag = useCallback(
		(
			key:
				| 'showInfoPopover'
				| 'showInteractionHint'
				| 'showFullscreenButton'
				| 'showViewButtons',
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
		view: {
			shown: shouldShowViewButtons(presentation),
			setShown: (shown) => setPresentationFlag('showViewButtons', shown),
			unavailableReason: canZoomOrTurn
				? undefined
				: 'Shown while a camera lets visitors zoom or turn.',
			// Saved on before every camera's zoom and turning went off.
			offStaysInReach: true
		},
		variants: {
			shown: variants.pickerShown,
			setShown: variants.setPickerShown,
			unavailableReason: variants.available
				? undefined
				: 'Shown once the model has two material variants.',
			// A picker saved on a model that lost its variants is turned off here.
			offStaysInReach: true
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
 * row each, on the sidebar's shared row: its switch, and in its info tooltip
 * where it sits and which tool it also lives in.
 *
 * While this view is open the canvas draws the visitor controls
 * (`showsVisitorChromeAtom`), and pointing at or focusing a row outlines its
 * control there (`litVisitorControlAtom`), so the list and the canvas name
 * the same thing.
 */
export const WhatVisitorsSee: FC = () => {
	const settings = useVisitorControlSettings()
	const setLit = useSetAtom(litVisitorControlAtom)
	// In the phone's sheet the canvas is out of reach, so nothing points there.
	const coversCanvas = useSidebarCoversCanvas()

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
			contentClassName="space-y-3"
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
				const about = setting.unavailableReason ?? where
				return (
					// Pointing at or focusing the row outlines its control.
					<div
						key={key}
						data-visitor-control={key}
						onPointerEnter={light}
						onPointerLeave={unlight}
						onFocus={light}
						onBlur={unlight}
					>
						<Toggle
							label={label}
							info={
								<InfoTooltip
									label={`About ${label}`}
									content={home ? `${about} Also in the ${home} tool.` : about}
									className="size-3.5"
								/>
							}
							checked={setting.shown}
							disabled={
								Boolean(setting.unavailableReason) &&
								!(setting.offStaysInReach && setting.shown)
							}
							onCheckedChange={setting.setShown}
						/>
					</div>
				)
			})}
		</DetailPanelSection>
	)
}
