import { useAtomValue } from 'jotai/react'

import {
	sceneDownloadBytes,
	type DownloadExtras
} from '../../../lib/domain/scene/scene-environment-bytes'
import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { useSizeLeavesOut } from '../sidebars/compose-sidebar/lighting-settings/use-bake-preview'
import {
	nextPublishModelBytes,
	useDownloadExtras,
	useLiveDownloadBytes,
	type SizePartLeftOut
} from './use-publish-size-projection'

export interface DeliveryFigures {
	/**
	 * What a visitor downloads: the live file while the next publish would
	 * ship something else, or might, since it is measured and what they get.
	 */
	visitorBytes: null | number
	/** What the next publish would ship, while that differs from the live file. */
	nextBytes: null | number
	/** What the visitor's size leaves out, which only publishing measures. */
	visitorLeavesOut: readonly SizePartLeftOut[]
	nextLeavesOut: readonly SizePartLeftOut[]
	/** What is in the figures besides the model. */
	downloadExtras: DownloadExtras
}

/** The scene's download, for visitors now and after the next publish. */
export function useDeliveryFigures(
	/** The resolved model size, which may be the published file's. */
	currentSceneBytes: null | number | undefined
): DeliveryFigures {
	const liveBytes = useLiveDownloadBytes()
	const downloadExtras = useDownloadExtras()
	const sizeLeavesOut = useSizeLeavesOut()
	const { optimizedSceneBytes } = useAtomValue(optimizationRuntimeAtom)
	const publishBytes = sceneDownloadBytes(
		nextPublishModelBytes(liveBytes, currentSceneBytes, optimizedSceneBytes),
		downloadExtras
	)
	return {
		visitorBytes: liveBytes ?? publishBytes,
		nextBytes: liveBytes === null ? null : publishBytes,
		visitorLeavesOut: liveBytes === null ? sizeLeavesOut : [],
		nextLeavesOut: sizeLeavesOut,
		downloadExtras
	}
}
