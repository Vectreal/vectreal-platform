import { SidebarProvider } from '@shared/components/ui/sidebar'
import { ModelProvider } from '@vctrl/hooks/use-load-model'
import { useOptimizeModel } from '@vctrl/hooks/use-optimize-model'
import { Provider, useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback, useLayoutEffect } from 'react'
import { Outlet, type MetaFunction } from 'react-router'

import { useConsent } from '../../components/consent/consent-context'
import ControlsOverlay from '../../components/publisher/controls-overlay'
import { PublisherViewerCaptureProvider } from '../../components/publisher/publisher-viewer-capture-context'
import { useDeviceFinish } from '../../components/publisher/sidebars/compose-sidebar/lighting-settings/use-bake-preview'
import { UpgradeModal } from '../../components/upgrade/upgrade-modal'
import { useAuthResumeRevalidation } from '../../hooks/use-auth-resume-revalidation'
import { getQuotaLimit } from '../../lib/domain/billing/entitlement-service.server'
import { resolveImgTo3dAccess } from '../../lib/domain/img-to-3d/img-to-3d-access.server'
import { IMG_TO_3D_PUBLISHER_BATCH_LIMIT } from '../../lib/domain/img-to-3d/img-to-3d-contract'
import { imgTo3dServerDeps } from '../../lib/domain/img-to-3d/img-to-3d-deps.server'
import { listImgTo3dGenerations } from '../../lib/domain/img-to-3d/img-to-3d-handlers'
import { getProject } from '../../lib/domain/project/project-repository.server'
import {
	getRecentScenesForUser,
	getScene,
	getSceneFolder
} from '../../lib/domain/scene/server/scene-folder-repository.server'
import { buildSceneManifest } from '../../lib/domain/scene/server/scene-manifest.server'
import { getPublishedScenePreview } from '../../lib/domain/scene/server/scene-preview-repository.server'
import { sceneSettingsService } from '../../lib/domain/scene/server/scene-settings-service.server'
import { getOrCreateDefaultOrganization } from '../../lib/domain/user/user-repository.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'
import { buildMeta } from '../../lib/seo'
import { hasSupabaseAuthCookie } from '../../lib/sessions/supabase-auth-cookie'
import {
	currentLocationAtom,
	maxSceneBytesAtom,
	processAtom,
	savedFinishSourceAtom,
	saveLocationAtom,
	showSidebarAtom
} from '../../lib/stores/publisher-config-store'
import { createSupabaseClient } from '../../lib/supabase.server'
import { identifyMobileRequest } from '../../lib/utils/identify-mobile-request'
import { Route } from './+types/publisher-layout'

import type {
	PublishedSceneMetaResponse,
	PublisherLoaderData,
	SceneManifestResponse
} from '../../types/api'
import type { User } from '@supabase/supabase-js'
import type { ShouldRevalidateFunction } from 'react-router'

export const meta: MetaFunction = () =>
	buildMeta(
		[
			{ title: 'Publisher - Vectreal' },
			{ property: 'og:title', content: 'Publisher - Vectreal' }
		],
		undefined,
		{ private: true }
	)

