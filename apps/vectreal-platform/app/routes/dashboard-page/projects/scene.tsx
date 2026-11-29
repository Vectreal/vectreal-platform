import { Button } from '@shared/components/ui/button'
import { useLoadModel, useLoadProgress } from '@vctrl/hooks/use-load-model'
import { useCallback, useMemo } from 'react'
import { data, useNavigate } from 'react-router'

import {
	InlineEditableMetadataField,
	SceneAside,
	ScenePreviewOverlay,
	SceneRenderFailure,
	SceneShadowNote
} from '../../../components/dashboard'
import { DetailPanelSection } from '../../../components/layout-components'
import SceneEmbedViewer from '../../../components/scene-embed/scene-embed-viewer'
import { useAppColorScheme } from '../../../hooks/use-app-color-scheme'
import { useSceneMetadata } from '../../../hooks/use-scene-metadata'
import { loadAuthenticatedSession } from '../../../lib/domain/auth/auth-loader.server'
import { toSceneRef } from '../../../lib/domain/dashboard/dashboard-confirmation'
import { resolveSceneMembership } from '../../../lib/domain/dashboard/dashboard-permissions.server'
import {
	canDeleteScene,
	canUpdateScene
} from '../../../lib/domain/dashboard/scene-detail-capabilities'
import { buildTextureThumbnailUrls } from '../../../lib/domain/dashboard/scene-texture-thumbnails'
import { buildInternalPreviewPath } from '../../../lib/domain/embed/embed-snippet'
import {
	buildDraftFinishManifest,
	buildInlineEmbedManifest,
	EmbedSettingsReadFailure
} from '../../../lib/domain/embed/inline-embed-manifest.server'
import { getProject } from '../../../lib/domain/project/project-repository.server'
import { sceneSourceFromManifest } from '../../../lib/domain/scene/client/embed-manifest-payload'
import { forwardSceneAction } from '../../../lib/domain/scene/client/post-scene-action'
import {
	buildPreviewAssetUrl,
	buildPreviewSceneEndpoint
} from '../../../lib/domain/scene/client/preview-scene-endpoint'
import { useSceneModel } from '../../../lib/domain/scene/client/use-scene-model'
import {
	selectEmbedServableAssets,
	sideAssetIds
} from '../../../lib/domain/scene/embed-asset-policy'
import { isPublishedShadowNotStored } from '../../../lib/domain/scene/ground-bake-note'
import { sceneEnvironmentBytes } from '../../../lib/domain/scene/scene-environment-bytes'
import {
	DASHBOARD_SCENE_LOAD_ERROR_HEADING,
	getDashboardSceneLoadErrorMessage
} from '../../../lib/domain/scene/scene-load-error-messages'
import { shouldShowLoadingThumbnail } from '../../../lib/domain/scene/scene-presentation'
import { parseSceneRouteParams } from '../../../lib/domain/scene/scene-route-params'
import { groupSceneFiles } from '../../../lib/domain/scene/scene-stored-files'
import {
	getScene,
	getSceneFolderAncestry
} from '../../../lib/domain/scene/server/scene-folder-repository.server'
import { readEmbedSceneSettings } from '../../../lib/domain/scene/server/scene-manifest.server'
import { getPublishedScenePreview } from '../../../lib/domain/scene/server/scene-preview-repository.server'
import { sceneSettingsService } from '../../../lib/domain/scene/server/scene-settings-service.server'
import { shouldRevalidateForRouteParams } from '../../../lib/navigation/dashboard-route-behavior'
import { toViewerLoadingThumbnail } from '../../../lib/viewer/viewer-loading-thumbnail'
import { Route } from './+types/scene'

import type { SceneEmbedManifestResponse } from '../../../types/api'
import type { SceneDetailsSummary } from '../../../types/dashboard'
import type { ModelSource } from '@vctrl/hooks/use-load-model'
import type { ShouldRevalidateFunction } from 'react-router'

/** A linked asset row as the scene page lists it. */
function toStoredFile(asset: {
	id: string
	name: string
	type: string
	fileSize: number | null
	mimeType: string | null
}) {
	return {
		id: asset.id,
		name: asset.name,
		type: asset.type,
		fileSize: asset.fileSize ?? null,
		mimeType: asset.mimeType ?? null
	}
}

