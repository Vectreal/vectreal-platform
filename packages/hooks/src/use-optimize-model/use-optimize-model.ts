/* vectreal-core | vctrl/hooks
Copyright (C) 2024 Moritz Becker

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <http://www.gnu.org/licenses/>. */

import {
	buildAssetLookupKeys,
	normalizeAssetUri,
	toSerializedAssetBytes
} from '@vctrl/core'
import {
	type DedupOptions,
	ModelOptimizer,
	type NormalsOptions,
	type QuantizeOptions,
	type SimplifyOptions,
	type TextureCompressOptions,
	TextureCompressionError
} from '@vctrl/core/model-optimizer'
import { useCallback, useEffect, useReducer, useRef } from 'react'
import { Object3D } from 'three'

import { initialState, reducer } from './state'
import { useCalcOptimizationInfo } from './use-calc-optimization-info'
import { optimizeTextures } from './utils'

import type { JSONDocument } from '@gltf-transform/core'
import type {
	DracoCompressionReport,
	MaterialOverride,
	ServerSceneData
} from '@vctrl/core'
import type { MaterialMatchOptions } from '@vctrl/core/material-overrides'

/** Optimizer state produced inside the geometry Web Worker. */
export interface WorkerResultMeta {
	appliedOptimizations: string[]
	dracoReport?: DracoCompressionReport
}

/**
 * Custom React hook for optimizing 3D models using the ModelOptimizer from @vctrl/core.
 *
 * This hook provides a React-friendly interface to advanced model optimization capabilities,
 * including mesh simplification, deduplication, quantization, normal optimization, and texture compression.
 * It manages the optimization state and provides callbacks for each optimization operation.
 *
 * **Features:**
 * - Mesh simplification using MeshoptSimplifier
 * - Geometry deduplication to remove redundant data
 * - Vertex attribute quantization to reduce file size
 * - Normal vector optimization
 * - Texture compression (browser-native via OffscreenCanvas)
 * - Progress tracking and error handling
 * - Optimization reports with before/after metrics
 *
 * Every method runs on the calling thread. To move the geometry passes off the main
 * thread, run this hook inside a worker you own and hand the result back through
 * `loadFromGlbBuffer(bytes, meta)`, as the Vectreal Platform does.
 *
 * @example
 * const optimizer = useOptimizeModel()
 *
 * // Load a GLB into the optimizer
 * await optimizer.loadFromGlbBuffer(glbBytes)
 *
 * // quality is a 0-100 scale
 * await optimizer.texturesOptimization({ targetFormat: 'webp', quality: 80 })
 *
 * // Syncing the result back into the viewer is `applyOptimization`, which lives on
 * // the object useLoadModel(optimizer) returns, not on this hook.
 *
 * @returns Object containing optimization methods, state, and report data
 */
