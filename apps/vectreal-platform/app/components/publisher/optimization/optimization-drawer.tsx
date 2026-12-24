import { Button } from '@shared/components/ui/button'
import { Kbd } from '@shared/components/ui/kbd'
import { LOAD_PROGRESS_WORDS } from '@shared/components/ui/load-progress'
import { LoadProgressIndicator } from '@shared/components/ui/load-progress-indicator'
import { Skeleton } from '@shared/components/ui/skeleton'
import { cn, formatFileSize } from '@shared/utils'
import { AnimatePresence, motion } from 'framer-motion'
import { useAtomValue } from 'jotai/react'
import { Eye, SlidersHorizontal } from 'lucide-react'
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type FC,
	type ReactNode
} from 'react'

import { originalPreset } from '../../../constants/optimizations'
import {
	canCompareWithSource,
	derivesFromSavedVersion,
	isSaveInFlight,
	optimizationsMatch,
	resolveDerivedSettings
} from '../../../lib/domain/scene'
import { savePanelAtom } from '../../../lib/stores/save-progress-store'
import {
	comparedModelAtom,
	keptOriginalAtom,
	optimizationAtom
} from '../../../lib/stores/scene-optimization-store'
import { InlineNotice } from '../../layout-components'
import { PUBLISHER_LAYER } from '../shell/shell-layout'
import {
	DRILL_DOWN_HEADER_CLASS,
	DrillDown,
	DrillDownTrigger,
	DrillDownView
} from '../sidebars/drill-down'
import { DynamicSidebar } from '../sidebars/dynamic-sidebar'
import { KeepOriginalToggle } from './keep-original-toggle'
import { OptimizeButton } from './optimize-button'
import { AdvancedPanel } from './panels/advanced-panel'
import { PRESET_META, PresetPanel } from './panels/preset-panel'
import { OptimizationProgress } from './progress/optimization-progress'
import { DeliverySummary } from './results/delivery-summary'
import { OptimizationResults } from './results/optimization-results'
import { PreOptimizationSummary } from './results/pre-optimization-summary'
import { SceneNormalizationNotice } from './scene-normalization-notice'
import { useDeliveryFigures } from './use-delivery-figures'
import { COMPARE_HOLD_KEY, useHoldToCompare } from './use-hold-to-compare'
import { useOptimizationProcess } from './use-optimization-process'
import { useOptimizationSettings } from './use-optimization-settings'

import type { SourceWait } from './use-optimization-process'
import type { LoadProgressWords } from '@shared/components/ui/load-progress'

/** The wait, in the words of what is being waited on. */
const SOURCE_WAIT_WORDS: Record<SourceWait['subject'], LoadProgressWords> = {
	scene: {
		...LOAD_PROGRESS_WORDS,
		fetching: () => 'Downloading the scene'
	},
	original: {
		...LOAD_PROGRESS_WORDS,
		fetching: () => 'Downloading your original',
		parsing: 'Reading your original'
	}
}

/**
 * Holds a section's place at the size it will have, by drawing the section
 * itself unseen under a skeleton, so nothing moves when the wait ends. The
 * tree keeps one shape either way, so the section is not mounted afresh
 * (and its entrance does not play again) when the skeleton lifts.
 */
const Placeholder: FC<{ active: boolean; children: ReactNode }> = ({
	active,
	children
}) => (
	<div className="relative">
		<div
			aria-hidden={active || undefined}
			inert={active}
			className={cn(active && 'invisible')}
		>
			{children}
		</div>
		{active && <Skeleton className="absolute inset-0 rounded-xl" />}
	</div>
)

interface OptimizationDrawerProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	isOverSizeLimit: boolean
	maxSceneBytes: number | null
	isMobile: boolean
	/** Only a saved scene can keep its original, so signed out it is not offered. */
	isAuthenticated: boolean
}