export async function loader({ request, params }: Route.LoaderArgs) {
	const parsedParams = parseSceneRouteParams(params)
	if (!parsedParams.ok) {
		// A malformed id names no scene, so it is the same 404 as an unknown
		// one rather than a uuid cast failing in Postgres.
		throw parsedParams.reason === 'missing'
			? new Response('Project ID and Scene ID are required', { status: 400 })
			: new Response('Scene not found', { status: 404 })
	}

	const { projectId, sceneId } = parsedParams.value

	const { user } = await loadAuthenticatedSession(request)

	// Fetch project and scene data
	const [project, scene] = await Promise.all([
		getProject(projectId, user.id),
		getScene(sceneId, user.id)
	])

	if (!project) {
		throw new Response('Project not found', { status: 404 })
	}

	if (!scene) {
		throw new Response('Scene not found', { status: 404 })
	}

	const [
		folderPath,
		stats,
		storedAssets,
		membership,
		publishedMeta,
		settingsData
	] = await Promise.all([
		scene.folderId
			? getSceneFolderAncestry(scene.folderId, user.id)
			: Promise.resolve([]),
		sceneSettingsService.getSceneStats(sceneId).catch(() => null),
		sceneSettingsService.getSceneAssetRecords(sceneId),
		/*
		  Scene-scoped rather than `buildDashboardCapabilities` over every
		  organization the user belongs to: this page gates two affordances, and
		  this is the resolver `CLAUDE.md` names for a scene actor. The table it
		  feeds is the same one the endpoints enforce with.
		*/
		resolveSceneMembership(sceneId, user.id),
		getPublishedScenePreview(projectId, sceneId),
		readEmbedSceneSettings(sceneId).catch(
			(error: unknown) => new EmbedSettingsReadFailure(error)
		)
	])

	/*
	  A published scene shows what a visitor gets, from the manifest an embed
	  receives, inline so the viewer starts on hydration. A draft shows the
	  studio finish saved with it while that is current, and otherwise loads
	  the working scene from the server.
	*/
	const finish = publishedMeta
		? null
		: await sceneSettingsService.resolveSceneFinish(sceneId).catch(() => null)
	const manifest = publishedMeta
		? await buildInlineEmbedManifest(request, {
				projectId,
				sceneId,
				previewScene: publishedMeta,
				settingsData,
				token: null,
				allowUnsignedWithoutToken: true
			})
		: finish
			? await buildDraftFinishManifest(request, {
					projectId,
					sceneId,
					finish: finish.asset,
					settingsData
				})
			: null
	// Null only when the read failed, so the toggle can tell "unknown" apart
	// from "nothing stored".
	const presentation =
		settingsData instanceof EmbedSettingsReadFailure
			? null
			: (settingsData?.settings?.presentation ?? {})

	const shadowNotStored = isPublishedShadowNotStored({
		isPublished: Boolean(publishedMeta),
		manifest
	})

	const sceneAssets = storedAssets.assets
	/*
	  What an embed fetches beside the GLB, read the way the manifest and the
	  asset route read it, so the Live group lists exactly what visitors load.
	*/
	const servedIds =
		publishedMeta && !(settingsData instanceof EmbedSettingsReadFailure)
			? sideAssetIds(
					selectEmbedServableAssets({
						sceneId,
						publishedAssetId: publishedMeta.publishedAssetId,
						sceneAssets: settingsData?.assets ?? [],
						bakedShadowAssetId: settingsData?.settings?.shadows?.baked?.assetId,
						showsLoadingThumbnail: shouldShowLoadingThumbnail(
							settingsData?.settings?.presentation
						),
						hotspots: settingsData?.settings?.hotspots
					})
				)
			: new Set<string>()
	const { groups: fileGroups, storedBytes } = groupSceneFiles({
		published: publishedMeta
			? {
					id: publishedMeta.publishedAssetId,
					name: publishedMeta.publishedAssetName ?? 'scene.glb',
					type: 'model',
					fileSize: publishedMeta.publishedAssetSizeBytes ?? null,
					mimeType: publishedMeta.publishedAssetMimeType ?? null
				}
			: null,
		modelAssets: sceneAssets.map(toStoredFile),
		servedIds,
		source: storedAssets.sourceAsset
			? toStoredFile(storedAssets.sourceAsset)
			: null,
		finish: storedAssets.finishAsset
			? toStoredFile(storedAssets.finishAsset)
			: null,
		compressesGeometryOnPublish:
			stats?.optimizationSettings?.draco?.enabled === true
	})

	const sceneDetails: SceneDetailsSummary = {
		storedBytes,
		assetCount: fileGroups.reduce(
			(count, group) => count + group.files.length,
			0
		),
		textureCount:
			stats?.optimized?.texturesCount ?? stats?.baseline?.texturesCount ?? null,
		meshesCount:
			stats?.optimized?.meshesCount ?? stats?.baseline?.meshesCount ?? null,
		verticesCount:
			stats?.optimized?.verticesCount ?? stats?.baseline?.verticesCount ?? null,
		fileGroups
	}

	return data({
		project,
		scene,
		publishState: {
			sceneId: scene.id,
			status: publishedMeta ? ('published' as const) : ('draft' as const),
			publishedAt: publishedMeta?.publishedAt?.toISOString() ?? null,
			publishedAssetId: publishedMeta?.publishedAssetId ?? null,
			publishedAssetSizeBytes: publishedMeta?.publishedAssetSizeBytes ?? null
		},
		downloadExtras: {
			// Null when the settings could not be read: the map is left out.
			environmentBytes:
				settingsData instanceof EmbedSettingsReadFailure || !settingsData
					? null
					: sceneEnvironmentBytes(settingsData.settings ?? {}),
			sideAssetBytes: stats?.sideAssetBytes ?? 0
		},
		folderPath,
		sceneDetails,
		textureUrls: buildTextureThumbnailUrls(sceneAssets, (assetId) =>
			buildPreviewAssetUrl({ sceneId, projectId, assetId })
		),
		manifest,
		presentation,
		shadowNotStored,
		canDeleteScene: canDeleteScene(membership),
		canUpdateScene: canUpdateScene(membership)
	})
}

