import { modelFormatForFileName } from '@vctrl/core/model-formats'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useSetAtom } from 'jotai/react'
import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { useConsent } from '../../components/consent/consent-context'
import { applyModelCamerasAtom } from '../../components/publisher/use-model-camera-import'
import { buildSceneUploadFailedAnalyticsProps } from '../../lib/domain/analytics/scene-events'
import { getSceneNameFromFileName } from '../../lib/domain/scene'
import {
	getUploadLoadErrorMessage,
	missingTexturesNotice,
	uploadLoadErrorLink
} from '../../lib/domain/scene/scene-load-error-messages'
import { clearPendingSceneDraft } from '../../lib/persistence/pending-scene-idb'
import { usePostHog } from '../../lib/posthog/posthog-react'
import {
	currentSceneIdAtom,
	sceneMetaAtom,
	sceneMetaInitialState
} from '../../lib/stores/publisher-config-store'
import { modelCamerasAtom } from '../../lib/stores/publisher-config-store'
import { useResetSceneState } from './use-scene-settings'

import type {
	InputFileOrDirectory,
	ModelSource,
	StructuredLoadError
} from '@vctrl/hooks/use-load-model'

/** What a person can add to an empty stage: their own files, or a model at a URL. */
export type AddedModelSource = Extract<ModelSource, { kind: 'files' | 'url' }>

/**
 * Everything that happens when a model is added to the stage: dropped,
 * picked, or opened from a URL (a sample, an example scene, a generated
 * variant).
 *
 * Written as one function on purpose. Before, these steps were spread across
 * four subscriptions to a global event bus, and a load that ended early (no
 * supported file, two models in one folder) simply skipped the ones that would
 * have cleared the loading flag. Here the order is the order you read.
 *
 * A URL goes to the loader as a URL, not fetched here first: the download is
 * then the loader's `fetching` phase, so the stage shows one loading state
 * from the click on, and a newer load or a reset cancels it like any other.
 */
export function useSceneUpload() {
	const model = useModelContext()
	const { load } = model
	const posthog = usePostHog()
	const { consent } = useConsent()
	const resetSceneState = useResetSceneState()
	const setSceneMeta = useSetAtom(sceneMetaAtom)
	const setCurrentSceneId = useSetAtom(currentSceneIdAtom)
	const setModelCameras = useSetAtom(modelCamerasAtom)
	const applyModelCameras = useSetAtom(applyModelCamerasAtom)

	/** What is being opened, for the loading surface's title; null for a drop. */
	const [opening, setOpening] = useState<{
		readonly label: string
		readonly kind: AddedModelSource['kind']
	} | null>(null)
	// Which open the subject belongs to, so only that open clears it.
	const lastOpen = useRef(0)

	const openModel = useCallback(
		async (
			source: AddedModelSource,
			{
				label,
				failureMessage,
				importModelCameras = true
			}: {
				/** What is being opened, for the loading surface: "Downloading Rocket". */
				label?: string
				/** The caller's own words for a failure it knows more about; null for the loader's. */
				failureMessage?: (error: StructuredLoadError | null) => string | null
				/**
				 * Whether the model's own cameras become scene cameras. Off for a
				 * scene that brings its own settings, such as an example.
				 */
				importModelCameras?: boolean
			} = {}
		) => {
			const startedAt = Date.now()

			const thisOpen = ++lastOpen.current
			setOpening(label ? { label, kind: source.kind } : null)
			// The model this open loads reports its own cameras during the load.
			setModelCameras({
				cameras: [],
				reported: false,
				import: importModelCameras ? 'loading' : 'none'
			})
			const result = await load(source)
			// Before the currency check: a newer open has set its own, and a
			// saved scene's load, which does not come through here, has none.
			if (lastOpen.current === thisOpen) setOpening(null)

			/*
			  A newer load took the stage: a scene opened from the list while a
			  sample downloaded, a second drop. Everything below would describe
			  this model over that one, so none of it runs.
			*/
			if (!result.stillCurrent()) return result

			// Cancelled by a reset or the caller's signal: nothing went wrong,
			// so nothing is said.
			if (result.status === 'empty') return result

			if (result.status !== 'ready') {
				const message =
					failureMessage?.(result.error) ??
					getUploadLoadErrorMessage(result.error)
				const link = uploadLoadErrorLink(result.error)
				/*
				  A link under the sentence rather than the toast's action button,
				  which sits beside it and squeezed the sentence into a column a
				  few words wide. It is a navigation, so it is a link.
				*/
				toast.error(
					message,
					link
						? {
								description: (
									<Link to={link.to} className="underline underline-offset-2">
										{link.label}
									</Link>
								)
							}
						: undefined
				)

				if (consent?.analytics && result.error) {
					posthog?.capture(
						'scene_upload_failed',
						buildSceneUploadFailedAnalyticsProps(result.error, message)
					)
				}
				return result
			}

			// Everything below replaces what the previous model left behind, and none
			// of it runs until there is a model to replace it with, so a folder with
			// two models in it, or with none, costs nothing.
			//
			// A drop always starts a new unsaved scene: the stage only takes a drop
			// while it is empty, so there is nothing to merge with.
			await clearPendingSceneDraft()
			// A scene opened while the draft cleared is the one on stage now.
			if (!result.stillCurrent()) return result
			resetSceneState()
			setCurrentSceneId(null)
			// The new scene stands: cameras reported during the ingest go in now,
			// and ones reported later go in when they arrive.
			if (importModelCameras) {
				setModelCameras((previous) => ({ ...previous, import: 'ready' }))
				applyModelCameras()
			}

			// Replace rather than merge: a dropped file is new content, so keeping
			// the previous thumbnail would both show the wrong image and let the
			// save flow re-link it onto this model.
			setSceneMeta({
				...sceneMetaInitialState,
				name: getSceneNameFromFileName(result.file.name)
			})

			/*
			  One toast either way. A glTF that opened without some of its
			  images is loaded, so it is not an error, but "Loaded" alone would
			  leave the grey surfaces unexplained.
			*/
			const notice = missingTexturesNotice(result.file, {
				fromDisk: source.kind === 'files'
			})
			if (notice) toast.warning(notice)
			else toast.success(`Loaded ${result.file.name}`)

			/*
			  Counted with or without consent: see `cookieless-events.ts`. The
			  format comes from the accepted list rather than the file name,
			  which without a dot would be sent whole.
			*/
			posthog?.capture('scene_upload_succeeded', {
				file_format: modelFormatForFileName(result.file.name)?.id ?? 'unknown',
				duration_ms: Date.now() - startedAt
			})

			return result
		},
		[
			applyModelCameras,
			consent?.analytics,
			load,
			posthog,
			resetSceneState,
			setCurrentSceneId,
			setModelCameras,
			setSceneMeta
		]
	)

	const uploadFiles = useCallback(
		(files: InputFileOrDirectory) => openModel({ kind: 'files', files }),
		[openModel]
	)

	/*
	  Named only while the loader is loading that kind of source. A saved
	  scene's load supersedes an open without coming through here, and the
	  open it replaced can still be parsing: its name must not title the scene.
	*/
	const subject =
		opening && model.status === 'loading' && model.source === opening.kind
			? opening.label
			: null

	return { openModel, uploadFiles, subject }
}
