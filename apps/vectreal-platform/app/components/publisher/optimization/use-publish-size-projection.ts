import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom, useAtomValue } from 'jotai/react'
import { useEffect, useMemo, useRef } from 'react'

import { originalPreset } from '../../../constants/optimizations'
import { optimizationsMatch } from '../../../lib/domain/scene/client/optimization-inference'
import {
	projectPublishedGlbBytes,
	resolvePublishGeometryOptions
} from '../../../lib/domain/scene/client/publish-export'
import {
	buildOptimizationReportSignature,
	hasOptimizationChanges
} from '../../../lib/domain/scene/client/scene-change-detection'
import {
	sceneDownloadBytes,
	sceneEnvironmentBytes,
	type DownloadExtras
} from '../../../lib/domain/scene/scene-environment-bytes'
import { shouldCompressTexturesForGpu } from '../../../lib/domain/scene/scene-presentation'
import { bakesKey } from '../../../lib/domain/scene/studio-finish'
import {
	currentSceneIdAtom,
	lastSavedSettingsAtom
} from '../../../lib/stores/publisher-config-store'
import {
	documentOptimizationsAtom,
	optimizationRuntimeAtom
} from '../../../lib/stores/scene-optimization-store'
import {
	environmentAtom,
	lightingAtom,
	presentationAtom
} from '../../../lib/stores/scene-settings-store'

/**
 * What the scene's environment map adds to a visitor's download, at the
 * quality the scene is set to (not one the Lighting tool is only comparing):
 * as edited, or as a live embed reads it.
 */
export function useEnvironmentMapBytes(
	settings: 'edited' | 'live' = 'edited'
): number | null {
	const lighting = useAtomValue(lightingAtom)
	const environment = useAtomValue(environmentAtom)
	const lastSaved = useAtomValue(lastSavedSettingsAtom)
	const { latestSceneStats } = useAtomValue(optimizationRuntimeAtom)
	const live = latestSceneStats?.live?.settings ?? lastSaved
	return sceneEnvironmentBytes(
		settings === 'live' && live ? live : { lighting, environment }
	)
}

/**
 * What a visitor downloads besides the model: the environment map (as
 * `useEnvironmentMapBytes` reads it) and the files an embed fetches beside
 * the GLB, which the server measured from what visitors get.
 */
export function useDownloadExtras(
	settings: 'edited' | 'live' = 'edited'
): DownloadExtras {
	const environmentBytes = useEnvironmentMapBytes(settings)
	const sideAssetBytes =
		useAtomValue(optimizationRuntimeAtom).latestSceneStats?.sideAssetBytes ?? 0
	return useMemo(
		() => ({ environmentBytes, sideAssetBytes }),
		[environmentBytes, sideAssetBytes]
	)
}

/**
 * Whether publish encodes this scene's textures for the GPU: the author's
 * choice, or by default whenever the document is optimized.
 */
export function useCompressesTexturesForGpu(): boolean {
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const presentation = useAtomValue(presentationAtom)
	return shouldCompressTexturesForGpu(presentation, {
		isOriginalPreset: optimizationsMatch(optimizations, originalPreset)
	})
}

/**
 * What the published file is to the scene on screen: `current` when it is
 * what publishing now would ship, `changed` when something saved or unsaved
 * changes the file, and `unknown` when the server cannot match it (a publish
 * from before fingerprints, `publishedIsCurrent: null`) and nothing here has
 * changed it either. Unknown is never read as current: that is what showed an
 * August GLB's size for a scene whose textures had since been re-encoded.
 *
 * The server answers for the saved scene; what it cannot see is anything this
 * tab has not saved yet that changes the file, which is an optimization change
 * (asked the way the unsaved-changes check asks it), the GPU texture switch or
 * what the lighting bakes in. Every other edit is a setting, which leaves the
 * file as it is; `usePublicationState` answers for those.
 *
 * Stats answer only for the scene they were read for: right after switching
 * scenes they still describe the last one until the new scene hydrates.
 */
export type PublishedFileState = 'current' | 'changed' | 'unknown'