export const loader = async ({ request, params }: Route.LoaderArgs) => {
	const requestCookieHeader = request.headers.get('Cookie') ?? ''
	const hasAuthCookie = hasSupabaseAuthCookie(requestCookieHeader)

	let user: null | User = null

	if (hasAuthCookie) {
		const supabase = await createSupabaseClient(request)
		const {
			data: { user: authUser },
			error: userError
		} = await supabase.client.auth.getUser()

		// Stale refresh token – clear the cookie and continue as unauthenticated.
		if (userError?.code === 'refresh_token_not_found') {
			try {
				await supabase.client.auth.signOut({ scope: 'local' })
			} catch {
				// Ignore cleanup errors
			}
		} else if (authUser) {
			user = authUser
		}
	}

	const isMobileRequest = identifyMobileRequest(request)

	// Resolve the org's per-scene size limit concurrently with the scene queries
	// below (rather than serially after them) so it never adds latency to the hot
	// publisher-load path.
	const maxSceneBytesPromise: Promise<number | null> = user?.id
		? getOrCreateDefaultOrganization(user.id).then((organization) =>
				getQuotaLimit(organization.id, 'storage_bytes_per_scene').then(
					({ limit }) => limit
				)
			)
		: Promise.resolve(null)

	const sceneId = params.sceneId?.trim() || null

	/*
	  Generating from an image is offered on the empty stage, so it is only
	  asked about there. The routes ask the same question themselves; this only
	  decides whether the panel is drawn, and lists its recent batches. Their
	  states are left for the panel to poll: asking the runtime here would put
	  the GPU service on the publisher's load path. A failure costs the panel,
	  not the page.
	*/
	const imgTo3dBatchesPromise: Promise<PublisherLoaderData['imgTo3dBatches']> =
		!sceneId && user
			? resolveImgTo3dAccess(user)
					.then((access) =>
						access
							? listImgTo3dGenerations(
									access.organizationId,
									imgTo3dServerDeps,
									{
										batchLimit: IMG_TO_3D_PUBLISHER_BATCH_LIMIT,
										askRuntime: false
									}
								)
							: null
					)
					.catch((error: unknown) => {
						reportServerError(error, { request })
						return null
					})
			: Promise.resolve(null)

	/*
	  Offered on the empty stage, so only where there is one: signed in, with no
	  scene in the URL. Concurrent with the queries below, like the size limit.

	  A convenience, so a failure costs the list and not the page. The catch is
	  attached here rather than at the await: the promise sits unawaited while
	  the scene queries run, and a rejection with no handler by then is an
	  unhandled rejection, which ends the server process.
	*/
	const recentScenesPromise =
		!sceneId && user?.id
			? getRecentScenesForUser(user.id, 4).catch((error: unknown) => {
					reportServerError(error, { request })
					return []
				})
			: Promise.resolve([])
	let projectId: string | null = null
	let currentProjectName: string | null = null
	let currentFolderId: string | null = null
	let currentFolderName: string | null = null

	let sceneManifest: SceneManifestResponse | null = null
	let publishedMeta: PublishedSceneMetaResponse | null = null
	let finishSource: string | null = null

	if (sceneId && user?.id) {
		const scene = await getScene(sceneId, user.id)
		if (!scene) {
			throw new Response('Scene not found', { status: 404 })
		}

		projectId = scene.projectId
		currentFolderId = scene.folderId

		const [project, folder, manifest, scenePublishedMeta, finish] =
			await Promise.all([
				getProject(scene.projectId, user.id),
				scene.folderId
					? getSceneFolder(scene.folderId, user.id)
					: Promise.resolve(null),
				buildSceneManifest(
					sceneId,
					(assetId) => `/api/scenes/${sceneId}/assets/${assetId}`
				),
				getPublishedScenePreview(scene.projectId, sceneId).catch(() => null),
				sceneSettingsService.readSceneFinishSource(sceneId).catch(() => null)
			])

		currentProjectName = project?.name ?? null
		currentFolderName = folder?.name ?? null
		sceneManifest = manifest
		publishedMeta = scenePublishedMeta
		finishSource = finish
	} else if (!sceneId && user?.id) {
		// New scene - read project/folder context from URL search params
		const url = new URL(request.url)
		const contextProjectId = url.searchParams.get('projectId')?.trim() || null
		const contextFolderId = url.searchParams.get('folderId')?.trim() || null

		if (contextProjectId) {
			try {
				const [project, folder] = await Promise.all([
					getProject(contextProjectId, user.id),
					contextFolderId
						? getSceneFolder(contextFolderId, user.id)
						: Promise.resolve(null)
				])
				if (project) {
					projectId = contextProjectId
					currentProjectName = project.name
					currentFolderId = folder?.id ?? null
					currentFolderName = folder?.name ?? null
				}
			} catch {
				// Invalid project/folder params - silently ignore, user picks in UI
			}
		}
	}

	const [maxSceneBytes, recentScenes, imgTo3dBatches] = await Promise.all([
		maxSceneBytesPromise,
		recentScenesPromise,
		imgTo3dBatchesPromise
	])

	const loaderData = {
		isMobileRequest,
		user: user || null,
		sceneId,
		projectId,
		currentLocation: {
			projectId,
			projectName: currentProjectName,
			folderId: currentFolderId,
			folderName: currentFolderName
		},
		sceneManifest,
		publishedMeta,
		maxSceneBytes,
		recentScenes,
		imgTo3dBatches,
		finishSource
	}

	return loaderData as PublisherLoaderData
}

