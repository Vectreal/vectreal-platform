import { Button } from '@shared/components/ui/button'
import { Kbd } from '@shared/components/ui/kbd'
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { cn } from '@shared/utils'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { Redo2, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import {
	nextRedoStepAtom,
	nextUndoStepAtom,
	redoSceneEditAtom,
	undoSceneEditAtom
} from '../../lib/stores/scene-history-store'
import { lookThroughAtom } from '../../lib/stores/scene-settings-store'
import { describeSceneStep } from './describe-scene-step'
import { useAnnouncer } from './sidebars/compose-sidebar/reorder-list/use-announcer'
import {
	isEditableTarget,
	SCENE_HISTORY_CONTROL,
	useSettlePendingSceneEdits
} from './use-scene-history-recorder'

import type { ReactNode } from 'react'

/**
 * A dialog or menu owns the keys pressed inside it. Not the phone's tool
 * drawer, a dialog too, which holds the tools the edits come from.
 */
export const KEYBOARD_OWNERS =
	'[role="alertdialog"], [role="menu"], [role="dialog"]:not([data-vaul-drawer])'

/** Undo or redo for a key press, or null when it is neither. */
export function sceneHistoryShortcut(
	event: Pick<
		KeyboardEvent,
		'altKey' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'
	>
): 'redo' | 'undo' | null {
	if (event.altKey || !(event.metaKey || event.ctrlKey)) return null
	const key = event.key.toLowerCase()
	if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
	if (key === 'y' && event.ctrlKey && !event.shiftKey) return 'redo'
	return null
}

function useIsApplePlatform() {
	const [isApple, setIsApple] = useState(false)
	useEffect(() => {
		setIsApple(/Mac|iPhone|iPad/.test(navigator.userAgent))
	}, [])
	return isApple
}

interface HistoryButtonProps {
	action: 'Redo' | 'Undo'
	label: null | string
	/** As the tooltip shows it, for this platform. */
	shortcut: string
	/** Every key combination, as `aria-keyshortcuts` names them. */
	keyShortcuts: string
	icon: ReactNode
	disabled: boolean
	onClick: () => void
}

function HistoryButton({
	action,
	label,
	shortcut,
	keyShortcuts,
	icon,
	disabled,
	onClick
}: HistoryButtonProps) {
	const name = label ? `${action}: ${label}` : action
	const button = (
		<Button
			variant="ghost"
			size="icon"
			className="rounded-xl"
			aria-label={name}
			aria-keyshortcuts={keyShortcuts}
			{...{ [SCENE_HISTORY_CONTROL]: '' }}
			disabled={disabled || !label}
			onClick={onClick}
		>
			{icon}
		</Button>
	)
	// A disabled button takes no pointer events, so it has no tooltip to open.
	if (disabled || !label) return button
	return (
		<Tooltip>
			<TooltipTrigger asChild>{button}</TooltipTrigger>
			<TooltipContent side="bottom" className="flex items-center gap-2">
				{name}
				<Kbd>{shortcut}</Kbd>
			</TooltipContent>
		</Tooltip>
	)
}

interface SceneHistoryControlsProps {
	/** Preview, or a scene mid-load: nothing to take back from there. */
	disabled: boolean
}

/**
 * Undo and Redo for the scene's edits, as buttons in the header and as
 * Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z (Ctrl+Y too) anywhere in the Publisher but
 * a field, which keeps the browser's own undo for its text.
 *
 * What was taken back is announced, never toasted, so the stage stays clear.
 */
export function SceneHistoryControls({ disabled }: SceneHistoryControlsProps) {
	const undoStep = useAtomValue(nextUndoStepAtom)
	const redoStep = useAtomValue(nextRedoStepAtom)
	// Per step, not per render: a drag re-renders the header on every tick.
	const undoLabel = useMemo(
		() => undoStep && describeSceneStep(undoStep),
		[undoStep]
	)
	const redoLabel = useMemo(
		() => redoStep && describeSceneStep(redoStep),
		[redoStep]
	)
	const undo = useSetAtom(undoSceneEditAtom)
	const redo = useSetAtom(redoSceneEditAtom)
	const { announce, regions } = useAnnouncer()
	const isApple = useIsApplePlatform()
	// Looking through a camera, Cmd/Ctrl+Z is its Cancel (`LookThroughFrame`),
	// and the buttons wait until it ends.
	const isLookingThrough = useAtomValue(lookThroughAtom) !== null
	const isDisabled = disabled || isLookingThrough
	const settlePendingSceneEdits = useSettlePendingSceneEdits()

	// An edit a panel still holds back (a slider's last value, landing shortly
	// after the drag) reaches the history first, so undo takes it back rather
	// than the step before it, and it cannot land afterwards as a new step.
	const runUndo = () => {
		settlePendingSceneEdits()
		const step = undo()
		if (step) announce(`Undone: ${describeSceneStep(step)}`)
	}
	const runRedo = () => {
		settlePendingSceneEdits()
		const step = redo()
		if (step) announce(`Redone: ${describeSceneStep(step)}`)
	}

	useEffect(() => {
		if (isDisabled) return
		const onKeyDown = (event: KeyboardEvent) => {
			const action = sceneHistoryShortcut(event)
			if (!action || event.defaultPrevented) return
			if (isEditableTarget(event.target)) return
			if (
				event.target instanceof Element &&
				event.target.closest(KEYBOARD_OWNERS)
			) {
				return
			}
			event.preventDefault()
			if (action === 'undo') runUndo()
			else runRedo()
		}
		window.addEventListener('keydown', onKeyDown)
		return () => window.removeEventListener('keydown', onKeyDown)
	})

	return (
		<div className="flex items-center">
			{/*
			  On a phone the scene's name needs the room, so the pair waits for the
			  first edit. Together, so the last undo never removes the button that
			  was pressed.
			*/}
			<div
				className={cn(
					'flex items-center',
					!undoStep && !redoStep && 'max-sm:hidden'
				)}
			>
				<HistoryButton
					action="Undo"
					label={undoLabel}
					shortcut={isApple ? '⌘Z' : 'Ctrl+Z'}
					keyShortcuts="Meta+Z Control+Z"
					icon={<Undo2 />}
					disabled={isDisabled}
					onClick={runUndo}
				/>
				<HistoryButton
					action="Redo"
					label={redoLabel}
					shortcut={isApple ? '⇧⌘Z' : 'Ctrl+Y'}
					keyShortcuts="Meta+Shift+Z Control+Shift+Z Control+Y"
					icon={<Redo2 />}
					disabled={isDisabled}
					onClick={runRedo}
				/>
			</div>
			{regions}
		</div>
	)
}
