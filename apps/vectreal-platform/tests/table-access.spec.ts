/**
 * Which modules may query the tables that hold people's work.
 *
 * Postgres checks nothing for the app, so each of these is trusted to know
 * whose rows it reads. A module that is not here takes what it needs from one
 * that is; adding one means saying what makes its queries safe.
 */
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

import { sourceFiles } from './module-references'
import { tableAccess } from './table-access'

const APP = join(import.meta.dirname, '../app')

const MAY_QUERY: Record<string, string> = {
	// Decide who may
	'lib/domain/dashboard/dashboard-permissions.server.ts':
		'looks up the membership everything else asks for',
	'lib/domain/access/scene-lock.server.ts':
		'locks the row of a scene already resolved',
	'lib/domain/project/project-lock.server.ts':
		'locks the row of a project its caller resolved',
	'lib/domain/auth/preview-api-key-auth.server.ts':
		'matches an embed key to its project, and finds what a visitor may see',

	// Ask before they query
	'lib/domain/project/project-repository.server.ts':
		'asks for the membership, except `listOrganizationProjects`, whose caller has',
	'lib/domain/scene/server/scene-folder-repository.server.ts':
		'asks for the membership or takes a SceneAccess, except the counts and descendants of folders a caller resolved',
	'lib/domain/dashboard/dashboard-entity-loader.server.ts':
		'joins the membership',
	'lib/domain/dashboard/dashboard-facts-repository.server.ts':
		'reads what the memberships of one person cover',
	'lib/domain/auth/api-key-repository.server.ts':
		'checks that the projects of a key are in its organization',
	'lib/domain/organization/end-organization.server.ts':
		'deletes organizations its caller locked and may delete',
	'lib/domain/organization/organization-repository.server.ts':
		'resolves the membership first',
	'lib/domain/user/user-repository.server.ts':
		"works on one person's own organization and account",

	// Take a resolved scene
	'lib/domain/scene/server/scene-settings-service.server.ts':
		'writes take a SceneAccess; reads by id are for callers that resolved the scene, or are resolving it',
	'lib/domain/scene/server/scene-settings-repository.server.ts':
		'writes take a SceneAccess, or run in the service above or the conversion below',
	'lib/domain/scene/server/scene-publish.operations.server.ts':
		'takes a SceneAccess and counts its organization',
	'lib/domain/scene/server/scene-upload.operations.server.ts':
		'takes a SceneAccess and counts its organization',

	// Run over every scene, by hand
	'lib/domain/scene/server/scene-real-size.server.ts':
		'converts stored settings, from a script and no request',

	// Serve what is published
	'lib/domain/scene/server/scene-preview-repository.server.ts':
		'reads a publication by id; its callers check who may see it',
	'lib/domain/embed/oembed-scene.server.ts': 'reads a publication',

	// Handle files, not requests
	'lib/domain/asset/asset-storage.server.ts':
		'stores files for a SceneAccess; reads and deletes by ids its callers hold',
	'lib/domain/asset/asset-reclaim.server.ts':
		'deletes only files nothing refers to',

	// Count for one organization
	'lib/domain/billing/billing-dashboard-loader.server.ts':
		"counts one organization's rows for its own billing pages",

	// Read for one organization
	'lib/domain/img-to-3d/img-to-3d-job-repository.server.ts':
		'reads for the organization its caller resolved; removes only a job its caller just added',

	// Run SQL as text, on tables of their own
	'lib/domain/scene/server/scene-action-guard.server.ts':
		'keeps the write locks and recorded requests'
}

describe('the tables that hold people’s work', () => {
	const modules = sourceFiles(APP)
		.map((file) => ({
			path: relative(APP, file),
			source: readFileSync(file, 'utf8')
		}))
		.filter(({ path }) => !path.startsWith('db/'))
		.map(({ path, source }) => ({ path, ...tableAccess(path, source) }))

	it('are queried only by the modules listed here', () => {
		expect(
			modules
				.filter(({ queries }) => queries)
				.map(({ path }) => path)
				.sort()
		).toEqual(Object.keys(MAY_QUERY).sort())
	})

	it('are not handed on, where a query would not show', () => {
		expect(modules.filter(({ reExports }) => reExports)).toEqual([])
	})
})

describe('what counts as a query', () => {
	const from = "from '../../db/schema'"
	const db = "import { getDbClient } from '../../db/client'\n"

	it.each([
		[`import { scenes } ${from}`],
		[`import { scenes as rows } ${from}`],
		["import { projects } from '../../db/schema/project/projects'"],
		[`import * as schema ${from}`],
		["const { assets } = await import('../../db/schema')"],
		[`${db}getDbClient().query.scenes.findFirst()`],
		[`${db}getDbClient().execute('select 1')`],
		[`${db}getDbClient().query.users.findMany({ with: { projects: true } })`],
		[`${db}getDbClient().$client\`select 1\``],
		['tx.query.scenes.findMany()'],
		['db.select({ n: sql`(select count(*) from projects)` })'],
		[`import { sceneSettings } ${from}`]
	])('%s', (source) => {
		expect(tableAccess('a.ts', source).queries).toBe(true)
	})

	it.each([
		[`import type { scenes } ${from}`],
		[`import { type scenes } ${from}`],
		[`import { users } ${from}`],
		['command.execute()'],
		['url.query'],
		['sql`${a} is not distinct from ${b}`'],
		[`// import { scenes } ${from}`]
	])('not %s', (source) => {
		expect(tableAccess('a.ts', source).queries).toBe(false)
	})

	it.each([
		[`export { scenes } ${from}`],
		[`export * ${from}`],
		[`import { users } ${from}\nexport { users as people }`]
	])('hands it on: %s', (source) => {
		expect(tableAccess('a.ts', source).reExports).toBe(true)
	})

	it('lets a type through', () => {
		expect(
			tableAccess('a.ts', `export type { SceneRow } ${from}`).reExports
		).toBe(false)
	})
})
