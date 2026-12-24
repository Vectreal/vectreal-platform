import { ActiveIndicator } from '@shared/components/ui/active-indicator'
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { cn } from '@shared/utils'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { ExternalLink, Eye, EyeOff, Smartphone } from 'lucide-react'
import { memo, useCallback, useId } from 'react'
import { useParams } from 'react-router'

import { buildInternalPreviewPath } from '../../../lib/domain/embed/embed-snippet'
import { duration, ease } from '../../../lib/motion/motion-tokens'
import {
	currentLocationAtom,
	isPreviewModeAtom,
	lastSavedSceneIdAtom,
	openComposeToolAtom,
	phoneFrameAtom,
	processAtom
} from '../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	lookThroughAtom
} from '../../../lib/stores/scene-settings-store'
import {
	LOOK_THROUGH_DONE_ID,
	useLookThrough
} from '../look-through/use-look-through'
import { useAvailableComposeTools } from '../sidebars/compose-sidebar/use-available-compose-tools'
import { PUBLISHER_EDGE_INSET, PUBLISHER_LAYER } from './shell-layout'
import { usePreviewToggle } from './use-preview-toggle'

import type { ComposeTool } from '../../../types/publisher-config'

const TOOLS_TRANSITION = { duration: duration.base, ease: ease.out }

const triggerClassName =
	'shell-focus inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-4 [&_svg]:shrink-0'
const restingClassName =
	'text-muted-foreground hover:text-foreground hover:bg-foreground/5'
const activeClassName = 'bg-foreground text-background'

/** The Preview toggle, which a control that enters preview hands focus to. */
export const PREVIEW_TOGGLE_ID = 'publisher-preview-toggle'

/**
 * The publisher's tools, as one labelled row floating over the top-left of the
 * stage.
 *
 * It replaces a column of unlabelled icons that pushed every sidebar right by
 * its own width, was hidden on phones (so phones had no tools at all), and
 * could not hold preview mode, which only the Camera tool could enter. The
 * sidebar now opens at the stage's left edge, under this row.
 *
 * In preview the tools leave and the Preview trigger stays where it was as the
 * way out, so there is one place to enter and leave and nothing else on the
 * canvas. Looking through a camera works the same way: the row says which
 * camera, and Cancel and Done are its way out, in the same place and the
 * same trigger styles, Done as the active one.
 */
