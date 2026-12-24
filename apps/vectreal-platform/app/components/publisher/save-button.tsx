import { Button } from '@shared/components/ui/button'
import { cn } from '@shared/utils'
import { useReducedMotion } from 'framer-motion'
import { useAtomValue } from 'jotai/react'
import { Check, CircleFadingArrowUp, Cloud, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { usePublisherSaveAction } from '../../hooks/use-publisher-save-action'
import { isSaveActionBlocked } from '../../lib/domain/scene'
import { isSavingAtom } from '../../lib/stores/publisher-config-store'
import { runningOperationAtom } from '../../lib/stores/save-progress-store'

import type { SaveAvailabilityState } from '../../lib/domain/scene'
import type {
	SaveLocationTarget,
	SaveSceneResult
} from '../../types/publisher-scene'

interface SaveButtonProps {
	sceneId: null | string
	userId?: string
	saveLocationTarget: SaveLocationTarget
	saveAvailability: SaveAvailabilityState
	forceDisabled?: boolean
	onRequireAuth?: () => Promise<void> | void
	saveSceneSettings: (
		target?: SaveLocationTarget
	) => Promise<SaveSceneResult | { unchanged: true } | undefined>
}

const SaveButton = ({
	sceneId,
	userId,
	saveLocationTarget,
	saveAvailability,
	forceDisabled = false,
	onRequireAuth,
	saveSceneSettings
}: SaveButtonProps) => {
	const isSaving = useAtomValue(isSavingAtom)
	const shouldReduceMotion = useReducedMotion()
	const prevSavingRef = useRef(isSaving)
	const [justSaved, setJustSaved] = useState(false)

	useEffect(() => {
		const wasJustSaved = prevSavingRef.current && !isSaving
		prevSavingRef.current = isSaving
		if (!wasJustSaved) return
		setJustSaved(true)
		const timer = setTimeout(() => setJustSaved(false), 1800)
		return () => clearTimeout(timer)
	}, [isSaving])

	const { handleSaveScene } = usePublisherSaveAction({
		sceneId,
		userId,
		saveLocationTarget,
		onRequireAuth,
		saveSceneSettings
	})

	// A publish saves first itself; Save waits for it to end.
	const isPublishing = useAtomValue(runningOperationAtom) === 'publish'
	const isSaveDisabled =
		forceDisabled ||
		isSaving ||
		isPublishing ||
		isSaveActionBlocked(saveAvailability)

	const saveVisual = justSaved
		? {
				key: 'just-saved',
				isSettled: true,
				label: 'Saved',
				icon: <Check size={16} className="inline" />
			}
		: isSaving
			? {
					key: 'saving',
					isSettled: true,
					label: 'Saving...',
					icon: <LoaderCircle size={16} className="inline animate-spin" />
				}
			: saveAvailability.reason === 'no-model'
				? {
						key: 'no-model',
						isSettled: false,
						label: 'Save',
						icon: <CircleFadingArrowUp size={16} className="inline" />
					}
				: !userId
					? {
							key: 'auth',
							isSettled: false,
							label: 'Sign In to Save',
							icon: <CircleFadingArrowUp size={16} className="inline" />
						}
					: // A saved scene still loading is the stored scene itself.
						saveAvailability.reason === 'no-unsaved-changes' ||
						  saveAvailability.reason === 'opening'
						? {
								key: 'saved',
								isSettled: true,
								label: 'Saved',
								icon: <Cloud size={16} className="inline" />
							}
						: {
								key: 'ready',
								isSettled: false,
								label: 'Save',
								icon: <CircleFadingArrowUp size={16} className="inline" />
							}

	/**
	 * The swap is a keyed remount with a CSS enter animation rather than an
	 * `AnimatePresence` cross-fade: presence animations hold the outgoing content
	 * until an exit lands on framer's rAF loop, and a throttled loop (background
	 * tab, a heavy frame) left the button reading "Save" while it was already
	 * disabled. What the button says has to follow from its state alone.
	 */
	const contentAnimation = shouldReduceMotion
		? undefined
		: 'animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-[cubic-bezier(0.2,1,0.3,1)]'

	return (
		<Button
			variant="ghost"
			// Labelled at every width while there is something to do: an icon alone
			// could not tell Save from Sign In to Save. On a phone it shows one of
			// the two, the label or a settled state's icon, which leaves the
			// scene's name its room.
			className={cn(
				'flex items-center justify-start gap-2 rounded-xl px-2 sm:gap-2.5 sm:px-4',
				justSaved && 'text-emerald-500 dark:text-emerald-400'
			)}
			aria-label={saveVisual.label}
			disabled={isSaveDisabled}
			onClick={handleSaveScene}
		>
			<span
				className={cn(
					'relative flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden',
					!saveVisual.isSettled && 'max-sm:hidden'
				)}
			>
				<span
					key={saveVisual.key}
					className={cn(
						'absolute inset-0 flex items-center justify-center',
						contentAnimation
					)}
				>
					{saveVisual.icon}
				</span>
			</span>
			<span
				className={cn(
					'grid min-w-0 flex-1 overflow-hidden text-left',
					saveVisual.isSettled && 'max-sm:sr-only'
				)}
			>
				<span key={saveVisual.key} className={cn('truncate', contentAnimation)}>
					{saveVisual.label}
				</span>
			</span>
		</Button>
	)
}

export default SaveButton