export function usePublishedFileState(): PublishedFileState {
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const presentation = useAtomValue(presentationAtom)
	const lighting = useAtomValue(lightingAtom)
	const lastSavedSettings = useAtomValue(lastSavedSettingsAtom)
	const currentSceneId = useAtomValue(currentSceneIdAtom)
	const report = useModelContext(true).optimizer.report
	const {
		passRevision,
		savedPassRevision,
		lastSavedReportSignature,
		latestSceneStats
	} = useAtomValue(optimizationRuntimeAtom)
	const reportSignature = useMemo(
		() => buildOptimizationReportSignature(report),
		[report]
	)

	// With no unsaved pass the saved settings are these optimizations, so the
	// switch's default resolves the same on both sides.
	const isOriginalPreset = optimizationsMatch(optimizations, originalPreset)
	const compressesTextures = shouldCompressTexturesForGpu(presentation, {
		isOriginalPreset
	})
	const savedCompressesTextures = lastSavedSettings
		? shouldCompressTexturesForGpu(lastSavedSettings.presentation, {
				isOriginalPreset
			})
		: compressesTextures

	const changedHere =
		hasOptimizationChanges({
			reportSignature,
			lastSavedReportSignature,
			passRevision,
			savedPassRevision
		}) ||
		compressesTextures !== savedCompressesTextures ||
		(lastSavedSettings !== null &&
			bakesKey(lighting) !== bakesKey(lastSavedSettings.lighting))

	const statsDescribeAnotherScene =
		currentSceneId !== null &&
		latestSceneStats !== null &&
		latestSceneStats.sceneId !== currentSceneId
	const fromServer = statsDescribeAnotherScene
		? null
		: latestSceneStats?.publishedIsCurrent
	if (changedHere || fromServer === false) return 'changed'
	return fromServer === true ? 'current' : 'unknown'
}

/** Whether the published file is known to be what publishing now would ship. */
export function usePublishedFileIsCurrent(): boolean {
	return usePublishedFileState() === 'current'
}

/**
 * The live scene's download size while publishing now would ship something
 * else, or might: the published file with the side files and map an embed
 * reads with it. Null for a scene that is not published, and
 * while the published file is known current, when the one size shown is it.
 */
export function useLiveDownloadBytes(): null | number {
	const isCurrent = usePublishedFileIsCurrent()
	const savedExtras = useDownloadExtras('live')
	const publishedBytes = useAtomValue(optimizationRuntimeAtom).latestSceneStats
		?.currentSceneBytes
	return isCurrent ? null : sceneDownloadBytes(publishedBytes, savedExtras)
}

/**
 * The model size a surface shows as what publishing now would ship. Beside a
 * live size only a measured projection counts: the resolved figure falls back
 * to the published file, which would print the live size twice.
 */
export function nextPublishModelBytes(
	liveBytes: null | number,
	resolvedModelBytes: null | number | undefined,
	projectedModelBytes: null | number
): null | number | undefined {
	return liveBytes === null ? resolvedModelBytes : projectedModelBytes
}

/**
 * What a projected size can leave out, as a surface names it after the size
 * ("1.2 MB + GPU textures") and explains it: each is measured only by
 * publishing, or by a bake that takes seconds.
 */
export const SIZE_LEFT_OUT = {
	'GPU textures':
		'Faster loading on phones encodes textures when you publish, so their size is only known then.',
	'studio finish':
		'The studio finish is drawn when you publish, so its size is only known once it is drawn. Lighting › Studio finish draws it now.'
} as const

export type SizePartLeftOut = keyof typeof SIZE_LEFT_OUT

/** What follows a size that leaves `parts` out: " + GPU textures", or nothing. */
export const leftOutSuffix = (parts: readonly SizePartLeftOut[]) =>
	parts.map((part) => ` + ${part}`).join('')

/** Why a size leaves `parts` out, and that the rest is exact. */
export const leftOutExplanation = (parts: readonly SizePartLeftOut[]) =>
	`${parts.map((part) => SIZE_LEFT_OUT[part]).join(' ')} The rest is exact.`

/**
 * Whether the size shown leaves out GPU texture encoding: a projection, for a
 * scene whose publish will encode its textures by an amount only the encode
 * can tell.
 */
export function useSizeExcludesTextureEncoding(): boolean {
	const compressesTextures = useCompressesTexturesForGpu()
	const { optimizedSceneBytes, publishedEncoding } = useAtomValue(
		optimizationRuntimeAtom
	)
	return (
		compressesTextures &&
		typeof optimizedSceneBytes === 'number' &&
		!publishedEncoding
	)
}

/**
 * The studio finish the next publish ships: null when publish bakes nothing.
 * `key` names what it bakes, and `bytes` is the drawn finish publish encodes,
 * null until one is drawn, when only publishing can measure it.
 */
export interface NextPublishFinish {
	key: string
	bytes: ArrayBuffer | null
}