export const ToolBar = memo(() => {
	const openComposeTool = useAtomValue(openComposeToolAtom)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	const [isPhoneFrame, setPhoneFrame] = useAtom(phoneFrameAtom)
	const lookThrough = useAtomValue(lookThroughAtom)
	const lookedThrough = useAtomValue(cameraAtom).cameras?.find(
		(entry) => entry.cameraId === lookThrough?.cameraId
	)
	const { finish: finishLookThrough } = useLookThrough()
	const { enterPreview, exitPreview } = usePreviewToggle()
	const setProcessState = useSetAtom(processAtom)
	const prefersReducedMotion = useReducedMotion()
	const activeToolIndicatorId = useId()
	const tools = useAvailableComposeTools()

	const routeParams = useParams()
	const { projectId } = useAtomValue(currentLocationAtom)
	const lastSavedSceneId = useAtomValue(lastSavedSceneIdAtom)
	// The route param lags a first save, so fall back to the just-saved id.
	// Without both ids there is no scene on disk to open, hence the disabled state.
	const savedSceneId = routeParams.sceneId ?? lastSavedSceneId ?? null
	const fullPreviewHref =
		projectId && savedSceneId
			? buildInternalPreviewPath({ projectId, sceneId: savedSceneId })
			: null

	const handleToolSelect = useCallback(
		(tool: ComposeTool) => {
			setProcessState((prev) => ({
				...prev,
				mode: 'compose',
				activeComposeTool: tool,
				showSidebar:
					prev.mode === 'compose' && prev.activeComposeTool === tool
						? !prev.showSidebar
						: true,
				showPublishPanel: false
			}))
		},
		[setProcessState]
	)

	return (
		<div
			role="toolbar"
			aria-label="Publisher tools"
			className={cn(
				'shell-panel no-scrollbar absolute top-0 left-0 flex max-w-[calc(100%-1.5rem)] items-center gap-1 overflow-x-auto p-1',
				PUBLISHER_EDGE_INSET,
				PUBLISHER_LAYER.toolBar
			)}
		>
			<AnimatePresence initial={false}>
				{!isPreviewMode && !lookThrough && (
					<motion.div
						key="tools"
						initial={{ opacity: 0, width: 0 }}
						animate={{ opacity: 1, width: 'auto' }}
						exit={{ opacity: 0, width: 0 }}
						transition={
							prefersReducedMotion ? { duration: 0 } : TOOLS_TRANSITION
						}
						// Clipped so the tools can collapse to nothing, and padded by the
						// focus ring's reach (2px offset, 2px ring) with the margin taken
						// back, so the clip does not cut a focused trigger's ring.
						className="-m-1 flex shrink-0 items-center gap-1 overflow-hidden p-1"
					>
						{tools.map(({ value, icon: Icon, shortLabel }) => {
							const isActive = value === openComposeTool
							return (
								<button
									key={value}
									type="button"
									aria-pressed={isActive}
									onClick={() => handleToolSelect(value)}
									className={cn(
										triggerClassName,
										'relative isolate',
										isActive ? 'text-background' : restingClassName
									)}
								>
									{isActive && (
										<ActiveIndicator layoutId={activeToolIndicatorId} />
									)}
									<Icon aria-hidden />
									{shortLabel}
								</button>
							)
						})}
						<span aria-hidden className="ds-divider mx-1 h-5 w-px shrink-0" />
					</motion.div>
				)}
			</AnimatePresence>

			{lookThrough ? (
				<>
					<p className="min-w-0 truncate px-3 text-sm font-medium">
						Looking through “
						{lookedThrough?.name || lookThrough.before.name || 'Unnamed camera'}
						”
					</p>
					<button
						type="button"
						aria-keyshortcuts="Escape Meta+Z Control+Z"
						onClick={() => void finishLookThrough('cancel')}
						className={cn(triggerClassName, restingClassName)}
					>
						Cancel
					</button>
					<button
						id={LOOK_THROUGH_DONE_ID}
						type="button"
						autoFocus
						onClick={() => void finishLookThrough('done')}
						className={cn(triggerClassName, activeClassName)}
					>
						Done
					</button>
				</>
			) : (
				<>
					<button
						id={PREVIEW_TOGGLE_ID}
						type="button"
						aria-pressed={isPreviewMode}
						onClick={() => {
							if (isPreviewMode) exitPreview()
							else void enterPreview()
						}}
						className={cn(
							triggerClassName,
							isPreviewMode ? activeClassName : restingClassName
						)}
					>
						{isPreviewMode ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
						{isPreviewMode ? 'Exit preview' : 'Preview'}
					</button>

					{/*
					  Beside Preview, in editing and in Preview: both are where an
					  author checks what visitors get. Not on a phone, whose stage
					  already is one.
					*/}
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								aria-pressed={isPhoneFrame}
								aria-label="Phone frame"
								onClick={() => setPhoneFrame(!isPhoneFrame)}
								className={cn(
									triggerClassName,
									isPhoneFrame ? activeClassName : restingClassName,
									'px-2.5 max-md:hidden'
								)}
							>
								<Smartphone aria-hidden />
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							Show the stage at a phone's shape
						</TooltipContent>
					</Tooltip>

					<Tooltip>
						<TooltipTrigger asChild>
							{fullPreviewHref ? (
								<a
									href={fullPreviewHref}
									target="_blank"
									rel="noreferrer"
									aria-label="Open full preview in a new tab"
									className={cn(triggerClassName, restingClassName, 'px-2.5')}
								>
									<ExternalLink aria-hidden />
								</a>
							) : (
								// `aria-disabled` rather than `disabled`: a disabled button takes no
								// pointer events or focus, so its tooltip could never explain why.
								<button
									type="button"
									aria-disabled="true"
									aria-label="Open full preview"
									onClick={(event) => event.preventDefault()}
									className={cn(
										triggerClassName,
										'text-muted-foreground/50 cursor-not-allowed px-2.5'
									)}
								>
									<ExternalLink aria-hidden />
								</button>
							)}
						</TooltipTrigger>
						<TooltipContent side="bottom">
							{fullPreviewHref ? 'Open full preview' : 'Save this scene first.'}
						</TooltipContent>
					</Tooltip>
				</>
			)}
		</div>
	)
})

ToolBar.displayName = 'ToolBar'
