import {
	DEFAULT_PRESET_ID,
	originalPreset
} from '../../../../constants/optimizations'
import { optimizationsMatch } from './optimization-inference'

import type { SceneManifestResponse } from '../../../../types/api'
import type {
	OptimizationPreset,
	OptimizationState,
	SceneOptimizationRuntimeState
} from '../../../../types/scene-optimization'
import type { MaterialOverride, Optimizations } from '@vctrl/core'

interface ManifestByteMetrics {
	sourcePackageBytes: null | number
	textureBytes: null | number
}

interface ExecuteOptimizationStateHydrationParams {
	manifest: SceneManifestResponse | null
	calculateManifestReferencedBytes: (
		manifest: SceneManifestResponse | null
	) => ManifestByteMetrics
	inferOptimizationPreset: (optimizations: Optimizations) => OptimizationPreset
	setOptimizationState: (
		updater: (prev: OptimizationState) => OptimizationState
	) => void
	setOptimizationRuntime: (
		next:
			| SceneOptimizationRuntimeState
			| ((prev: SceneOptimizationRuntimeState) => SceneOptimizationRuntimeState)
	) => void
	optimizationRuntimeInitialState: SceneOptimizationRuntimeState
	defaultOptimizations: Optimizations
	/**
	 * The optimizer already holds this scene's source: a scene this tab just
	 * saved, whose upload is still loaded. What the source and the document
	 * embody is then known here, not inferred from the saved settings.
	 */
	isSourceLoaded?: boolean
	/**
	 * The material edits the scene was saved with, which its saved document
	 * already carries.
	 */
	savedMaterials: MaterialOverride[]
}

export const executeOptimizationStateHydration = ({
	manifest,
	calculateManifestReferencedBytes,
	inferOptimizationPreset,
	setOptimizationState,
	setOptimizationRuntime,
	optimizationRuntimeInitialState,
	defaultOptimizations,
	isSourceLoaded = false,
	savedMaterials
}: ExecuteOptimizationStateHydrationParams) => {
	// Until a kept original loads, the saved document is the source, and it
	// carries the edits; the source a scene this tab just saved stays known.
	const materialState = isSourceLoaded
		? {}
		: { sourceMaterials: savedMaterials, derivedMaterials: savedMaterials }
	const persistedOptimizationSettings = manifest?.stats?.optimizationSettings
	const latestSceneStats = manifest?.stats ?? null
	const { sourcePackageBytes, textureBytes } =
		calculateManifestReferencedBytes(manifest)

	if (!persistedOptimizationSettings) {
		setOptimizationState((prev) => ({
			...prev,
			optimizationPreset: DEFAULT_PRESET_ID,
			optimizations: defaultOptimizations,
			...(isSourceLoaded
				? {}
				: { sourceSettings: originalPreset, derivedFrom: originalPreset }),
			...materialState
		}))

		setOptimizationRuntime({
			...optimizationRuntimeInitialState,
			isSceneSizeLoading: false,
			latestSceneStats,
			clientSceneBytes: sourcePackageBytes,
			clientTextureBytes: textureBytes
		})
		return
	}

	const inferredPreset = inferOptimizationPreset(persistedOptimizationSettings)

	// The saved document is the only source a reopened scene has, and it
	// already embodies the settings it was saved with: a save stores the
	// settings that produced its document. Only a scene saved as the original
	// is the untouched upload.
	//
	// Scenes saved before that rule may carry settings no pass applied. They
	// read as a saved version, which costs nothing: their document is lossless,
	// and they keep the publish-time Draco they had.
	const sourceSettings = optimizationsMatch(
		persistedOptimizationSettings,
		originalPreset
	)
		? originalPreset
		: persistedOptimizationSettings

	setOptimizationState((prev) => ({
		...prev,
		optimizationPreset: inferredPreset,
		optimizations: persistedOptimizationSettings,
		...(isSourceLoaded ? {} : { sourceSettings, derivedFrom: sourceSettings }),
		...materialState
	}))

	setOptimizationRuntime((prev) => ({
		...prev,
		isPending: false,
		isSceneSizeLoading: false,
		// The document a scene this tab just saved is still loaded, so what was
		// measured from it still describes it. Only publishing records a size
		// on the server, so nothing else would.
		...(isSourceLoaded
			? {}
			: {
					optimizedSceneBytes: null,
					optimizedTextureBytes: null,
					workingSceneBytes: null,
					publishedEncoding: null
				}),
		clientSceneBytes: sourcePackageBytes,
		clientTextureBytes: textureBytes,
		latestSceneStats,
		// A scene this tab just saved keeps what its save recorded, so a pass
		// that finished during that save stays unsaved; any other opens as saved.
		savedPassRevision: isSourceLoaded
			? prev.savedPassRevision
			: prev.passRevision
	}))
}