const OptimizationDrawer: FC<OptimizationDrawerProps> = ({
	open,
	onOpenChange,
	isOverSizeLimit,
	maxSceneBytes,
	isMobile,
	isAuthenticated
}) => {
	// Starts at the root each time the drawer opens.
	const [advancedPath, setAdvancedPath] = useState<string[]>([])
	useEffect(() => {
		if (!open) setAdvancedPath([])
	}, [open])

	const { optimizations, optimizationPreset, sourceSettings, derivedFrom } =
		useOptimizationSettings()
	const {
		info,
		dracoReport,
		publishedEncoding,
		simplificationOutcome,
		mergedMeshesCount,
		resolvedMetrics,
		sizeInfo,
		isPending,
		isLoadingOriginal,
		isOriginalUnreadable,
		retryOriginal,
		sourceWait,
		hasCompletedOptimizationPass,
		derive,
		applyPlanned,
		isOptimizerPreparing,
		optimizingStep
	} = useOptimizationProcess({ isOpen: open })

	const deliveryFigures = useDeliveryFigures(sizeInfo.currentSceneBytes)

	// The document on screen is not what the panel shows: nothing has been
	// derived yet, or the advanced controls were edited since.
	const hasUnappliedSettings = !optimizationsMatch(
		resolveDerivedSettings(optimizations, sourceSettings),
		derivedFrom
	)
	const applyLabel =
		optimizationPreset === 'custom'
			? 'Apply changes'
			: `Apply ${PRESET_META[optimizationPreset].label}`

	const { stored, unreadable } = useAtomValue(keptOriginalAtom)
	const { sourceMaterials, derivedMaterials } = useAtomValue(optimizationAtom)
	const startsFromSavedVersion = derivesFromSavedVersion({
		stored,
		unreadable,
		sourceSettings,
		sourceMaterials
	})
	const isUnoptimized = optimizationsMatch(derivedFrom, originalPreset)
	const isWaiting = sourceWait !== null
	const contentRef = useRef<HTMLDivElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)
	// Whether focus is in the panel: kept by its own focus events between
	// commits, read afresh after every commit outside a wait, and cleared when
	// the panel unmounts. A blur from a control being removed is not focus
	// leaving, so the commit that starts a wait still knows where focus was.
	const hasFocusRef = useRef(false)
	const setPanel = useCallback((node: HTMLDivElement | null) => {
		panelRef.current = node
		if (!node) hasFocusRef.current = false
	}, [])
	// A wait puts the root's sections under skeletons and makes them inert,
	// swaps the footer's action for its progress, and the advanced controls
	// lead back only to those sections, so it returns to the root.
	useLayoutEffect(() => {
		if (isWaiting) setAdvancedPath([])
	}, [isWaiting])
	// Focus that was in the panel stays there through every commit of the
	// wait (the return to the root unmounts the advanced controls a commit
	// later), checked before paint, so the browser has not yet moved it off an
	// inert control. A control the wait leaves usable keeps it.
	useLayoutEffect(() => {
		if (!isWaiting) {
			hasFocusRef.current =
				panelRef.current?.contains(document.activeElement) ?? false
			return
		}
		const content = contentRef.current
		if (!content || !hasFocusRef.current) return
		const active = document.activeElement
		const isUsable =
			active instanceof HTMLElement &&
			active !== document.body &&
			active.isConnected &&
			!active.closest('[inert]')
		if (!isUsable) content.focus({ preventScroll: true })
	})

	const isSaving = isSaveInFlight(useAtomValue(savePanelAtom))
	const isComparable = canCompareWithSource({
		isOpen: open,
		isPending,
		isLoadingOriginal,
		isSaving,
		sourceSettings,
		derivedFrom,
		sourceMaterials,
		derivedMaterials
	})
	const sourceIsOriginal = optimizationsMatch(sourceSettings, originalPreset)
	// Once a kept original is the source, an optimized scene can be held up
	// against it, so the wait keeps that button's place too.
	const willBeComparable = isLoadingOriginal && !isUnoptimized
	const isComparing = useAtomValue(comparedModelAtom) !== null
	const sourceName = sourceIsOriginal ? 'the original' : 'the saved version'
	const { isPreparing: isPreparingCompare, holdProps } = useHoldToCompare({
		isOpen: open,
		// Its button is under a skeleton while the drawer waits.
		isAvailable: isComparable && !isWaiting,
		isOriginal: sourceIsOriginal
	})

	// Soft-gate: only an in-progress optimization blocks closing. Being over the
	// size limit keeps save disabled (server 402 is the hard backstop) but never
	// traps the user in the drawer.
	const isBlockingClose = isPending

	useEffect(() => {
		if (!open || !isPending) return

		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			event.preventDefault()
			event.returnValue =
				'Optimization is running. Leaving now may interrupt your changes.'
		}

		window.addEventListener('beforeunload', handleBeforeUnload)
		return () => window.removeEventListener('beforeunload', handleBeforeUnload)
	}, [open, isPending])

	const drawerDescription = useMemo(() => {
		if (isPending) {
			return 'Applying optimization. Please keep this open until it completes.'
		}

		if (isOverSizeLimit && typeof maxSceneBytes === 'number') {
			const current =
				typeof sizeInfo.currentSceneBytes === 'number'
					? formatFileSize(sizeInfo.currentSceneBytes)
					: 'This scene'
			return `${current} exceeds your plan's ${formatFileSize(maxSceneBytes)} max scene size. Optimize to get under ${formatFileSize(maxSceneBytes)} to publish.`
		}

		if (startsFromSavedVersion) {
			return 'Each preset is made from the saved version of this scene and applies as soon as you pick it. Save keeps the one you chose.'
		}
		return isUnoptimized
			? 'Not optimized yet. Picking a preset applies it from your original right away. Save keeps it.'
			: 'Each preset is made from your original and applies as soon as you pick it, so you can switch freely. Save keeps the one you chose.'
	}, [
		isUnoptimized,
		startsFromSavedVersion,
		isOverSizeLimit,
		maxSceneBytes,
		isPending,
		sizeInfo.currentSceneBytes
	])

	return (
		<DynamicSidebar
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen && isBlockingClose) return
				onOpenChange(nextOpen)
			}}
			zIndexClassName={PUBLISHER_LAYER.sidebar}
			closeDisabled={isBlockingClose}
			isMobile={isMobile}
			direction="left"
			title="Optimize Scene"
			description={drawerDescription}
			showMobileHeader={false}
			// Its presets are the controls; at the compose height they sat below
			// the fold, under the pinned Continue.
			mobileSheet="task"
			className="w-[min(34rem,calc(100vw-1rem))]"
		>
			{/* No background of its own — DynamicSidebar's panel supplies the surface. */}
			<div
				ref={setPanel}
				onFocus={() => {
					hasFocusRef.current = true
				}}
				onBlur={(event) => {
					if (!event.target.isConnected) return
					hasFocusRef.current =
						panelRef.current?.contains(event.relatedTarget) ?? false
				}}
				className="flex min-h-0 flex-1 flex-col"
			>
				{/*
				  `pr-16` reserves the corner for the close button the drawer draws
				  itself. This header used to carry a second one: `showMobileHeader`
				  is false, so `DynamicSidebar` skips its `DrawerHeader` and this
				  panel draws its own - but `DrawerContent` still renders the built-in
				  close, so the sheet showed two X buttons a few pixels apart, both
				  gated on the same `closeDisabled`. The built-in stays because it is
				  the shared one and carries the sr-only "Close" the hand-rolled one
				  never had.
				*/}
				<div
					className={cn(
						'border-shell-border-soft shrink-0 border-b px-5 py-4 pr-16',
						DRILL_DOWN_HEADER_CLASS
					)}
				>
					<div className="flex items-start justify-between gap-2">
						<motion.div
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ duration: 0.2 }}
							className="flex flex-col gap-0.5"
						>
							<div className="flex items-center gap-2">
								<h2 className="text-base font-semibold">Optimize Scene</h2>
								{!isPending && (
									<span className="bg-shell-surface-soft text-muted-foreground rounded-lg px-2 py-0.5 text-[11px]">
										{optimizationPreset}
									</span>
								)}
							</div>
							<p className="text-muted-foreground text-xs">
								{drawerDescription}
							</p>
						</motion.div>
					</div>
				</div>

				<div
					ref={contentRef}
					tabIndex={-1}
					className="no-scrollbar min-h-0 flex-1 scroll-pt-8 overflow-x-clip overflow-y-auto outline-none"
				>
					<AnimatePresence mode="wait">
						{isPending ? (
							<OptimizationProgress key="processing" steps={optimizingStep} />
						) : (
							<motion.div
								key="config"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.2 }}
								// The gutter a sticky back link spans, matching `px-5`.
								className="space-y-3 px-5 py-4 [--drill-down-gutter:1.25rem]"
							>
								<DrillDown
									path={advancedPath}
									onPathChange={setAdvancedPath}
									rootTitle="Optimize Scene"
								>
									<DrillDownView id="root" className="space-y-3">
										{isOriginalUnreadable && (
											<InlineNotice
												role="alert"
												className="flex items-center justify-between gap-3"
											>
												<span>
													Your original did not download, so presets are made
													from the saved version.
												</span>
												<Button
													type="button"
													variant="secondary"
													size="sm"
													className="shrink-0"
													onClick={retryOriginal}
												>
													Try again
												</Button>
											</InlineNotice>
										)}

										<Placeholder active={isWaiting}>
											<DeliverySummary figures={deliveryFigures} />
										</Placeholder>

										<Placeholder active={isWaiting}>
											<AnimatePresence mode="wait">
												{hasCompletedOptimizationPass ? (
													<OptimizationResults
														key="post-opt-metrics"
														sizeInfo={sizeInfo}
														resolvedMetrics={resolvedMetrics}
														dracoReport={dracoReport}
														publishedEncoding={publishedEncoding}
														simplificationOutcome={simplificationOutcome}
														mergedMeshesCount={mergedMeshesCount}
													/>
												) : (
													<PreOptimizationSummary
														key="pre-opt-metrics"
														primitivesCount={info?.initial.primitivesCount}
														texturesCount={info?.initial.texturesCount}
														sizeInfo={sizeInfo}
													/>
												)}
											</AnimatePresence>
										</Placeholder>

										{(isComparable || (isWaiting && willBeComparable)) && (
											<Placeholder active={isWaiting}>
												<Button
													type="button"
													variant="secondary"
													size="sm"
													className="w-full touch-none select-none"
													onContextMenu={(event) => event.preventDefault()}
													{...holdProps}
												>
													<Eye />
													{/* The canvas label sits behind the mobile sheet, so the
												    button says what is showing too. */}
													{isComparing
														? `Showing ${sourceName}`
														: isPreparingCompare
															? 'Preparing…'
															: `Hold to see ${sourceName}`}
													{!isMobile && (
														<Kbd className="ml-auto">{COMPARE_HOLD_KEY}</Kbd>
													)}
												</Button>
											</Placeholder>
										)}

										<SceneNormalizationNotice />

										<Placeholder active={isWaiting}>
											<PresetPanel
												onChoose={derive}
												sourceIsSaved={startsFromSavedVersion}
											/>
										</Placeholder>

										{/* Under the choice that makes an original worth keeping. */}
										{isAuthenticated && <KeepOriginalToggle />}

										<Placeholder active={isWaiting}>
											<DrillDownTrigger
												to="advanced"
												icon={<SlidersHorizontal />}
												label="Advanced controls"
											/>
										</Placeholder>
									</DrillDownView>

									<DrillDownView
										id="advanced"
										title="Advanced controls"
										caption="Fine-tune compression, textures and geometry."
									>
										<AdvancedPanel />
									</DrillDownView>
								</DrillDown>
							</motion.div>
						)}
					</AnimatePresence>
				</div>

				<div className="border-shell-border-soft shrink-0 border-t px-5 py-4">
					<div className="flex flex-row justify-between gap-3">
						{sourceWait && !isPending ? (
							// In place of the action it holds up, so the panel above
							// stays where it will be once the wait ends.
							<LoadProgressIndicator
								progress={sourceWait.progress}
								words={SOURCE_WAIT_WORDS[sourceWait.subject]}
								// Beside the desktop panel, the stage already announces
								// the scene's own load; the mobile sheet hides the stage.
								announce={isMobile || sourceWait.subject !== 'scene'}
								className="min-h-9 grow flex-row justify-start text-left"
							/>
						) : hasUnappliedSettings || isPending ? (
							<OptimizeButton
								onOptimize={applyPlanned}
								isPending={isPending}
								label={applyLabel}
								isPreparing={isOptimizerPreparing}
								disabled={isLoadingOriginal}
							/>
						) : (
							<Button
								type="button"
								className="grow"
								onClick={() => onOpenChange(false)}
							>
								Continue to Composition
							</Button>
						)}
					</div>
				</div>
			</div>
		</DynamicSidebar>
	)
}

export default OptimizationDrawer
