/**
 * Scene delivery wiring that no behavioural test can reach.
 *
 * Each guard here sits in a `.server.ts` module or a route, both of which call
 * `getDbClient()` at import and so cannot be loaded by a spec. The rules they
 * call are tested beside the rules; these assertions prove the rules are
 * called. Renaming a call is meant to fail this - re-point the guard rather
 * than deleting it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, '..', 'app', path), 'utf8')

describe('embed key use', () => {
	const auth = read('lib/domain/auth/preview-api-key-auth.server.ts')

	it('writes lastUsedAt only when the stored value has gone stale', () => {
		expect(auth).toMatch(
			/if \(match && hashedToken && shouldRecordKeyUse\(match\.lastUsedAt, now\)\) \{\s*await db\s*\.update\(apiKeys\)/
		)
	})
})

describe('the embed manifest ETag', () => {
	const route = read('routes/api/scenes.$sceneId.ts')

	it("is keyed on the publication, its URLs' expiry and the caller", () => {
		expect(route).toMatch(
			/\{\s*assetId: previewScene\.publishedAssetId,\s*publishedAt: previewScene\.publishedAt,\s*assetUrlsVersion: embedAssetUrls\.version,\s*caller: authContext\.mode\s*\}/
		)
		expect(route).toMatch(
			/buildSceneManifestEtag\(\s*sceneId,\s*manifest\.settingsUpdatedAt,\s*publication\s*\)/
		)
	})

	it('signs asset URLs for an embed manifest only', () => {
		expect(route).toMatch(
			/const embedAssetUrls = publishedModelRow\s*\?\s*createEmbedAssetUrls\(/
		)
	})

	it('hands a member no token, only a key holder their own', () => {
		expect(route).toMatch(
			/token:\s*authContext\.mode === 'apiKey'\s*\?\s*url\.searchParams\.get\('token'\)\?\.trim\(\) \|\| null\s*:\s*null/
		)
	})
})

describe('the embed asset route', () => {
	const route = read('routes/api/scenes.$sceneId.assets.$assetId.ts')

	it('hands a key holder or a keyless caller only a published scene to the serving rules', () => {
		const serve = route.slice(
			route.indexOf('async function servePreviewAsset(')
		)
		const lookup = serve.indexOf('await getPublishedScenePreview(')
		expect(lookup).toBeGreaterThan(serve.indexOf('await authorizeEmbedAccess('))
		expect(serve.slice(lookup)).toMatch(
			/^[^}]*if \(!previewScene\) \{\s*return new Response\('Asset not found', \{\s*status: 404[\s\S]*?\}\s*return servePublishedEmbedAsset\(request, target, previewScene\)/
		)
	})

	it('holds a request that presents a key to it, before reading the session', () => {
		expect(route).toMatch(
			/if \(isPreviewRequest && hasPreviewTokenCredential\(request\)\) \{\s*return servePreviewAsset\(/
		)
		expect(route.indexOf('hasPreviewTokenCredential(request)')).toBeLessThan(
			route.indexOf('await getAuthUser(request)')
		)
	})
})

describe('the session asset branch', () => {
	const route = read('routes/api/scenes.$sceneId.assets.$assetId.ts')
	const session = route.slice(route.indexOf('// Session branch:'))

	it('gates on membership before it looks anything up', () => {
		const gate = session.indexOf(
			'await resolveSceneMembership(sceneId, auth.user.id)'
		)
		expect(gate).toBeGreaterThan(-1)
		const keyless = session.indexOf(
			'if (isPreviewRequest && !membership) {\n\t\treturn servePreviewAsset('
		)
		const refusal = session.indexOf(
			"if (!membership) {\n\t\treturn new Response('Asset not found', {\n\t\t\tstatus: 404"
		)
		expect(keyless).toBeGreaterThan(gate)
		expect(refusal).toBeGreaterThan(keyless)
		expect(refusal).toBeLessThan(session.indexOf('getPublishedScenePreview('))
		expect(refusal).toBeLessThan(session.indexOf('isAssetLinkedToScene('))
		expect(session).not.toContain('getScene(')
	})

	it("serves the scene's linked assets or its published GLB, nothing else", () => {
		expect(session).toContain(
			'getPublishedScenePreview(membership.projectId, sceneId)'
		)
		const published = session.indexOf('serveFromPublishedRow(')
		const linked = session.indexOf('if (!isLinked) {')
		expect(published).toBeGreaterThan(-1)
		expect(linked).toBeGreaterThan(published)
		expect(linked).toBeLessThan(session.indexOf('await downloadAsset(assetId)'))
		expect(session).not.toContain('isEmbedServableAssetId')
		expect(session).not.toContain('selectEmbedServableAssets')
	})
})

describe('the session manifest branch', () => {
	const route = read('routes/api/scenes.$sceneId.ts')
	const preview = route.slice(
		route.indexOf('if (isPreviewRequest) {'),
		route.indexOf('const authResult = await getAuthUser(request)')
	)

	it('gates a member on membership of this scene, in this project', () => {
		const gate = preview.indexOf('await resolveSceneMembership(')
		expect(gate).toBeGreaterThan(-1)
		expect(preview.slice(gate)).toMatch(
			/^[^}]*if \(\s*!membership \|\|\s*membership\.projectId !== previewProjectId \|\|\s*!canPerformDashboardOperation\('scene:read', membership\)\s*\) \{\s*return withNoStore\(ApiResponse\.notFound/
		)
		expect(gate).toBeLessThan(preview.indexOf('getPublishedScenePreview('))
		expect(preview).not.toContain('getScene(')
	})

	it('looks up the publication for every caller and lets one rule choose', () => {
		expect(preview).toMatch(
			/const previewScene = await getPublishedScenePreview\(\s*previewProjectId,\s*sceneId\s*\)\s*const manifestKind = chooseSceneManifestKind\(\{\s*hasPublication: previewScene !== null,\s*caller: authContext\.mode\s*\}\)/
		)
		expect(preview).toMatch(
			/const publishedModelRow =\s*manifestKind === 'embed' && previewScene/
		)
	})

	it('refuses a key holder a draft before any manifest is built', () => {
		const refusal = preview.indexOf("if (manifestKind === 'not-found') {")
		expect(refusal).toBeGreaterThan(-1)
		expect(preview.slice(refusal)).toMatch(
			/^if \(manifestKind === 'not-found'\) \{\s*return withNoStore\(ApiResponse\.notFound\('Scene not found'\)\)/
		)
		expect(refusal).toBeLessThan(preview.indexOf('await buildSceneManifest('))
	})
})

describe('the preview POST', () => {
	const route = read('routes/api/scenes.$sceneId.ts')
	const action = route.slice(route.indexOf('export async function action('))
	const preview = action.slice(
		action.indexOf('if (isPreviewRequest) {'),
		action.indexOf('const authResult = await getAuthUser(request)')
	)

	/*
	  The client falls back to this POST when a manifest fails its shape check,
	  and it returns the working scene, so it has to ask the same rule as the
	  GET or a published scene's draft leaks onto /preview on that path.
	*/
	it('never takes the keyless path, which would only cost a lookup to refuse', () => {
		expect(preview).toMatch(
			/authorizePreviewRequest\(\s*request,\s*previewProjectId,\s*routeSceneId,\s*\{ keyless: false \}\s*\)/
		)
	})

	it('lets the manifest rule refuse a published scene before reading the draft', () => {
		expect(preview).toMatch(
			/const previewScene = await getPublishedScenePreview\(\s*previewProjectId,\s*routeSceneId\s*\)\s*const manifestKind = chooseSceneManifestKind\(\{\s*hasPublication: previewScene !== null,\s*caller: authContext\.mode\s*\}\)\s*if \(manifestKind !== 'working'\) \{\s*return withNoStore\(/
		)

		const refusal = preview.indexOf("if (manifestKind !== 'working') {")
		expect(refusal).toBeGreaterThan(-1)
		expect(refusal).toBeLessThan(
			preview.indexOf('sceneSettingsOps.getSceneSettings(')
		)
	})

	it('reads the scene every check was keyed on, never one the body names', () => {
		expect(preview).toMatch(
			/const scene = await SceneAccess\.resolve\(routeSceneId, \{\s*userId: authContext\.userId,\s*operation: 'scene:read'\s*\}\)\s*if \(!scene \|\| scene\.projectId !== previewProjectId\) \{\s*return withNoStore\(ApiResponse\.notFound/
		)
		expect(preview).toContain('sceneSettingsOps.getSceneSettings(scene)')
		expect(preview).toMatch(
			/if \(bodySceneId && bodySceneId !== routeSceneId\) \{\s*return withNoStore\(ApiResponse\.notFound/
		)
	})
})

describe('the presentation action', () => {
	const route = read('routes/api/scenes.$sceneId.ts')
	const block = route.slice(route.lastIndexOf("'update-scene-presentation': {"))

	it('checks CSRF, then the route, before any action runs', () => {
		expect(block).toMatch(
			/^'update-scene-presentation': \{\s*csrf: 'token',\s*parse: parseRouteScene,/
		)
		const dispatch = [
			'const authResult = await getAuthUser(request)',
			"if (sceneAction.csrf === 'token') {",
			'await ensureValidCsrfToken(request, actionRequest.csrf)',
			'sceneAction.parse(actionRequest, action, routeSceneId)',
			'await sceneAction.run('
		].map((step) => route.lastIndexOf(step))
		expect(dispatch.every((index) => index > -1)).toBe(true)
		expect([...dispatch].sort((a, b) => a - b)).toEqual(dispatch)
	})

	it.each(['update-scene-metadata', 'update-scene-presentation'])(
		'%s, which a dashboard form posts, asks for its token',
		(action) => {
			expect(route).toMatch(
				new RegExp(
					`'${action}': \\{\\s*csrf: 'token',\\s*parse: parseRouteScene,`
				)
			)
		}
	)

	it('resolves the scene, then parses, then writes', () => {
		const order = [
			"onScene(\n\t\t\t'scene:update'",
			'SceneSettingsParser.parseScenePresentationUpdate(fields)',
			'await updateScenePresentation('
		].map((step) => block.indexOf(step))

		expect(order.every((index) => index > -1)).toBe(true)
		expect([...order].sort((a, b) => a - b)).toEqual(order)
	})

	// The parser's refusal is pinned in scene-settings-route-actions.parser.spec.ts.
	it('returns the parser refusal as it is', () => {
		expect(block).toMatch(
			/if \(presentation instanceof Response\) return presentation/
		)
	})

	it('writes under the scene write lock, and a scene with no settings row is a 404', () => {
		expect(block).toMatch(
			/await runWithSceneWriteLock\(\s*scene\.sceneId,\s*`[^`]*`,\s*async \(\) => \{\s*const updated = await updateScenePresentation\(/
		)
		expect(block).toMatch(
			/return updated\s*\?\s*ApiResponse\.success\(\{ presentation: updated \}\)\s*:\s*ApiResponse\.notFound\('Scene not found'\)/
		)
	})
})

describe('the presentation write', () => {
	const repository = read(
		'lib/domain/scene/server/scene-settings-repository.server.ts'
	)
	const write = repository.slice(
		repository.indexOf('export async function updateScenePresentation(')
	)

	it('merges into the stored JSON in one statement and moves the ETag', () => {
		expect(write).toMatch(
			/^[\s\S]{0,700}?\(coalesce\(\$\{sceneSettings\.presentation\}::jsonb, '\{\}'::jsonb\) \|\| \$\{JSON\.stringify\(patch\)\}::jsonb\)::json/
		)
		expect(write).toMatch(/^[\s\S]{0,800}?updatedAt: sql`now\(\)`/)
		expect(write).toMatch(
			/^[\s\S]{0,900}?\.where\(eq\(sceneSettings\.sceneId, scene\.sceneId\)\)/
		)
	})
})

describe('the codec files: Draco decoder, KTX2 transcoder and encoder', () => {
	const server = readFileSync(
		join(import.meta.dirname, '..', 'server-app.mjs'),
		'utf8'
	)

	it('are cached for a day, ahead of the uncached static fallback', () => {
		const mount = server.match(
			/for \(const codecDir of (\[[^\]]*\])\) \{\n\t\tapp\.use\(\n\t\t\t`\/\$\{codecDir\}`,\n\t\t\texpress\.static\(path\.join\(clientDir, codecDir\), \{\n\t\t\t\tmaxAge: '1d',/
		)
		expect(mount).not.toBeNull()
		expect(JSON.parse(mount![1].replaceAll("'", '"'))).toEqual([
			'draco',
			'basis',
			'basis-encoder'
		])
		expect(mount!.index).toBeLessThan(
			server.indexOf('app.use(express.static(clientDir, { redirect: false }))')
		)
	})
})

describe('signed embed assets', () => {
	const route = read('routes/api/scenes.$sceneId.assets.$assetId.ts')

	it('are answered before any key or session lookup', () => {
		const signed = route.indexOf("if (url.searchParams.has('sig')) {")
		expect(signed).toBeGreaterThan(-1)
		expect(signed).toBeLessThan(route.indexOf('return servePreviewAsset('))
		expect(signed).toBeLessThan(route.indexOf('await getAuthUser(request)'))
	})

	it('verify the whole query the route received', () => {
		expect(route).toContain(
			'return serveSignedAsset(request, { sceneId, assetId }, url)'
		)
	})

	// The route spec mocks storage, so it cannot see that a missing row really
	// throws the error the signed path answers with a quiet 404.
	it('rely on a missing row throwing AssetNotFoundError', () => {
		expect(read('lib/domain/asset/asset-storage.server.ts')).toMatch(
			/if \(!asset\) \{\s*throw new AssetNotFoundError\(assetId\)/
		)
	})
})

describe('the published GLB upload', () => {
	const operations = read(
		'lib/domain/scene/server/scene-upload.operations.server.ts'
	)
	const preview = read(
		'lib/domain/scene/server/scene-preview-repository.server.ts'
	)

	it('records the extensions the GLB declares', () => {
		const store = operations.slice(
			operations.indexOf('export async function storePublishedGlb(')
		)
		expect(store).toMatch(
			/^[\s\S]{0,1500}?metadata: \{ gltfExtensionsUsed: readGlbExtensionsUsed\(params\.bytes\) \}/
		)
	})

	// The browser's upload and the v1 publication route both store through it.
	it.each([
		[
			'the browser upload',
			operations.slice(
				operations.indexOf('export async function uploadPublishedGlb(')
			)
		],
		[
			'the v1 publication route',
			read('routes/api/v1/scenes.$sceneId.publication.ts')
		]
	])('stores %s through storePublishedGlb', (_, source) => {
		expect(source).toContain('await storePublishedGlb(')
	})

	it('hands those extensions to the manifest', () => {
		expect(preview).toContain('publishedAssetMetadata: assets.metadata')
		expect(preview).toContain(
			'extensionsUsed: extensionsUsedFromMetadata(preview.publishedAssetMetadata)'
		)
	})
})

describe('the /embed document', () => {
	const layout = read('routes/layouts/embed-layout.tsx')
	const route = read('routes/embed-page/embed-scene.tsx')

	it('reads the publication, settings and branding together', () => {
		expect(layout).toMatch(
			/await Promise\.all\(\[\s*getPublishedScenePreview\(projectId, sceneId\),\s*readEmbedSceneSettings\(sceneId\)/
		)
	})

	it('builds the inline manifest with the same asset URLs the API hands out', () => {
		const builder = read('lib/domain/embed/inline-embed-manifest.server.ts')
		expect(builder).toContain(
			'createEmbedAssetUrls({ sceneId, projectId, token })'
		)
		expect(builder).toMatch(
			/if \(assetUrls\.version === null && !token && !allowUnsignedWithoutToken\) \{\s*return null/
		)
		expect(builder).toMatch(
			/composeEmbedSceneManifest\(\s*sceneId,\s*toPublishedModelRow\(previewScene\),\s*settingsData,\s*assetUrls\.buildAssetUrl\s*\)/
		)
	})

	it('serves unsigned, keyless URLs, which authenticate as a published scene', () => {
		expect(layout).toMatch(
			/token: tokenFromQuery,[^}]*allowUnsignedWithoutToken: true/
		)
	})

	it('authorizes with or without a key through one access check', () => {
		expect(layout).toMatch(
			/const authResult = await authorizeEmbedAccess\(\{\s*request,\s*projectId,\s*sceneId\s*\}\)/
		)
		expect(layout).not.toContain('hasPreviewTokenCredential')
	})

	it('hands the manifest to the page', () => {
		expect(layout).toContain('manifest: loaderData.manifest as')
		expect(route).toContain('initialManifest={manifest}')
	})
})

describe('the /embed document head', () => {
	it('carries the preloads for the manifest it serves', () => {
		expect(read('routes/embed-page/embed-scene.tsx')).toContain(
			'{manifest && <EmbedResourceHints manifest={manifest} />}'
		)
	})
})

describe('the loading thumbnail', () => {
	/*
	  Every place that asks what an embed may fetch hands the policy the
	  scene's presentation, so `servesSceneThumbnail` decides it once: the
	  manifest, the asset route, the stored-files list and the download size
	  cannot disagree about whether the thumbnail is served.
	*/
	it('is decided by the policy from the stored presentation, everywhere', () => {
		expect(read('lib/domain/scene/server/scene-manifest.server.ts')).toContain(
			'presentation: settings?.presentation'
		)
		expect(read('lib/domain/embed/embed-asset-serving.server.ts')).toContain(
			'presentation: settingsData?.settings?.presentation'
		)
		expect(read('lib/domain/scene/scene-stored-files.ts')).toContain(
			'presentation: settings.presentation'
		)
		expect(
			read('lib/domain/scene/server/scene-settings-service.server.ts')
		).toContain('presentation: saved.settings.presentation')
	})
})

describe('the /preview document', () => {
	const layout = read('routes/layouts/preview-layout.tsx')
	const route = read('routes/preview-page/preview-scene.tsx')

	it('gates on membership of this scene, in this project', () => {
		expect(layout).toMatch(
			/if \(\s*!membership \|\|\s*membership\.projectId !== projectId \|\|\s*!canPerformDashboardOperation\('scene:read', membership\)\s*\) \{\s*throw sceneNotFound\(\)/
		)
		expect(layout).not.toContain('getScene(')
	})

	it('inlines the published manifest, whose URLs authenticate by cookie', () => {
		expect(layout).toMatch(
			/const manifest = previewScene\s*\?\s*await buildInlineEmbedManifest\(request, \{[^}]*token: null,\s*allowUnsignedWithoutToken: true\s*\}\)/
		)
		expect(layout).toContain('{ projectId, sceneId, manifest }')
	})

	it('hands the manifest and its preloads to the page', () => {
		expect(route).toContain('initialManifest={manifest}')
		expect(route).toContain(
			'{manifest && <EmbedResourceHints manifest={manifest} />}'
		)
	})
})

describe('the dashboard scene page', () => {
	const route = read('routes/dashboard-page/projects/scene.tsx')

	it('inlines the published manifest, whose URLs authenticate by cookie', () => {
		expect(route).toMatch(
			/const manifest = publishedMeta\s*\?\s*await buildInlineEmbedManifest\(request, \{[^}]*token: null,\s*allowUnsignedWithoutToken: true\s*\}\)/
		)
	})

	it('loads a published scene from it and a draft from the server', () => {
		expect(route).toContain(
			'sceneSourceFromManifest(sceneId, manifest, serverSource)'
		)
		expect(route).toMatch(
			/endpoint: buildPreviewSceneEndpoint\(\{ sceneId, projectId: project\.id \}\)/
		)
	})

	it('retries from the server, never the signed URLs the document carried', () => {
		expect(route).toMatch(
			/const retrySceneLoad = useCallback\(\(\) => \{\s*void load\(serverSource\)/
		)
	})

	it('forwards fetcher mutations to the scene API through a clientAction that always resolves', () => {
		expect(route).toMatch(
			/export async function clientAction\(\{\s*request,\s*params\s*\}: Route\.ClientActionArgs\) \{\s*return forwardSceneAction\(params\.sceneId, await request\.json\(\)\)/
		)
		expect(route).not.toMatch(/export async function action\(/)
	})

	it('skips the root reload after an action that never reached the server', () => {
		const rule = read('root.tsx').slice(
			read('root.tsx').indexOf(
				'export const shouldRevalidate: ShouldRevalidateFunction'
			)
		)
		expect(rule).toMatch(
			/^[^}]*\}\) => \{\s*if \(isUnreachableAction\(actionResult\)\) \{\s*return false/
		)
	})

	it('reads the publication and settings alongside its other queries', () => {
		expect(route).toMatch(
			/settingsData\s*\] = await Promise\.all\(\[[\s\S]*?getPublishedScenePreview\(projectId, sceneId\),\s*readEmbedSceneSettings\(sceneId\)\.catch\(\s*\(error: unknown\) => new EmbedSettingsReadFailure\(error\)\s*\)\s*\]\)/
		)
	})

	it('hands the drawer the scene thumbnail, the poster its Viewer summary shows', () => {
		expect(route).toContain('thumbnailUrl={sceneState.thumbnailUrl ?? null}')
	})

	it('hands the drawer the stored presentation, null only when unread', () => {
		expect(route).toMatch(
			/settingsData instanceof EmbedSettingsReadFailure\s*\?\s*null\s*:\s*\(settingsData\?\.settings\?\.presentation \?\? \{\}\)/
		)
	})

	it('builds thumbnails from the asset rows, as session asset URLs', () => {
		expect(route).toMatch(
			/textureUrls: buildTextureThumbnailUrls\(sceneAssets, \(assetId\) =>\s*buildPreviewAssetUrl\(\{ sceneId, projectId, assetId \}\)/
		)
	})
})

describe('the scene mutations', () => {
	const route = read('routes/api/scenes.$sceneId.ts')
	const caseBody = (action: string) => {
		const start = route.lastIndexOf(`'${action}': {`)
		expect(start).toBeGreaterThan(-1)
		return route.slice(start, route.indexOf('csrf: ', start + 60))
	}

	it.each([
		['commit-scene-save', 'sceneSettingsOps.saveSceneSettings'],
		['commit-scene-publish', 'scenePublishOps.publishScene'],
		['revoke-scene-publish', 'scenePublishOps.revokeScenePublish']
	])(
		'%s runs inside the idempotency, load and write-lock chain',
		(action, operation) => {
			expect(caseBody(action)).toMatch(
				new RegExp(
					`runGuardedSceneMutation\\(\\{[^}]*operation: \\(\\) =>\\s*${operation.replace('.', '\\.')}\\(`
				)
			)
		}
	)

	it('coalesces a burst of settings reads for one user and scene', () => {
		expect(caseBody('get-scene-settings')).toMatch(
			/runWithSceneSettingsCoalescing\(\s*getSceneSettingsRequestKey\(userId, scene\.sceneId\),\s*\(\) =>\s*sceneSettingsOps\.getSceneSettings\(/
		)
	})

	it('answers 409 for a scene that changed under any action, reporting nothing', () => {
		const outerCatch = route.slice(
			route.indexOf(
				'} catch (error) {',
				route.indexOf('await sceneAction.run(')
			)
		)
		const mapped = outerCatch.search(
			/if \(error instanceof SceneChangedError\) \{\s*return ApiResponse\.error\(error\.message, 409\)/
		)
		expect(mapped).toBeGreaterThan(-1)
		expect(mapped).toBeLessThan(outerCatch.indexOf('reportServerError('))
		expect(caseBody('update-scene-presentation')).toMatch(
			/\} catch \(error\) \{\s*if \(error instanceof SceneChangedError\) throw error\s*reportServerError\(/
		)
	})

	it('maps a billing refusal before reporting an error', () => {
		const outerCatch = route.slice(
			route.indexOf(
				'} catch (error) {',
				route.indexOf('await sceneAction.run(')
			)
		)
		const mapped = outerCatch.search(
			/const refusal = billingRefusalResponse\(\s*error,\s*await resolveRefusalUpgrade\(error, authResult\.user\.id\)\s*\)\s*if \(refusal\) return refusal/
		)
		expect(mapped).toBeGreaterThan(-1)
		expect(mapped).toBeLessThan(outerCatch.indexOf('reportServerError('))
	})
})

describe('legacy lighting in the embed manifest', () => {
	const manifest = read('lib/domain/scene/server/scene-manifest.server.ts')

	it('derives the keys old viewers read before anything else reads the settings', () => {
		// Ahead of the asset gate and the redaction, so both see the shape the
		// embed is served; `toLegacyLighting` keeps the bake pointer for the gate.
		expect(manifest).toMatch(
			/const settings =\s*settingsData\.settings && toLegacyLighting\(settingsData\.settings\)\s*const servable = selectEmbedServableAssets/
		)
	})
})

describe('lighting reaches the app viewers', () => {
	it('draws a published scene from its lighting, not the legacy keys', () => {
		// The manifest carries both; the legacy keys are for old viewers only.
		// `sceneViewerProps` passes `lighting` through (its spec holds that); each
		// surface must spread it and must not pass the lighting from elsewhere.
		const embed = read('components/scene-embed/scene-embed-viewer.tsx')
		const example = read('components/examples/example-scene-client.tsx')
		expect(embed).toContain('{...(sceneData && sceneViewerProps(sceneData))}')
		expect(example).toContain('{...sceneViewerProps(settings)}')
		for (const surface of [embed, example]) {
			expect(surface).not.toMatch(/\blighting=/)
		}
	})
})

describe('uploaded marker artwork', () => {
	const manifest = read('lib/domain/scene/server/scene-manifest.server.ts')
	const serving = read('lib/domain/embed/embed-asset-serving.server.ts')

	it('hands both halves the same hotspots to authorize artwork from', () => {
		// The manifest writes the artwork URL and the asset route serves it. If
		// only one of them saw the hotspots, the two would disagree, exactly as
		// the bake once did.
		expect(manifest).toMatch(
			/selectEmbedServableAssets\(\{\s*sceneId,[\s\S]*?hotspots: settings\?\.hotspots\s*\}\)/
		)
		expect(serving).toMatch(
			/selectEmbedServableAssets\(\{\s*sceneId: ids\.sceneId,[\s\S]*?hotspots: settingsData\?\.settings\?\.hotspots\s*\}\)/
		)
	})

	it('rewrites artwork in the embed settings from the authorized ids', () => {
		expect(manifest).toMatch(
			/redactSettingsForEmbed\(settings, \{\s*bakeAssetId: servable\.bakeAssetId,\s*hotspotArtwork: \{\s*servableAssetIds: servable\.hotspotArtworkAssetIds,\s*buildAssetUrl\s*\}\s*\}\)/
		)
	})

	it('keeps artwork out of the model refs the editor downloads', () => {
		const refs = manifest.slice(
			manifest.indexOf('export function toAssetRefs('),
			manifest.indexOf('function toSourceRef(')
		)
		expect(refs).toContain('if (isUrlServedSceneAsset(asset)) continue')
	})

	it('keeps artwork out of the bytes the editor manifest inlines', () => {
		const service = read(
			'lib/domain/scene/server/scene-settings-service.server.ts'
		)
		expect(service).toMatch(
			/const assetIds = sceneAssetsData\s*\.filter\(\(asset\) => !isUrlServedSceneAsset\(asset\)\)/
		)
	})
})

describe('a failed working-manifest read', () => {
	const route = read('routes/api/scenes.$sceneId.ts')

	it('answers a fixed 500 with no ETag, never the error message', () => {
		const memberCatch = route.match(
			/properties: \{ sceneId, userId: authResult\.user\.id \}\s*\}\)([\s\S]*?)\n\t\}\n\}/
		)
		expect(memberCatch?.[1]).toMatch(
			/return ApiResponse\.error\('Failed to load scene', 500\)/
		)
		expect(memberCatch?.[1]).not.toMatch(/error\.message|manifestResponse/)
	})
})
