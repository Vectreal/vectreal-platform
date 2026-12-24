/**
 * Brings every normalized scene to its model's own size, once.
 *
 * Run via: pnpm nx run vectreal-platform:convert-normalized-scenes
 *
 * This is a DML correction, not a schema change, so it is a script rather than
 * a migration: `drizzle-generate` output is derived from the schema and must
 * stay that way.
 *
 * WHY. Size normalization scaled a model whose diagonal fell outside a range
 * into it, and everything the author placed afterwards (hotspots, cameras,
 * local lights, distance limits) was stored in that scaled space. The
 * Publisher now shows a model as it was delivered and no longer offers
 * normalizing (#1684), and the setting is to be removed. Each normalized scene
 * is converted first, so it looks exactly as it does today without it.
 *
 * HOW. For each scene with `normalization.enabled`:
 *   1. Measure the model the Publisher opens, the saved glTF, as the viewer
 *      measures it (`measureModelDiagonal`), and the published GLB if there is
 *      one, which the embed shows.
 *   2. `planRealSize`: the scale the viewer applied, from that measurement,
 *      and every stored point divided by it (`toRealSize`).
 *   3. With --apply, `applyRealSize`: one transaction per scene, refused if
 *      the scene was saved since it was measured.
 *
 * WHAT IT WILL NOT DO. A scene is reported and left alone when its model
 * cannot be measured as the viewer measures it (skinned, morphing, missing
 * files), when the published model measures differently from the saved one,
 * or when its size sits within 1% of the range's ends, where the viewer's own
 * measurement decided whether to scale at all. Those keep `normalization`, so
 * they look as they do today, and need a person.
 *
 * A live copy (`scene_published.live_copy`) keeps its own `normalization`, so
 * visitors see no change until the scene is published. Removing the setting
 * needs no copy left that still has it.
 *
 * SAFETY, the same shape as `backfill-asset-names.ts`. Reporting is the
 * default. Writing needs `--apply` together with `--confirm-host`, which must
 * match the host in `DATABASE_URL`.
 *
 *   --apply                 permit writing; refused without --confirm-host
 *   --confirm-host=<host>   must equal the host in DATABASE_URL
 *   --scene=<uuid>          restrict to one scene, for a rehearsal
 *   --out=<path>            write the full report as JSON
 *
 * Environment (no `envFile` on the nx target, on purpose - the operator states
 * which environment this is):
 *   DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY
 */
import { writeFile } from 'node:fs/promises'

import {
	measureModelDiagonal,
	PERSISTED_BAKE_FILENAME,
	referenceIn,
	referencedUris,
	resolutionKey,
	type ModelDiagonal
} from '@vctrl/core'
import { createNodeModelReader } from '@vctrl/core/node'
import { eq } from 'drizzle-orm'

import { getDbClient } from '../app/db/client'
import { scenePublished } from '../app/db/schema'
import { downloadAssets } from '../app/lib/domain/asset/asset-storage.server'
import { isUrlServedSceneAsset } from '../app/lib/domain/scene/scene-asset-roles'
import {
	planRealSize,
	type RealSizePlan
} from '../app/lib/domain/scene/scene-real-size'
import {
	applyRealSize,
	readNormalizedScenes,
	type NormalizedScene
} from '../app/lib/domain/scene/server/scene-real-size.server'
import { getSceneSettingsWithAssetsRow } from '../app/lib/domain/scene/server/scene-settings-repository.server'

const GLTF_MIME_TYPE = 'model/gltf+json'

type Db = ReturnType<typeof getDbClient>
type Reader = Awaited<ReturnType<typeof createNodeModelReader>>

interface Options {
	apply: boolean
	confirmHost: string | null
	sceneId: string | null
	outPath: string | null
}

function parseArgs(argv: string[]): Options {
	const get = (name: string) => {
		const hit = argv.find((arg) => arg.startsWith(`--${name}=`))
		return hit ? hit.slice(name.length + 3) : null
	}
	return {
		apply: argv.includes('--apply'),
		confirmHost: get('confirm-host'),
		sceneId: get('scene'),
		outPath: get('out')
	}
}