const useOptimizeModel = () => {
	// Manage state with useReducer for complex state transitions
	const [state, dispatch] = useReducer(reducer, initialState)
	const { report, error, loading } = state

	// Calculate optimization statistics (file size reduction, etc.)
	const { info, reset: resetInfo } = useCalcOptimizationInfo(state)

	// Store the ModelOptimizer instance in a ref to persist across renders
	const optimizerRef = useRef<ModelOptimizer>(new ModelOptimizer())

	/**
	 * Initialize the optimizer and set up progress tracking.
	 * Cleanup function resets the optimizer when component unmounts.
	 */
	useEffect(() => {
		const optimizer = optimizerRef.current

		// Set up progress callback for optimization operations
		// Can be extended to dispatch progress updates to state if needed
		// TODO: dispatch({ type: 'UPDATE_PROGRESS', payload: progress })
		// optimizer.onProgress((progress: OperationProgress) => {
		// })

		// Cleanup: reset optimizer when component unmounts
		return () => {
			optimizer.reset()
		}
	}, [])

	/**
	 * Loads a Three.js Object3D model into the optimizer for processing.
	 * Converts the Three.js scene to glTF format and generates an initial optimization report.
	 *
	 * @param model - The Three.js Object3D scene to optimize
	 * @returns Promise that resolves when the model is loaded and ready for optimization
	 */
	const load = useCallback(async (model: Object3D): Promise<void> => {
		dispatch({ type: 'LOAD_START' })

		try {
			const optimizer = optimizerRef.current

			// Convert Three.js scene to glTF document for optimization
			await optimizer.loadFromThreeJS(model)

			const report = await optimizer.getReport()
			dispatch({
				type: 'LOAD_SUCCESS',
				payload: { report }
			})
		} catch (err) {
			dispatch({ type: 'LOAD_ERROR', payload: err as Error })
			console.error('Error loading model:', err)
		}
	}, [])

	const loadFromServerSceneData = useCallback(
		async (sceneData: ServerSceneData): Promise<void> => {
			dispatch({ type: 'LOAD_START' })

			try {
				// A scene loaded from a published GLB carries no editor glTF
				// document. The optimizer works on that document, so there is
				// nothing to ingest - and the casts below would otherwise turn null
				// into an opaque failure deep inside glTF-Transform.
				if (!sceneData.gltfJson) {
					throw new Error(
						'Cannot optimize a scene loaded from a published GLB: it has no glTF document.'
					)
				}

				const optimizer = optimizerRef.current

				// Build a lookup from asset fileName (and its variants) → asset entry,
				// so we can resolve each URI referenced in the GLTF JSON to its bytes.
				const assetLookup = new Map<
					string,
					(typeof sceneData.assetData)[string]
				>()
				for (const asset of Object.values(sceneData.assetData ?? {})) {
					for (const key of buildAssetLookupKeys(asset.fileName)) {
						assetLookup.set(key, asset)
					}
				}

				// Key resources by the EXACT URI string present in the GLTF JSON so
				// that @gltf-transform/core's readJSON() can perform a direct lookup
				// without any URI normalisation on its side.
				const resources: Record<string, Uint8Array<ArrayBuffer>> = {}
				const gltfDoc = sceneData.gltfJson as unknown as {
					images?: Array<{ uri?: string }>
					buffers?: Array<{ uri?: string }>
				}
				const referencedUris: string[] = [
					...(gltfDoc.images ?? [])
						.map((i) => i.uri)
						.filter((u): u is string => !!u && !u.startsWith('data:')),
					...(gltfDoc.buffers ?? [])
						.map((b) => b.uri)
						.filter((u): u is string => !!u && !u.startsWith('data:'))
				]

				for (const uri of referencedUris) {
					const normalized = normalizeAssetUri(uri)
					const basename = normalized.split('/').pop() || normalized
					const asset =
						assetLookup.get(uri) ??
						assetLookup.get(normalized) ??
						assetLookup.get(basename)
					if (asset) {
						resources[uri] = toSerializedAssetBytes(
							asset
						) as Uint8Array<ArrayBuffer>
					}
				}

				const jsonDocument = {
					json: sceneData.gltfJson as unknown as JSONDocument['json'],
					resources
				}

				await optimizer.loadFromJSON(jsonDocument)

				const report = await optimizer.getReport()
				dispatch({
					type: 'LOAD_SUCCESS',
					payload: { report }
				})
			} catch (err) {
				dispatch({ type: 'LOAD_ERROR', payload: err as Error })
				console.error('Error loading server scene into optimizer:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * Replaces the optimizer's document with the GLB bytes returned by the Web
	 * Worker.
	 *
	 * `meta` carries the worker optimizer's own state — which steps it kept and
	 * what Draco compression would save. That state dies with the worker and
	 * can't be recovered from the GLB, so it has to be transplanted onto this
	 * instance before the report is built.
	 */
	const loadFromGlbBuffer = useCallback(
		async (
			buffer: Uint8Array,
			meta?: WorkerResultMeta,
			options?: { preserveBaseline?: boolean }
		): Promise<void> => {
			dispatch({ type: 'LOAD_START' })
			try {
				// Explicit rather than inferred from `meta`: this is also the
				// fresh-model load path, where re-deriving the baseline is correct.
				// A derivation keeps the baseline and is dropped by the core if
				// another model was loaded while it was parsed.
				if (options?.preserveBaseline) {
					await optimizerRef.current.replaceDocument(buffer)
				} else {
					await optimizerRef.current.loadFromBuffer(buffer)
				}

				// Always written, never conditionally: this optimizer instance is
				// long-lived, so a load without meta (a fresh model, or a plain byte
				// sync) would otherwise inherit the previous pass's steps and Draco
				// report and describe the new document with the old one's results.
				optimizerRef.current.setAppliedOptimizations(
					meta?.appliedOptimizations ?? []
				)
				optimizerRef.current.setDracoReport(meta?.dracoReport ?? null)

				const report = await optimizerRef.current.getReport()
				dispatch({ type: 'LOAD_SUCCESS', payload: { report } })
			} catch (err) {
				dispatch({ type: 'LOAD_ERROR', payload: err as Error })
				console.error('Error loading GLB buffer into optimizer:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * Puts the model back exactly as it was loaded, dropping every optimization
	 * since. Start each pass here and its result depends only on the original
	 * and that pass's settings, never on what ran before it.
	 */
	const restoreSource = useCallback(async (): Promise<void> => {
		dispatch({ type: 'LOAD_START' })
		try {
			await optimizerRef.current.restoreSource()
			const report = await optimizerRef.current.getReport()
			dispatch({ type: 'LOAD_SUCCESS', payload: { report } })
		} catch (err) {
			dispatch({ type: 'LOAD_ERROR', payload: err as Error })
			throw err
		}
	}, [])

	/**
	 * Writes material edits onto the working document, in place, and returns
	 * the ones that found no material. Call it right after `restoreSource`, so
	 * every later step works on the edited materials.
	 */
	const applyMaterialOverrides = useCallback(
		(
			overrides: readonly MaterialOverride[],
			options?: MaterialMatchOptions
		): MaterialOverride[] =>
			optimizerRef.current.applyMaterialOverrides(overrides, options),
		[]
	)

	/**
	 * States the original of a model that was loaded already optimized, such as
	 * a restored draft, so later passes start from it. The document on screen
	 * is unchanged; the report's baseline moves to the original.
	 */
	const setSource = useCallback(async (bytes: Uint8Array): Promise<void> => {
		// Not ready while the source is replaced, like every other operation
		// here, so no pass can start from the source being retired.
		dispatch({ type: 'LOAD_START' })
		try {
			await optimizerRef.current.setSource(bytes)
		} catch (err) {
			dispatch({ type: 'LOAD_ERROR', payload: err as Error })
			throw err
		}
		// Rejects only if the source was not stated: once it was, a report
		// that fails says nothing about the source, and a caller relabeling
		// it as not stated would describe a source the optimizer does not hold.
		try {
			const report = await optimizerRef.current.getReport()
			dispatch({ type: 'LOAD_SUCCESS', payload: { report } })
		} catch (err) {
			dispatch({ type: 'LOAD_ERROR', payload: err as Error })
		}
	}, [])

	/** The model as it was loaded, as GLB bytes, or null before a load. */
	const getSource = useCallback(
		(): Uint8Array | null => optimizerRef.current.getBaseline().source,
		[]
	)

	/** Load a GLTF (JSON) model directly from raw bytes + asset map, preserving original texture names. */
	const loadFromGLTFWithAssets = useCallback(
		async (
			gltfBytes: Uint8Array,
			assets: Map<string, Uint8Array>
		): Promise<void> => {
			dispatch({ type: 'LOAD_START' })
			try {
				await optimizerRef.current.loadFromGLTFWithAssets(gltfBytes, assets)
				const report = await optimizerRef.current.getReport()
				dispatch({ type: 'LOAD_SUCCESS', payload: { report } })
			} catch (err) {
				dispatch({ type: 'LOAD_ERROR', payload: err as Error })
				console.error('Error loading GLTF with assets into optimizer:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * Simplifies the loaded model by reducing polygon count using MeshoptSimplifier.
	 * This reduces file size and improves rendering performance while maintaining visual quality.
	 *
	 * @param options - Configuration options for simplification
	 * @param options.ratio - Target ratio of triangles to keep (0.0-1.0). Default: 0.5
	 * @param options.error - Maximum allowed error threshold. Default: 0.001
	 * @returns Promise that resolves when simplification is complete, or at once when no model is loaded
	 * @throws The pass's own error when it fails
	 */
	const simplifyOptimization = useCallback(
		async (options?: SimplifyOptions): Promise<void> => {
			// Guard: ensure a model is loaded before attempting optimization
			if (!optimizerRef.current.hasModel()) return

			try {
				// Apply mesh simplification
				await optimizerRef.current.simplify(options)

				// Generate updated report with new metrics
				const report = await optimizerRef.current.getReport()

				// Update state with optimized model
				dispatch({
					type: 'LOAD_SUCCESS',
					payload: {
						report
					}
				})
			} catch (err) {
				console.error('Simplification failed:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * De-duplicates geometry and material data in the model.
	 * Removes redundant vertices, primitives, and other duplicate data to reduce file size.
	 *
	 * @param options - Configuration options for deduplication
	 * @returns Promise that resolves when deduplication is complete, or at once when no model is loaded
	 * @throws The pass's own error when it fails
	 */
	const dedupOptimization = useCallback(
		async (options?: DedupOptions): Promise<void> => {
			// Guard: ensure a model is loaded before attempting optimization
			if (!optimizerRef.current.hasModel()) return

			try {
				// Remove duplicate geometry and material data
				await optimizerRef.current.deduplicate(options)

				// Generate updated report
				const report = await optimizerRef.current.getReport()

				// Update state with optimized model
				dispatch({
					type: 'LOAD_SUCCESS',
					payload: { report }
				})
			} catch (err) {
				console.error('Deduplication failed:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * Quantizes vertex attributes (positions, normals, UVs) to use fewer bits.
	 * Reduces file size with minimal visual quality loss by storing data with lower precision.
	 *
	 * @param options - Per-attribute bit depths: `quantizePosition`, `quantizeNormal`,
	 * `quantizeColor`, `quantizeTexcoord`. Defaults come from glTF-Transform `quantize()`
	 * (position 14, normal 10, color 8, texcoord 12).
	 * @returns Promise that resolves when quantization is complete, or at once when no model is loaded
	 * @throws The pass's own error when it fails
	 */
	const quantizeOptimization = useCallback(
		async (options?: QuantizeOptions): Promise<void> => {
			// Guard: ensure a model is loaded before attempting optimization
			if (!optimizerRef.current.hasModel()) return

			try {
				// Apply vertex attribute quantization
				await optimizerRef.current.quantize(options)

				// Generate updated report
				const report = await optimizerRef.current.getReport()

				// Update state with optimized model
				dispatch({
					type: 'LOAD_SUCCESS',
					payload: { report }
				})
			} catch (err) {
				console.error('Quantization failed:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * Optimizes normal vectors in the model.
	 * Can remove, generate, or clean up normal data to improve rendering quality or reduce file size.
	 *
	 * @param options - Configuration options for normal optimization
	 * @returns Promise that resolves when normal optimization is complete, or at once when no model is loaded
	 * @throws The pass's own error when it fails
	 */
	const normalsOptimization = useCallback(
		async (options?: NormalsOptions): Promise<void> => {
			// Guard: ensure a model is loaded before attempting optimization
			if (!optimizerRef.current.hasModel()) return

			try {
				// Apply normal vector optimizations
				await optimizerRef.current.optimizeNormals(options)

				// Generate updated report
				const report = await optimizerRef.current.getReport()

				// Update state with optimized model
				dispatch({
					type: 'LOAD_SUCCESS',
					payload: { report }
				})
			} catch (err) {
				console.error('Normals optimization failed:', err)
				throw err
			}
		},
		[]
	)

	/**
	 * Compresses textures in the model using browser-native OffscreenCanvas encoding.
	 * Significantly reduces file size while maintaining visual quality. No server call is made.
	 *
	 * Rejects when compression fails. A partial `TextureCompressionError`
	 * (`isPartial`) means the textures that did compress were committed, and
	 * `report` already describes them; the rest are as they were.
	 *
	 * @param options - Configuration options for texture compression
	 * @param options.targetFormat - Target compression format ('webp' | 'jpeg' | 'png')
	 * @param options.quality - Compression quality (0-100)
	 * @returns Promise that resolves when texture compression is complete
	 * @throws Error if OffscreenCanvas is unavailable, the browser cannot write
	 * `targetFormat` (Safari cannot write WebP; ask `canEncodeImage` first), or
	 * encoding fails
	 */
	const texturesOptimization = useCallback(
		async (options?: TextureCompressOptions): Promise<void> => {
			try {
				// Browser encoder is injected automatically via createBrowserTextureEncoder
				await optimizeTextures(optimizerRef.current, options)

				// Generate updated report
				const report = await optimizerRef.current.getReport()

				// Update state with optimized model
				dispatch({
					type: 'LOAD_SUCCESS',
					payload: { report }
				})
			} catch (err) {
				console.error('Texture optimization failed:', err)
				// A partial failure committed the textures that compressed, so the
				// report has to describe them. Its own failure must not replace
				// the error the caller is owed.
				if (err instanceof TextureCompressionError && err.isPartial) {
					try {
						const report = await optimizerRef.current.getReport()
						dispatch({ type: 'LOAD_SUCCESS', payload: { report } })
					} catch {
						// The pass's own error, rethrown below, is the one to report.
					}
				}
				// Re-throw to allow caller to handle compression failures
				throw err
			}
		},
		[]
	)

	/**
	 * Exports the current optimized model as a binary Uint8Array.
	 * The model is exported in glTF binary (.glb) format.
	 *
	 * @returns Promise that resolves with the model binary, or null if no model is loaded
	 * @throws The export's own error when a loaded model cannot be written
	 */
	const getModel = useCallback(async (): Promise<Uint8Array | null> => {
		if (!optimizerRef.current.hasModel()) return null
		return optimizerRef.current.export()
	}, [])

	const getDocument = useCallback(() => {
		if (!optimizerRef.current.hasModel()) {
			return null
		}

		return optimizerRef.current.document
	}, [])

	const isReady = Boolean(getDocument()) && !loading

	/**
	 * Resets the optimizer to its initial state.
	 * Clears the loaded model, all optimization data, reports, and calculated info.
	 */
	const reset = useCallback((): void => {
		// Reset the core optimizer instance
		optimizerRef.current.reset()

		// Reset React state to initial values
		dispatch({ type: 'RESET' })

		// Reset calculated optimization info
		resetInfo()
	}, [resetInfo])

	return {
		/**
		 * Loads a Three.js Object3D model into the optimizer.
		 * Converts the scene to glTF format and generates an initial optimization report.
		 *
		 * @param model - The Three.js Object3D model to load
		 * @returns Promise that resolves when the model is loaded
		 */
		load,

		loadFromServerSceneData,

		loadFromGlbBuffer,

		loadFromGLTFWithAssets,

		restoreSource,

		applyMaterialOverrides,

		setSource,

		getSource,

		/**
		 * Retrieves the current model as a binary Uint8Array in glTF (.glb) format.
		 *
		 * @returns Promise that resolves with the model binary or null if no model is loaded
		 * @throws The export's own error when a loaded model cannot be written
		 */
		getModel,

		isReady,

		/**
		 * Exposes the underlying ModelOptimizer document instance for advanced use cases.
		 */
		_getDocument: getDocument, // Expose document for advanced use cases --- IGNORE ---

		/**
		 * Resets the optimizer, clearing all model data, reports, and state.
		 */
		reset,

		/**
		 * The error from the last load, restore or source change that failed, or
		 * whose report could not be read afterwards; otherwise null. Optimization
		 * steps report a failure by rejecting, not here.
		 */
		error,

		/**
		 * Boolean indicating if an optimization operation is currently in progress.
		 */
		loading,

		/**
		 * Detailed optimization report containing metrics about the model
		 * (vertex count, triangle count, file size, etc.) before and after optimizations.
		 */
		report, // Keep report in state for direct access --- IGNORE ---

		/**
		 * Calculated optimization information including file size reduction percentages
		 * and comparative metrics.
		 */
		info,

		/**
		 * Simplifies the model by reducing polygon count using MeshoptSimplifier.
		 * Maintains visual quality while improving performance.
		 *
		 * @param options - Simplification options (ratio, error threshold)
		 * @returns Promise that resolves when simplification is complete, or at once when no model is loaded
		 * @throws The pass's own error when it fails
		 */
		simplifyOptimization,

		/**
		 * Removes duplicate vertices, primitives, and other redundant data.
		 * Reduces file size without affecting visual appearance.
		 *
		 * @param options - Deduplication options
		 * @returns Promise that resolves when deduplication is complete, or at once when no model is loaded
		 * @throws The pass's own error when it fails
		 */
		dedupOptimization,

		/**
		 * Quantizes vertex attributes to use fewer bits per value.
		 * Reduces file size with minimal visual quality loss.
		 *
		 * @param options - Quantization options (bit depth)
		 * @returns Promise that resolves when quantization is complete, or at once when no model is loaded
		 * @throws The pass's own error when it fails
		 */
		quantizeOptimization,

		/**
		 * Optimizes normal vectors by removing, generating, or cleaning up normal data.
		 *
		 * @param options - Normal optimization options
		 * @returns Promise that resolves when optimization is complete, or at once when no model is loaded
		 * @throws The pass's own error when it fails
		 */
		normalsOptimization,

		/**
		 * Compresses textures using browser-native OffscreenCanvas encoding.
		 * No server call is made. Writes only formats the browser's canvas can:
		 * Safari cannot write WebP, which `canEncodeImage` reports.
		 *
		 * @param options - Texture compression options (targetFormat, quality, resize)
		 * @returns Promise that resolves when compression is complete
		 * @throws Error if OffscreenCanvas is unavailable, the browser cannot write
		 * `targetFormat`, or encoding fails
		 */
		texturesOptimization
	}
}

export default useOptimizeModel
