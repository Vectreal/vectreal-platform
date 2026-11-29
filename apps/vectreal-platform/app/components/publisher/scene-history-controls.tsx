import { Button } from '@shared/components/ui/button'
import { Kbd } from '@shared/components/ui/kbd'
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger
} from '@shared/components/ui/tooltip'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { Redo2, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import {
	nextRedoLabelAtom,
	nextUndoLabelAtom,
	redoSceneEditAtom,
	undoSceneEditAtom
} from '../../lib/stores/scene-history-store'
import { useAnnouncer } from './sidebars/compose-sidebar/reorder-list/use-announcer'
import { isEditableTarget } from './use-scene-history-recorder'

import type { ReactNode } from 'react'

/** A dialog or menu owns the keyboard while it is open. */
const KEYBOARD_OWNERS =
	'[role="alertdialog"], [role="dialog"][aria-modal="true"], [role="menu"]'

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
	const undoLabel = useAtomValue(nextUndoLabelAtom)
	const redoLabel = useAtomValue(nextRedoLabelAtom)
	const undo = useSetAtom(undoSceneEditAtom)
	const redo = useSetAtom(redoSceneEditAtom)
	const { announce, regions } = useAnnouncer()
	const isApple = useIsApplePlatform()

	const runUndo = () => {
		const label = undo()
		if (label) announce(`Undone: ${label}`)
	}
	const runRedo = () => {
		const label = redo()
		if (label) announce(`Redone: ${label}`)
	}

	useEffect(() => {
		if (disabled) return
		const onKeyDown = (event: KeyboardEvent) => {
			const action = sceneHistoryShortcut(event)
			if (!action || event.defaultPrevented) return
			if (isEditableTarget(event.target)) return
			if (document.querySelector(KEYBOARD_OWNERS)) return
			event.preventDefault()
			if (action === 'undo') runUndo()
			else runRedo()
		}
		window.addEventListener('keydown', onKeyDown)
		return () => window.removeEventListener('keydown', onKeyDown)
	})

	return (
		<div className="flex items-center">
			<HistoryButton
				action="Undo"
				label={undoLabel}
				shortcut={isApple ? '⌘Z' : 'Ctrl+Z'}
				keyShortcuts="Meta+Z Control+Z"
				icon={<Undo2 />}
				disabled={disabled}
				onClick={runUndo}
			/>
			<HistoryButton
				action="Redo"
				label={redoLabel}
				shortcut={isApple ? '⇧⌘Z' : 'Ctrl+Y'}
				keyShortcuts="Meta+Shift+Z Control+Shift+Z Control+Y"
				icon={<Redo2 />}
				disabled={disabled}
				onClick={runRedo}
			/>
			{regions}
		</div>
	)
}