/** The saved glTF and every file linked to the scene, by the name it uses. */
async function measureSaved(
	db: Db,
	reader: Reader,
	sceneId: string
): Promise<ModelDiagonal> {
	/*
	  The files the Publisher opens the scene from, as it reads them: its
	  model's links, without the ones it serves by URL (thumbnails, artwork)
	  or the shadow bake, so a reference resolves here only as it does there.
	*/
	const stored = await db.transaction((tx) =>
		getSceneSettingsWithAssetsRow(tx, sceneId)
	)
	const rows = (stored?.assets ?? []).filter(
		(asset) =>
			!isUrlServedSceneAsset(asset) && asset.name !== PERSISTED_BAKE_FILENAME
	)
	const gltf = rows.find((row) => row.mimeType === GLTF_MIME_TYPE)
	if (!gltf) return { refused: 'no saved glTF' }

	const files = await downloadAssets(rows.map((row) => row.id))
	const json = files.get(gltf.id)
	if (!json) return { refused: 'the glTF is missing from the bucket' }

	/*
	  Keyed by the URI the glTF writes, resolved from the stored names by the
	  ladder the Publisher's loader climbs (`referenceIn`), so a scene saved
	  under flat or decoded names reads here exactly as it opens there.
	*/
	const byName = new Map<string, Uint8Array>()
	for (const row of rows) {
		const file = files.get(row.id)
		if (row.id === gltf.id || !file) continue
		// Keyed as the loaders key them. Two files under one key are two the
		// loaders hold as one, by an order this read cannot reproduce.
		const key = resolutionKey(row.name)
		if (byName.has(key)) return { refused: `two files resolve as ${row.name}` }
		byName.set(key, file.data)
	}

	try {
		const gltfJson = JSON.parse(new TextDecoder().decode(json.data))
		const resources: Record<string, Uint8Array<ArrayBuffer>> = {}
		for (const uri of referencedUris(gltfJson)) {
			const bytes = referenceIn(byName, uri)
			if (bytes) resources[uri] = new Uint8Array(bytes)
		}
		const document = await reader.readGltf(gltfJson, resources)
		return measureModelDiagonal(document)
	} catch (error) {
		return {
			refused: `the glTF did not read (${error instanceof Error ? error.message : String(error)})`
		}
	}
}

/** The published GLB, or null for a scene never published. */
async function measurePublished(
	db: Db,
	reader: Reader,
	sceneId: string
): Promise<ModelDiagonal | null> {
	const [published] = await db
		.select({ assetId: scenePublished.assetId })
		.from(scenePublished)
		.where(eq(scenePublished.sceneId, sceneId))
	if (!published) return null

	const file = (await downloadAssets([published.assetId])).get(
		published.assetId
	)
	if (!file) return { refused: 'the published GLB is missing from the bucket' }
	try {
		return measureModelDiagonal(await reader.readGlb(new Uint8Array(file.data)))
	} catch (error) {
		return {
			refused: `the published GLB did not read (${error instanceof Error ? error.message : String(error)})`
		}
	}
}

interface SceneReport {
	sceneId: string
	plan: RealSizePlan
	applied?: boolean
}

async function main() {
	const options = parseArgs(process.argv.slice(2))
	const databaseUrl = process.env.DATABASE_URL
	if (!databaseUrl) throw new Error('DATABASE_URL is not set.')

	const host = new URL(databaseUrl).hostname
	const db = getDbClient()
	const reader = await createNodeModelReader()

	console.info(
		'Target: %s%s',
		host,
		options.sceneId ? ` (scene ${options.sceneId} only)` : ''
	)

	const scenes: NormalizedScene[] = await db.transaction((tx) =>
		readNormalizedScenes(tx, options.sceneId)
	)
	console.info('Normalized scenes: %d', scenes.length)

	const reports: Array<SceneReport & { scene: NormalizedScene }> = []
	for (const scene of scenes) {
		const plan = planRealSize(
			scene.settings,
			await measureSaved(db, reader, scene.sceneId),
			await measurePublished(db, reader, scene.sceneId)
		)
		reports.push({ sceneId: scene.sceneId, plan, scene })
	}

	const converting = reports.filter(({ plan }) => plan.action === 'convert')
	const refused = reports.filter(({ plan }) => plan.action === 'refuse')
	const rebakes = converting.filter(
		({ plan }) => plan.action === 'convert' && plan.rebake
	)

	console.info('')
	console.info('To convert:                 %d', converting.length)
	console.info('Refused, left normalized:   %d', refused.length)
	console.info('Converted, bake to redo:    %d', rebakes.length)
	for (const { sceneId, plan } of refused) {
		if (plan.action === 'refuse')
			console.warn('  scene %s: %s', sceneId, plan.reason)
	}

	if (options.apply) {
		if (options.confirmHost !== host) {
			throw new Error(
				`--apply requires --confirm-host=${host} (got ${options.confirmHost ?? 'nothing'}).`
			)
		}
		/*
		  One transaction per scene: each conversion is correct on its own, and a
		  run that stops halfway leaves the rest normalized, for the next run to
		  plan again from what is stored then.
		*/
		for (const report of converting) {
			if (report.plan.action !== 'convert') continue
			const { settings } = report.plan
			report.applied = await db.transaction((tx) =>
				applyRealSize(tx, report.scene, settings)
			)
			if (!report.applied) {
				console.warn(
					'  scene %s: saved since it was measured, left for the next run',
					report.sceneId
				)
			}
		}
		console.info('')
		console.info(
			'Converted %d scenes.',
			converting.filter((report) => report.applied).length
		)
	} else {
		console.info('')
		console.info(
			'Report only. Re-run with --apply --confirm-host=%s to convert.',
			host
		)
	}

	if (options.outPath) {
		await writeFile(
			options.outPath,
			JSON.stringify(
				reports.map(({ sceneId, plan, applied }) => ({
					sceneId,
					plan,
					applied
				})),
				null,
				2
			),
			'utf8'
		)
		console.info('Report written to %s', options.outPath)
	}
}

main()
	.then(() => process.exit(0))
	.catch((error) => {
		console.error(error instanceof Error ? error.message : error)
		process.exit(1)
	})