/**
 * Mutations this page makes through a fetcher, forwarded to the scene API.
 *
 * Client-side so a request that never gets an answer resolves as a refusal
 * instead of throwing to the error boundary, and on this route so a POST
 * still makes the loader re-run. A refusal the server gives keeps its status
 * and reloads as it always has; only an unreachable request skips the reload
 * (`forwardSceneAction`).
 */
export async function clientAction({
	request,
	params
}: Route.ClientActionArgs) {
	return forwardSceneAction(params.sceneId, await request.json())
}

export const shouldRevalidate: ShouldRevalidateFunction = ({
	currentParams,
	nextParams,
	formMethod,
	actionResult,
	defaultShouldRevalidate
}) => {
	return shouldRevalidateForRouteParams({
		currentParams,
		nextParams,
		paramKeys: ['projectId', 'sceneId'],
		formMethod,
		actionResult,
		defaultShouldRevalidate
	})
}

export { DashboardErrorBoundary as ErrorBoundary } from '../../../components/errors'

const ScenePage = ({ loaderData }: Route.ComponentProps) => {
	const {
		scene,
		project,
		sceneDetails,
		textureUrls,
		publishState,
		downloadExtras,
		presentation,
		shadowNotStored,
		canDeleteScene,
		canUpdateScene
	} = loaderData
	// Cast back from the serialized type; see `EmbedLayout`.
	const manifest = loaderData.manifest as SceneEmbedManifestResponse | null
	const sceneId = scene.id
	const navigate = useNavigate()

	const model = useLoadModel()
	const { file, sceneData, load } = model
	const loadProgress = useLoadProgress(model)
	const serverSource = useMemo<ModelSource>(
		() => ({
			kind: 'server',
			sceneId,
			serverOptions: {
				endpoint: buildPreviewSceneEndpoint({ sceneId, projectId: project.id })
			},
			parseMode: 'direct'
		}),
		[project.id, sceneId]
	)
	// A revalidation hands back a new manifest object, so this rebuilds; it is
	// `useSceneModel`'s key, not this memo, that keeps the scene from reloading
	// unless the source names a different scene or a different published GLB.
	const sceneSource = useMemo(
		() => sceneSourceFromManifest(sceneId, manifest, serverSource),
		[manifest, sceneId, serverSource]
	)
	useSceneModel(model, sceneSource)

	const metadata = useSceneMetadata(scene)
	const sceneState = metadata.scene
	const colorScheme = useAppColorScheme()

	// Memoized because the viewer is memoized: a fresh object every render would
	// re-render it on every keystroke in the metadata fields below.
	const loadingThumbnail = useMemo(
		() =>
			toViewerLoadingThumbnail(
				sceneState.thumbnailUrl,
				'Scene thumbnail preview'
			),
		[sceneState.thumbnailUrl]
	)

	const previewPath = buildInternalPreviewPath({
		projectId: project.id,
		sceneId: sceneState.id
	})
	const publisherPath = `/publisher/${sceneState.id}`

	const deleteRef = useMemo(
		() =>
			toSceneRef({
				...sceneState,
				// The route knows the publish state two ways and used to pass
				// neither. `publishState` comes from a join on `scene_published` and
				// is the more reliable of the two when they disagree.
				status:
					publishState.status === 'published' ? 'published' : sceneState.status
			}),
		[publishState.status, sceneState]
	)

	/*
	  Deleting succeeds by leaving this page, which is knowledge only the route
	  has - so the menu that owns the dialog takes this rather than the router.
	*/
	const handleDeleted = useCallback(() => {
		navigate(`/dashboard/projects/${project.id}`, { replace: true })
	}, [navigate, project.id])

	const openPublisherForPublishing = useCallback(() => {
		navigate(publisherPath, { viewTransition: true })
	}, [navigate, publisherPath])

	// Stable, because the viewer is memoized.
	const renderFailure = useCallback(
		(retry: () => void) => (
			<SceneRenderFailure
				onRetry={retry}
				onOpenPublisher={openPublisherForPublishing}
			/>
		),
		[openPublisherForPublishing]
	)

	// Always from the server: the document's manifest signs its asset URLs for
	// one to two days, and a retry in a tab left open longer would replay them.
	const retrySceneLoad = useCallback(() => {
		void load(serverSource)
	}, [load, serverSource])

	return (
		/*
		  No height and no scroller of its own below `xl`, deliberately.

		  `dashboard-layout.tsx` already gives its content row a bounded height and
		  its own vertical scroll, so the shell is this page's scroller. This
		  element used to add a second scroller *and* pin itself to the full height
		  of that row, which is the pair that guarantees neither scrolls: the grid
		  below could not grow past the viewport, so its second row was clipped
		  with nothing able to reach it.

		  From `xl` up the height is real - two columns share the shell's row and
		  each owns its own overflow - so it is taken back there and only there.
		*/
		<div className="pt-1 pb-5 xl:h-full xl:overflow-hidden">
			{sceneState.thumbnailUrl ? (
				<link rel="preload" as="image" href={sceneState.thumbnailUrl} />
			) : null}
			<div className="grid grid-cols-1 gap-4 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1fr)_auto]">
				{/*
				  A `div`, not a `main`. `SidebarInset` renders the dashboard's `main`
				  landmark and every route renders inside it, so a `main` here is a
				  second one nested in the first - which HTML forbids and axe reports
				  as `landmark-no-duplicate-main`. This element is a layout column,
				  and the column beside it is the `aside` that `SceneAside` draws.
				*/}
				<div className="flex flex-col gap-4 xl:min-h-0">
					{model.status === 'error' ? (
						<DetailPanelSection
							surface="raised"
							title={DASHBOARD_SCENE_LOAD_ERROR_HEADING}
							/*
							  `h2`, because this page renders no `h1`:
							  `dashboard-layout.tsx` suppresses `DashboardHeader` on the
							  scene-detail route, so the section headings here are the top
							  of the document outline rather than a rung inside it.
							*/
							headingLevel="h2"
							description={getDashboardSceneLoadErrorMessage(model.error)}
						>
							<div className="flex flex-wrap gap-2">
								<Button type="button" onClick={retrySceneLoad}>
									Retry
								</Button>
								<Button
									type="button"
									variant="outline"
									onClick={openPublisherForPublishing}
								>
									Open in Publisher
								</Button>
							</div>
						</DetailPanelSection>
					) : null}
					{/*
					  A bounded height where the page scrolls, and the remaining height
					  where it does not. `svh` rather than a `100vh`-based utility: the
					  large viewport overhangs mobile browser chrome, and this element
					  holds a canvas with `touch-action: none`.
					*/}
					<section className="ds-sunken relative h-[55svh] min-h-64 shrink-0 overflow-hidden rounded-2xl xl:h-auto xl:min-h-0 xl:flex-1">
						<SceneEmbedViewer
							file={file}
							sceneData={sceneData}
							loadProgress={loadProgress}
							loadingThumbnail={loadingThumbnail}
							/*
							  The app's own scheme, not the visitor's OS. This panel sits on
							  a `ds-sunken` well, which is near-white in light mode, so a
							  viewer following `prefers-color-scheme` would paint dark chrome
							  onto a light card for anyone whose app theme disagrees with
							  their system setting.
							*/
							theme={colorScheme}
							renderFailure={renderFailure}
						/>
						<ScenePreviewOverlay previewPath={previewPath} />
					</section>
					{shadowNotStored ? <SceneShadowNote /> : null}
					<DetailPanelSection surface="raised" contentClassName="space-y-6">
						<header className="space-y-4">
							{/*
							  The two calls to action get a row of their own beneath the
							  description. They used to be a column beside it, which set the
							  header's height from the tallest thing in it - four stacked
							  buttons - while the title and description next to them were
							  two lines. That is where the void under the description came
							  from.
							*/}
							<div className="space-y-2">
								<InlineEditableMetadataField
									ariaLabel="Scene title"
									value={metadata.nameDraft}
									onChange={metadata.setNameDraft}
									onCommit={metadata.save}
									titleStyle="title"
									placeholder="Scene Title"
									indicatorTitle="Scene title save status"
									isUnsaved={metadata.isTitleUnsaved}
									isSaving={metadata.isSaving && metadata.isUnsaved}
									isSaved={
										metadata.status === 'saved' && !metadata.isTitleUnsaved
									}
								/>
								<InlineEditableMetadataField
									ariaLabel="Scene description"
									multiline
									value={metadata.descriptionDraft}
									onChange={metadata.setDescriptionDraft}
									onCommit={metadata.save}
									placeholder="Scene Description"
									indicatorTitle="Scene description save status"
									isUnsaved={metadata.isDescriptionUnsaved}
									isSaving={metadata.isSaving && metadata.isUnsaved}
									isSaved={
										metadata.status === 'saved' &&
										!metadata.isDescriptionUnsaved
									}
								/>
							</div>
						</header>

						{/*
						  Facts about the scene rather than a control. This was a button
						  opening the details drawer - one of three that did - and it also
						  restated the size and asset count the facts panel now owns.

						  The publication chip is gone from here too. It was the third
						  place this page stated publish state, and the quietest of the
						  three; `ScenePublishPanel` says it once, at the top of the
						  column, with the date and the size beside it.
						*/}
						<div className="text-muted-foreground flex flex-wrap items-center gap-3 text-xs">
							<p>Updated {new Date(sceneState.updatedAt).toLocaleString()}</p>

							<small className="font-mono">ID {sceneState.id}</small>

							{metadata.status === 'error' && (
								<span className="text-destructive">
									Save failed. Try again.
								</span>
							)}
						</div>
					</DetailPanelSection>
				</div>

				{/*
				  One host. This was two, with identical prop lists and one hidden by
				  CSS at every width, which mounted two publish panels and two delete
				  buttons on every scene page.
				*/}
				<SceneAside
					details={sceneDetails}
					textureUrls={textureUrls}
					sceneId={sceneState.id}
					projectId={project.id}
					publishState={publishState}
					downloadExtras={downloadExtras}
					presentation={presentation}
					canUpdateScene={canUpdateScene}
					publisherPath={publisherPath}
					onPublish={openPublisherForPublishing}
					deleteRef={deleteRef}
					canDelete={canDeleteScene}
					onDeleted={handleDeleted}
				/>
			</div>
		</div>
	)
}

export default ScenePage
