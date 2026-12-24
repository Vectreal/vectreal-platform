import { Button } from '@shared/components/ui/button'
import { ProgressRing } from '@shared/components/ui/progress-ring'
import { cn, formatFileSize } from '@shared/utils'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAtomValue, useSetAtom } from 'jotai/react'
import {
	Box,
	Check,
	Contrast,
	ChevronDown,
	CircleAlert,
	CloudCheck,
	CloudUpload,
	File as FileIcon,
	Grid2x2,
	Globe,
	History,
	Image as ImageIcon,
	Layers,
	Lightbulb,
	Package,
	RotateCw,
	SlidersHorizontal,
	X
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import {
	isProgressFinished as isFinished,
	isSaveInFlight,
	saveStepStatus,
	summarizeSaveProgress
} from '../../../lib/domain/scene/client/scene-save-progress'
import { duration, ease } from '../../../lib/motion/motion-tokens'
import {
	isPreviewModeAtom,
	sceneMetaAtom
} from '../../../lib/stores/publisher-config-store'
import {
	dismissSavePanelAtom,
	savePanelAtom
} from '../../../lib/stores/save-progress-store'
import { LimitNotice } from '../../upgrade/limit-notice'

import type {
	PublishStep,
	PublishStepKey,
	SaveFileGroup,
	SaveGroupSummary,
	SavePanelFile,
	SavePanelState
} from '../../../lib/domain/scene/client/scene-save-progress'
import type { FC, FocusEvent, ReactNode } from 'react'

/** How long a finished save stays on screen while the panel is collapsed. */
const HIDE_AFTER_SAVED_MS = 4000

const STATE_CHANGE = { duration: duration.base, ease: ease.out }

/**
 * Every change in the panel is a change of state, so every one moves, and
 * none moves with reduced motion.
 */
const useStateChange = () =>
	useReducedMotion() ? { duration: 0 } : STATE_CHANGE

const GROUP_META: Record<SaveFileGroup, { label: string; icon: ReactNode }> = {
	model: { label: 'Model', icon: <Box /> },
	original: { label: 'Original', icon: <History /> },
	preview: { label: 'Preview', icon: <ImageIcon /> }
}

const STEP_META: Record<PublishStepKey, { label: string; icon: ReactNode }> = {
	export: { label: 'Preparing the published file', icon: <Package /> },
	uvs: { label: 'Preparing the model', icon: <Grid2x2 /> },
	occlusion: { label: 'Drawing the depth', icon: <Contrast /> },
	lights: { label: 'Drawing the environment lights', icon: <Lightbulb /> },
	textures: { label: 'Compressing textures for the GPU', icon: <Layers /> },
	upload: { label: 'Uploading the published file', icon: <CloudUpload /> },
	commit: { label: 'Publishing', icon: <Globe /> }
}

/** Opens and closes by height, so the panel grows rather than jumps. */
const Reveal: FC<{
	show: boolean
	id?: string
	className?: string
	children: ReactNode
}> = ({ show, id, className, children }) => {
	const transition = useStateChange()
	return (
		<AnimatePresence initial={false}>
			{show && (
				<motion.div
					key="reveal"
					id={id}
					initial={{ height: 0, opacity: 0 }}
					animate={{ height: 'auto', opacity: 1 }}
					exit={{ height: 0, opacity: 0 }}
					transition={transition}
					className={cn('overflow-hidden', className)}
				>
					{children}
				</motion.div>
			)}
		</AnimatePresence>
	)
}

/**
 * Turns one mark into the next in place: the ring settles into a check
 * rather than being swapped for one. Both sit in one grid cell while they
 * cross, so nothing around them moves.
 */
const MarkSwap: FC<{
	mark: string
	className?: string
	children: ReactNode
}> = ({ mark, className, children }) => {
	const transition = useStateChange()
	return (
		<span className={cn('grid shrink-0 place-items-center', className)}>
			<AnimatePresence initial={false}>
				<motion.span
					key={mark}
					initial={{ opacity: 0, scale: 0.6 }}
					animate={{ opacity: 1, scale: 1 }}
					exit={{ opacity: 0, scale: 0.6 }}
					transition={transition}
					className="col-start-1 row-start-1 grid place-items-center"
				>
					{children}
				</motion.span>
			</AnimatePresence>
		</span>
	)
}

const DoneMark = () => (
	<Check
		aria-hidden
		className="size-4 text-emerald-500 dark:text-emerald-400"
	/>
)

const FailedMark = () => (
	<CircleAlert aria-hidden className="text-destructive size-4" />
)

/** The mark at the end of a row: a ring while it moves, then how it ended. */
const StateMark: FC<{
	state: SaveGroupSummary['state'] | SavePanelFile['state']
	percent: number
}> = ({ state, percent }) => {
	const mark =
		state === 'done' || state === 'reused' || state === 'failed'
			? state
			: 'progress'
	return (
		<MarkSwap mark={mark} className="size-4">
			{mark === 'done' ? (
				<DoneMark />
			) : mark === 'reused' ? (
				<CloudCheck aria-hidden className="text-muted-foreground size-4" />
			) : mark === 'failed' ? (
				<FailedMark />
			) : (
				<ProgressRing
					value={percent}
					className={cn(
						'size-4',
						state === 'waiting' ? 'text-muted-foreground' : 'text-orange'
					)}
				/>
			)}
		</MarkSwap>
	)
}

const percentOf = (sent: number, bytes: number) =>
	bytes > 0 ? (sent / bytes) * 100 : 0

const FileRow: FC<{ file: SavePanelFile }> = ({ file }) => (
	<li className="flex items-center gap-2 py-1">
		{file.previewUrl ? (
			<img
				src={file.previewUrl}
				alt=""
				className="size-7 shrink-0 rounded-md object-cover"
			/>
		) : (
			<span className="bg-shell-surface-soft text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md">
				<FileIcon aria-hidden className="size-3.5" />
			</span>
		)}
		<span className="min-w-0 flex-1">
			<span className="block truncate text-xs">{file.name}</span>
			<span className="text-muted-foreground block text-[11px] tabular-nums">
				{file.state === 'reused'
					? 'Already saved'
					: file.state === 'failed'
						? "Couldn't upload"
						: file.state === 'uploading'
							? `${formatFileSize(file.sent)} of ${formatFileSize(file.bytes)}`
							: formatFileSize(file.bytes)}
			</span>
		</span>
		<StateMark state={file.state} percent={percentOf(file.sent, file.bytes)} />
	</li>
)

const describeGroup = (group: SaveGroupSummary) => {
	const settled = group.files.filter(
		(file) => file.state === 'done' || file.state === 'reused'
	).length
	if (group.reused === group.files.length) return 'Already saved'
	return `${settled} of ${group.files.length} · ${formatFileSize(group.bytes)}`
}

const GroupRow: FC<{
	group: SaveGroupSummary
	isOpen: boolean
	onToggle: () => void
}> = ({ group, isOpen, onToggle }) => {
	const filesId = useId()
	const { label, icon } = GROUP_META[group.group]

	return (
		<>
			<button
				type="button"
				onClick={onToggle}
				aria-expanded={isOpen}
				aria-controls={filesId}
				className="shell-focus ds-field-interactive flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left"
			>
				<span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
				<span className="min-w-0 flex-1">
					<span className="block text-sm">{label}</span>
					<span className="text-muted-foreground block text-[11px] tabular-nums">
						{describeGroup(group)}
					</span>
				</span>
				<StateMark
					state={group.state}
					percent={percentOf(group.sent, group.bytes)}
				/>
			</button>
			<Reveal show={isOpen} id={filesId}>
				<ul className="max-h-48 overflow-y-auto pr-1 pl-8">
					{group.files.map((file) => (
						<FileRow key={file.key} file={file} />
					))}
				</ul>
			</Reveal>
		</>
	)
}

/** The settings are committed last, in one step, once every file is stored. */
const SettingsRow: FC<{ status: SavePanelState['status'] }> = ({ status }) => (
	<div className="flex items-center gap-2 px-2 py-1.5">
		<SlidersHorizontal aria-hidden className="text-muted-foreground size-4" />
		<span className="min-w-0 flex-1">
			<span className="block text-sm">Scene settings</span>
			<span className="text-muted-foreground block text-[11px]">
				{isFinished(status)
					? 'Saved'
					: status === 'committing'
						? 'Saving'
						: status === 'failed'
							? 'Not saved'
							: 'Saved last'}
			</span>
		</span>
		<MarkSwap mark={isFinished(status) ? 'done' : status} className="size-4">
			{isFinished(status) ? (
				<DoneMark />
			) : status === 'committing' ? (
				<ProgressRing value={null} className="text-orange size-4" />
			) : status === 'failed' ? (
				<FailedMark />
			) : (
				<ProgressRing value={0} className="text-muted-foreground size-4" />
			)}
		</MarkSwap>
	</div>
)

/** How far a running step has come, in its own unit. */
const describeRunningStep = (step: PublishStep) =>
	step.total === 0
		? 'Working'
		: step.key === 'upload'
			? `${formatFileSize(step.done)} of ${formatFileSize(step.total)}`
			: step.key === 'occlusion' || step.key === 'lights'
				? `${Math.round((step.done / step.total) * 100)}%`
				: `${step.done} of ${step.total}`

const PublishStepRow: FC<{ step: PublishStep }> = ({ step }) => {
	const { label, icon } = STEP_META[step.key]
	return (
		<div className="flex items-center gap-2 px-2 py-1.5">
			<span className="text-muted-foreground [&_svg]:size-4" aria-hidden>
				{icon}
			</span>
			<span className="min-w-0 flex-1">
				<span className="block text-sm">{label}</span>
				<span className="text-muted-foreground block text-[11px] tabular-nums">
					{step.state === 'done'
						? 'Done'
						: step.state === 'failed'
							? "Didn't complete"
							: step.state === 'active'
								? describeRunningStep(step)
								: 'Waiting'}
				</span>
			</span>
			<StateMark
				state={step.state}
				percent={step.total > 0 ? (step.done / step.total) * 100 : 0}
			/>
		</div>
	)
}

const headline = (
	state: SavePanelState,
	sceneName: string,
	activeStep: PublishStep | null
) => {
	switch (state.status) {
		case 'preparing':
			return 'Preparing scene'
		case 'uploading':
			return `Saving ${sceneName || 'scene'}`
		case 'committing':
			return 'Saving settings'
		case 'publishing':
			return activeStep ? STEP_META[activeStep.key].label : 'Publishing'
		case 'saved':
			return 'Saved'
		case 'unchanged':
			return 'Already up to date'
		case 'published':
			return 'Published'
		case 'failed':
			return state.publish ? "Publish didn't complete" : "Save didn't complete"
	}
}

interface SaveProgressLineProps {
	state: SavePanelState
	className?: string
}

/**
 * The run in one line: a ring that settles into how it ended, what is
 * happening, and how far it has come. The floating panel's header, and the
 * publish panel's footer while that panel is open and the floating one
 * stands down.
 */
export const SaveProgressLine: FC<SaveProgressLineProps> = ({
	state,
	className
}) => {
	const { name: sceneName } = useAtomValue(sceneMetaAtom)
	const transition = useStateChange()
	const summary = summarizeSaveProgress(state)
	const title = headline(state, sceneName, summary.activeStep)

	return (
		<span className={cn('flex min-w-0 flex-1 items-center gap-2', className)}>
			<MarkSwap
				mark={
					state.status === 'failed'
						? 'failed'
						: isFinished(state.status)
							? 'done'
							: 'progress'
				}
				className="size-5"
			>
				{state.status === 'failed' ? (
					<FailedMark />
				) : isFinished(state.status) ? (
					<DoneMark />
				) : (
					<span
						role="progressbar"
						aria-label={state.publish ? 'Published so far' : 'Saved so far'}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={
							state.status === 'preparing' || summary.percent === null
								? undefined
								: Math.round(summary.percent)
						}
					>
						<ProgressRing
							value={state.status === 'preparing' ? null : summary.percent}
							className="text-orange"
						/>
					</span>
				)}
			</MarkSwap>
			<span className="grid min-w-0 flex-1">
				<AnimatePresence initial={false}>
					<motion.span
						key={title}
						initial={{ opacity: 0, y: 4 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -4 }}
						transition={transition}
						aria-hidden
						className="col-start-1 row-start-1 truncate text-sm font-medium"
					>
						{title}
					</motion.span>
				</AnimatePresence>
				<span className="text-muted-foreground truncate text-[11px] tabular-nums">
					{state.status === 'failed'
						? // A limit's notice says it in full, just below.
							state.limit
							? null
							: state.message
						: state.status === 'preparing'
							? 'Exporting the model and its preview'
							: summary.activeStep
								? describeRunningStep(summary.activeStep)
								: state.status === 'published'
									? 'Live for every embed'
									: isFinished(state.status)
										? formatFileSize(summary.bytes)
										: `${formatFileSize(summary.sent)} of ${formatFileSize(summary.bytes)}`}
				</span>
			</span>
		</span>
	)
}

interface SaveProgressPanelProps {
	/** Runs the same save again. Files already stored come back as saved. */
	onRetry: () => void
	/**
	 * Publishes the open scene again, with its options as they are now. Left
	 * out while the failed publish was another scene's, which has no Retry.
	 */
	onRetryPublish?: () => void
	/**
	 * While the publish panel is open its footer shows the run, so the floating
	 * panel stands down. It stays mounted: it owns the announcement, the
	 * auto-hide and freeing the previews on leaving.
	 */
	docked?: boolean
}

/**
 * What Save is doing, as a small summary beside the publish card.
 *
 * Collapsed it is one line: a ring, what is happening, and how much has been
 * sent. Expanded it groups the save by what it stores (the model's files, the
 * preview images, the settings committed last), and a group opens to list its
 * files with the same thumbnails the dashboard shows for them. The canvas stays
 * the focus; this is there to watch, not to manage.
 */
export const SaveProgressPanel: FC<SaveProgressPanelProps> = ({
	onRetry,
	onRetryPublish,
	docked = false
}) => {
	const state = useAtomValue(savePanelAtom)
	const dismiss = useSetAtom(dismissSavePanelAtom)
	const { name: sceneName } = useAtomValue(sceneMetaAtom)
	const transition = useStateChange()
	const [isExpanded, setIsExpanded] = useState(false)
	const [openGroup, setOpenGroup] = useState<SaveFileGroup | null>(null)
	const [isHovered, setIsHovered] = useState(false)
	const [hasFocus, setHasFocus] = useState(false)
	const contentId = useId()
	const toggleRef = useRef<HTMLButtonElement>(null)
	/** Where focus came from, so closing the panel hands it back. */
	const returnFocusRef = useRef<HTMLElement | null>(null)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)

	const status = state?.status

	// A finished save leaves on its own unless the reader is looking at it:
	// opened, pointed at, or holding focus inside it.
	const isHeld = isExpanded || isHovered || hasFocus

	// Unmounting the section fires no pointerleave or blur, so standing down
	// lets go of whatever held it, and it comes back collapsed.
	useEffect(() => {
		if (!docked) return
		setIsExpanded(false)
		setIsHovered(false)
		setHasFocus(false)
	}, [docked])
	useEffect(() => {
		if (!status || !isFinished(status) || isHeld) return
		const timer = setTimeout(dismiss, HIDE_AFTER_SAVED_MS)
		return () => clearTimeout(timer)
	}, [status, isHeld, dismiss])

	// The previews are object URLs; leaving the publisher must free them.
	useEffect(() => dismiss, [dismiss])

	const summary = state ? summarizeSaveProgress(state) : null
	const isRunning = isSaveInFlight(state)

	// Each save or publish opens collapsed, whatever the last one was left as.
	// Keyed on starting to run, since a publish with nothing to save never
	// passes through `preparing`.
	const wasRunningRef = useRef(false)
	useEffect(() => {
		if (isRunning && !wasRunningRef.current) {
			setIsExpanded(false)
			setOpenGroup(null)
		}
		wasRunningRef.current = isRunning
	}, [isRunning])
	const title =
		state && summary ? headline(state, sceneName, summary.activeStep) : ''

	// Only keyboard focus holds the panel open: a click leaves focus on the
	// button it pressed, which would otherwise pin a finished save on screen.
	// `:focus-visible` is the browser's own answer to "was that the keyboard".
	const handleFocus = (event: FocusEvent<HTMLElement>) => {
		const from = event.relatedTarget
		if (!event.currentTarget.contains(from)) {
			returnFocusRef.current = from instanceof HTMLElement ? from : null
		}
		setHasFocus(
			event.target instanceof Element && event.target.matches(':focus-visible')
		)
	}
	const handleBlur = (event: FocusEvent<HTMLElement>) => {
		if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false)
	}
	const close = () => {
		const target = returnFocusRef.current
		setHasFocus(false)
		setIsHovered(false)
		dismiss()
		if (target?.isConnected) target.focus()
	}
	// Retry leaves once the save restarts, so keyboard focus moves to the
	// toggle first.
	const retry = () => {
		if (hasFocus) toggleRef.current?.focus()
		if (state?.publish) onRetryPublish?.()
		else onRetry()
	}

	return (
		<>
			{/* Mounted for the publisher's lifetime, so the first headline is announced too; only the headline is, since the byte count changes every tick. */}
			<span aria-live="polite" className="sr-only">
				{state && !isPreviewMode ? title : ''}
			</span>
			<AnimatePresence>
				{state && summary && !isPreviewMode && !docked && (
					<motion.section
						key="save-progress"
						aria-label={state.publish ? 'Publish progress' : 'Save progress'}
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: 8 }}
						transition={transition}
						onFocus={handleFocus}
						onBlur={handleBlur}
						onPointerEnter={() => setIsHovered(true)}
						onPointerLeave={() => setIsHovered(false)}
						className="shell-panel pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden p-2"
					>
						<div className="flex items-center gap-2 px-1">
							<SaveProgressLine state={state} />
							<button
								ref={toggleRef}
								type="button"
								onClick={() => setIsExpanded((expanded) => !expanded)}
								aria-expanded={isExpanded}
								aria-controls={contentId}
								aria-label={
									isExpanded ? 'Hide save details' : 'Show save details'
								}
								className="shell-focus ds-field-interactive text-muted-foreground flex size-7 items-center justify-center rounded-md"
							>
								<motion.span
									animate={{ rotate: isExpanded ? 0 : 180 }}
									transition={transition}
									className="grid place-items-center"
								>
									<ChevronDown aria-hidden className="size-4" />
								</motion.span>
							</button>
							<AnimatePresence initial={false}>
								{!isRunning && (
									<motion.button
										key="close"
										type="button"
										onClick={close}
										aria-label="Close"
										initial={{ opacity: 0, width: 0 }}
										animate={{ opacity: 1, width: 28 }}
										exit={{ opacity: 0, width: 0 }}
										transition={transition}
										className="shell-focus ds-field-interactive text-muted-foreground flex h-7 items-center justify-center overflow-hidden rounded-md"
									>
										<X aria-hidden className="size-4 shrink-0" />
									</motion.button>
								)}
							</AnimatePresence>
						</div>

						<Reveal
							show={isExpanded}
							id={contentId}
							className="flex min-h-0 flex-col"
						>
							{/* Scrolls inside the panel, so the header stays reachable on a short stage. */}
							<ul className="mt-2 min-h-0 space-y-0.5 overflow-y-auto">
								<AnimatePresence initial={false}>
									{summary.groups.map((group) => (
										<motion.li
											key={group.group}
											initial={{ height: 0, opacity: 0 }}
											animate={{ height: 'auto', opacity: 1 }}
											exit={{ height: 0, opacity: 0 }}
											transition={transition}
											className="overflow-hidden"
										>
											<GroupRow
												group={group}
												isOpen={openGroup === group.group}
												onToggle={() =>
													setOpenGroup((open) =>
														open === group.group ? null : group.group
													)
												}
											/>
										</motion.li>
									))}
								</AnimatePresence>
								{/* A publish with nothing to save stores no settings. */}
								{(!state.publish || state.files.length > 0) && (
									<li>
										<SettingsRow status={saveStepStatus(state)} />
									</li>
								)}
								{state.publish?.steps.map((step) => (
									<li key={step.key}>
										<PublishStepRow step={step} />
									</li>
								))}
							</ul>
						</Reveal>

						{/*
						  A limit or a payment refusal: Retry would be refused the same
						  way, so the panel offers the press that changes the answer.
						*/}
						<Reveal show={status === 'failed' && Boolean(state.limit)}>
							{state.limit ? (
								<LimitNotice
									{...state.limit}
									announce
									className="mt-2"
									actionAttempted={
										state.publish ? 'scene_publish' : 'scene_save'
									}
								/>
							) : null}
						</Reveal>

						{/* A publish is the one place a publish shows, so it retries here too. */}
						<Reveal
							show={
								status === 'failed' &&
								!state.limit &&
								(!state.publish || onRetryPublish !== undefined)
							}
						>
							<Button
								type="button"
								size="sm"
								variant="secondary"
								className="mt-2 w-full"
								onClick={retry}
							>
								<RotateCw aria-hidden />
								Retry
							</Button>
						</Reveal>
					</motion.section>
				)}
			</AnimatePresence>
		</>
	)
}