/**
 * Measures what the document on screen publishes at, by running publish's own
 * export without GPU texture encoding, so the size shown is in the geometry
 * codec publish will pick rather than a guess at one. With a studio finish
 * drawn, it measures the finish, as publish encodes it; one not drawn yet is
 * left out, and `useSizeExcludesStudioFinish` says so.
 *
 * Runs once the document settles: when a scene opens and after every pass,
 * and again whenever hydration clears the figure. A published scene whose
 * published file is current keeps the size its publish recorded, because that
 * is the file visitors get; once the model or its encoding changes, saved or
 * not, the next publish is the figure to show.
 *
 * Publisher only. The embed and preview routes never mount it.
 */
export function usePublishSizeProjection(finish: NextPublishFinish | null) {
	const model = useModelContext(true)
	const { optimizer } = model
	const loadId = model.status === 'ready' ? model.loadId : null
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const publishedFileIsCurrent = usePublishedFileIsCurrent()
	const [runtime, setRuntime] = useAtom(optimizationRuntimeAtom)
	const {
		isPending,
		passRevision,
		dracoReport,
		latestSceneStats,
		optimizedSceneBytes,
		publishedEncoding
	} = runtime

	// Only a publish stores a current size, and a revoke clears it.
	const isPublished = typeof latestSceneStats?.currentSceneBytes === 'number'
	const keepsPublishedSize = isPublished && publishedFileIsCurrent
	const canProject =
		optimizer.isReady && !isPending && loadId !== null && !keepsPublishedSize

	const geometry = useMemo(
		() => resolvePublishGeometryOptions(optimizations, dracoReport),
		[optimizations, dracoReport]
	)
	// The document, the finish and the encoding a projection describes.
	const finishState = finish
		? `${finish.key}:${finish.bytes?.byteLength ?? 'undrawn'}`
		: 'none'
	const key = `${loadId}:${passRevision}:${finishState}:${JSON.stringify(geometry)}`

	const keyRef = useRef(key)
	keyRef.current = key
	const canProjectRef = useRef(canProject)
	canProjectRef.current = canProject
	const optimizerRef = useRef(optimizer)
	optimizerRef.current = optimizer
	const publishedEncodingRef = useRef(publishedEncoding)
	publishedEncodingRef.current = publishedEncoding
	const finishBytesRef = useRef(finish?.bytes ?? null)
	finishBytesRef.current = finish?.bytes ?? null
	const measuredKeyRef = useRef<string | null>(null)

	const needsFigure = optimizedSceneBytes === null

	useEffect(() => {
		if (!canProject) {
			// Whatever is shown meanwhile (a published size) is not a projection
			// of this key, so the next chance to project measures again.
			measuredKeyRef.current = null
			setRuntime((prev) => {
				let next = prev
				// A projection this abandoned cannot clear its own flag.
				if (prev.isProjectingSceneBytes) {
					next = { ...next, isProjectingSceneBytes: false }
				}
				// Back to the published file being current, it is the figure again,
				// read from the stored stats once the projection is out of the way.
				if (
					keepsPublishedSize &&
					prev.optimizedSceneBytes !== null &&
					!prev.publishedEncoding
				) {
					next = { ...next, optimizedSceneBytes: null }
				}
				return next
			})
			return
		}
		if (measuredKeyRef.current === key && !needsFigure) return
		measuredKeyRef.current = key

		const isCurrent = () => keyRef.current === key && canProjectRef.current
		const encodingAtStart = publishedEncodingRef.current

		setRuntime((prev) => ({ ...prev, isProjectingSceneBytes: true }))
		void (async () => {
			try {
				const finishBytes = finishBytesRef.current
				const working = finishBytes
					? new Uint8Array(finishBytes)
					: await optimizerRef.current.getModel()
				if (!working) throw new Error('No model to measure')
				const bytes = await projectPublishedGlbBytes(working, geometry)
				if (!isCurrent()) return
				setRuntime((prev) => ({
					...prev,
					isProjectingSceneBytes: false,
					// A publish that landed meanwhile measured the real file. Otherwise
					// the projection replaces any earlier publish's figure, which no
					// longer describes what publishing would ship.
					...(prev.publishedEncoding !== encodingAtStart
						? {}
						: { optimizedSceneBytes: bytes, publishedEncoding: null })
				}))
			} catch (error) {
				if (!isCurrent()) return
				console.error('Failed to project the published size:', error)
				setRuntime((prev) => ({ ...prev, isProjectingSceneBytes: false }))
			}
		})()
	}, [canProject, keepsPublishedSize, key, needsFigure, geometry, setRuntime])
}