export const shouldRevalidate: ShouldRevalidateFunction = ({
	defaultShouldRevalidate,
	actionResult,
	formMethod
}) => {
	if (formMethod && formMethod !== 'GET') {
		return true
	}

	if (actionResult) {
		return true
	}

	return defaultShouldRevalidate
}

const PublisherLayoutContent = ({
	loaderData
}: {
	loaderData: PublisherLoaderData
}) => {
	const showSidebar = useAtomValue(showSidebarAtom)
	const { consent } = useConsent()
	const setProcessState = useSetAtom(processAtom)
	const setCurrentLocation = useSetAtom(currentLocationAtom)
	const setSaveLocation = useSetAtom(saveLocationAtom)
	const setMaxSceneBytes = useSetAtom(maxSceneBytesAtom)
	useAuthResumeRevalidation({ enabled: Boolean(loaderData.user) })
	useDeviceFinish()

	// The saved scene's finish source as loaded; a save sets it as it lands.
	const setSavedFinishSource = useSetAtom(savedFinishSourceAtom)
	const { sceneId, finishSource } = loaderData
	useLayoutEffect(() => {
		setSavedFinishSource(sceneId ? { sceneId, source: finishSource } : null)
	}, [sceneId, finishSource, setSavedFinishSource])

	const { currentLocation, projectId, maxSceneBytes } = loaderData
	useLayoutEffect(() => {
		setCurrentLocation(currentLocation)
		setSaveLocation({
			targetProjectId: currentLocation.projectId ?? projectId ?? undefined,
			targetFolderId: currentLocation.folderId ?? null
		})
		setMaxSceneBytes(maxSceneBytes)
	}, [
		currentLocation,
		projectId,
		maxSceneBytes,
		setCurrentLocation,
		setSaveLocation,
		setMaxSceneBytes
	])

	const handleOpenChange = useCallback(
		(isOpen: boolean) => {
			setProcessState((prev) => ({
				...prev,
				showSidebar: isOpen
			}))
		},
		[setProcessState]
	)

	return (
		<SidebarProvider
			open={showSidebar}
			onOpenChange={handleOpenChange}
			persistState={consent?.functional === true}
		>
			<PublisherViewerCaptureProvider>
				{/*
				  Three rows: header, canvas stage, footer. The canvas is handed to
				  the shell as children rather than rendered beside it, so the stage
				  can bound the sidebars instead of them floating over the whole
				  viewport.
				*/}
				<main className="flex h-dvh w-full flex-col overflow-hidden">
					<UpgradeModal />
					<ControlsOverlay {...loaderData}>
						<Outlet />
					</ControlsOverlay>
				</main>
			</PublisherViewerCaptureProvider>
		</SidebarProvider>
	)
}

const Layout = ({ loaderData }: Route.ComponentProps) => {
	const optimizer = useOptimizeModel()
	const resolvedLoaderData = loaderData as PublisherLoaderData

	/*
	  One store, created on mount by Jotai itself.

	  These atoms used to live in four module-level stores, which outlived the
	  layout: a round trip to the dashboard came back to the previous session's
	  camera, preview mode and optimization state, and every hook downstream
	  carried reset code to paper over it. A fresh store per mount is what makes
	  entering the publisher mean the same thing every time.
	*/
	return (
		<ModelProvider optimizer={optimizer}>
			<Provider>
				<PublisherLayoutContent loaderData={resolvedLoaderData} />
			</Provider>
		</ModelProvider>
	)
}

export default Layout
