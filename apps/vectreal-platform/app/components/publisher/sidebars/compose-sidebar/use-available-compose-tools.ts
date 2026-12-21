import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { useEffect, useMemo, useRef } from 'react'

import {
	openComposeToolAtom,
	processAtom
} from '../../../../lib/stores/publisher-config-store'
import { animationDriftAtom } from '../../../../lib/stores/scene-settings-store'
import { useSourceMaterialVariants } from '../../use-source-materials'
import { useModelClips } from './animation-settings/use-animation-reconciliation'
import {
	COMPOSE_TOOL_DEFINITIONS,
	type ComposeToolData,
	type ComposeToolDefinition
} from './compose-tools'

/**
 * The Compose tools the model has something for, in the toolbar's order.
 *
 * Variants are read from the source, so an optimization pass, which keeps
 * the source, never takes the tool away. Animation also stays while the
 * model lost clips a saved scene played and that change is not saved yet,
 * so the tool can still say what changed.
 *
 * While no model is loaded the tools that need one are left out, but an open
 * one is not closed: the model arriving may have what it edits. Once a model
 * and its source are in, an open tool it has nothing for closes, once per
 * model: the source lands after the model is on screen, and a drift that a
 * save clears leaves the panel the author is reading open.
 */
export function useAvailableComposeTools(): ComposeToolDefinition[] {
	const { file, optimizer } = useModelContext(true)
	const source = file ? optimizer.getSource() : null
	const hasClips = useModelClips().length > 0
	const hasDrift = useAtomValue(animationDriftAtom) !== null
	const hasVariants = (useSourceMaterialVariants()?.names.length ?? 0) > 0

	const tools = useMemo(() => {
		const has: Record<ComposeToolData, boolean> = {
			'material-variants': hasVariants,
			'animation-clips': hasClips || hasDrift
		}
		return COMPOSE_TOOL_DEFINITIONS.filter(
			({ needs }) => needs === undefined || has[needs]
		)
	}, [hasVariants, hasClips, hasDrift])

	const openTool = useAtomValue(openComposeToolAtom)
	const setProcess = useSetAtom(processAtom)
	const checkedSource = useRef<Uint8Array | null>(null)
	useEffect(() => {
		if (!source || checkedSource.current === source) return
		checkedSource.current = source
		if (openTool !== null && !tools.some(({ value }) => value === openTool)) {
			setProcess((process) => ({ ...process, showSidebar: false }))
		}
	}, [source, openTool, tools, setProcess])

	return tools
}
