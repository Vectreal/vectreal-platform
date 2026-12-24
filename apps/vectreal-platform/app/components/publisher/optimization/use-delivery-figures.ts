import { useAtomValue } from 'jotai/react'

import {
	sceneDownloadBytes,
	type DownloadExtras
} from '../../../lib/domain/scene/scene-environment-bytes'
import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { useSizeLeavesOut } from '../sidebars/compose-sidebar/lighting-settings/use-bake-preview'
import { useSavesArePrivate } from './use-publication-state'
import {
	nextPublishModelBytes,
	useDownloadExtras,
	useLiveDownloadBytes,
	type SizePartLeftOut
} from './use-publish-size-projection'

export interface DeliveryFigures {
	/** What a visitor downloads; before a first publish, what it would ship. */
	visitorBytes: null | number
	/** Whether the next publish ships something else, or might. */
	nextDiffers: boolean
	/** What the next publish would ship while it differs, once measured. */
	nextBytes: null | number
	/** What the visitor's size leaves out, which only publishing measures. */
	visitorLeavesOut: readonly SizePartLeftOut[]
	nextLeavesOut: readonly SizePartLeftOut[]
	/** What is in the visitor's size besides the model. */
	downloadExtras: DownloadExtras
}

/** The scene's download, for visitors now and after the next publish. */
export function useDeliveryFigures(
	/** The resolved model size, which may be the published file's. */
	currentSceneBytes: null | number | undefined
): DeliveryFigures {
	const changedLiveBytes = useLiveDownloadBytes()
	const editedExtras = useDownloadExtras()
	const liveExtras = useDownloadExtras('live')
	const savesArePrivate = useSavesArePrivate()
	const sizeLeavesOut = useSizeLeavesOut()
	const { optimizedSceneBytes, latestSceneStats } = useAtomValue(
		optimizationRuntimeAtom
	)
	const publishBytes = sceneDownloadBytes(
		nextPublishModelBytes(
			changedLiveBytes,
			currentSceneBytes,
			optimizedSceneBytes
		),
		editedExtras
	)
	const publishedBytes = latestSceneStats?.currentSceneBytes
	if (typeof publishedBytes !== 'number') {
		return {
			visitorBytes: publishBytes,
			nextDiffers: false,
			nextBytes: null,
			visitorLeavesOut: sizeLeavesOut,
			nextLeavesOut: sizeLeavesOut,
			downloadExtras: editedExtras
		}
	}
	// Another map waits for a publish only while saves are private; else the
	// next save brings it.
	const nextDiffers =
		changedLiveBytes !== null ||
		(savesArePrivate &&
			editedExtras.environmentBytes !== liveExtras.environmentBytes)
	return {
		visitorBytes: sceneDownloadBytes(publishedBytes, liveExtras),
		nextDiffers,
		nextBytes: nextDiffers ? publishBytes : null,
		visitorLeavesOut: [],
		nextLeavesOut: sizeLeavesOut,
		downloadExtras: liveExtras
	}
}
