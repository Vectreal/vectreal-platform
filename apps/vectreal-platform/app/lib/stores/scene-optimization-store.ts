import { atom } from 'jotai'
import { atomWithReset } from 'jotai/utils'

import {
	DEFAULT_PRESET_ID,
	optimizationPresets,
	originalPreset
} from '../../constants/optimizations'
import { materialEditsMatch } from '../domain/scene/material-edits'
import { materialsAtom } from './scene-settings-store'

import type {
	ComparedModel,
	KeptOriginalState,
	SceneOptimizationModalState,
	OptimizationState,
	SceneOptimizationRuntimeState
} from '../../types/scene-optimization'

const optimizationInitialState: OptimizationState = {
	optimizations: optimizationPresets[DEFAULT_PRESET_ID],
	optimizationPreset: DEFAULT_PRESET_ID,
	sourceSettings: originalPreset,
	derivedFrom: originalPreset,
	sourceMaterials: [],
	derivedMaterials: []
}

const optimizationRuntimeInitialState: SceneOptimizationRuntimeState = {
	isPending: false,
	isSceneSizeLoading: false,
	optimizedSceneBytes: null,
	isProjectingSceneBytes: false,
	clientSceneBytes: null,
	workingSceneBytes: null,
	optimizedTextureBytes: null,
	clientTextureBytes: null,
	lastSavedReportSignature: null,
	latestSceneStats: null,
	dracoReport: null,
	unmatchedMaterials: [],
	failedMaterials: null,
	publishedEncoding: null,
	passRevision: 0,
	savedPassRevision: 0
}

const optimizationModalInitialState: SceneOptimizationModalState = {
	isOpen: false,
	source: null
}

const optimizationAtom = atomWithReset<OptimizationState>(
	optimizationInitialState
)

/**
 * The settings that describe the document on screen, which is what a save, a
 * draft and the publish-time Draco repack must act on.
 */
const documentOptimizationsAtom = atom(
	(get) => get(optimizationAtom).derivedFrom
)

const optimizationRuntimeAtom = atomWithReset<SceneOptimizationRuntimeState>(
	optimizationRuntimeInitialState
)

const keptOriginalInitialState: KeptOriginalState = {
	keep: true,
	stored: null,
	saved: false,
	unreadable: false
}

const keptOriginalAtom = atom<KeptOriginalState>(keptOriginalInitialState)

/**
 * The source the author is holding to compare against, once it is built.
 * View state only: save, export and measuring keep reading the loaded model.
 */
const comparedModelAtom = atom<ComparedModel | null>(null)

/**
 * Whether the scene's material edits are not on the model yet: a derive
 * carrying them is on its way, or a pass could not put them on. Anything that
 * stores or hands over the model (a save, a publish, the sign-in draft)
 * waits, or it would store a model the settings do not describe.
 */
const isModelUpdatingAtom = atom(
	(get) =>
		!materialEditsMatch(
			get(materialsAtom),
			get(optimizationAtom).derivedMaterials
		)
)

const optimizationModalAtom = atomWithReset<SceneOptimizationModalState>(
	optimizationModalInitialState
)

export {
	comparedModelAtom,
	documentOptimizationsAtom,
	isModelUpdatingAtom,
	keptOriginalAtom,
	keptOriginalInitialState,
	optimizationModalAtom,
	optimizationModalInitialState,
	optimizationAtom,
	optimizationInitialState,
	optimizationRuntimeAtom,
	optimizationRuntimeInitialState
}
