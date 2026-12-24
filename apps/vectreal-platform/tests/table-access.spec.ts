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
import { tableAccess, unaskedQueries } from './table-access'

const APP = join(import.meta.dirname, '../app')

const MAY_QUERY: Record<string, string> = {
	// Decide who may
	'lib/domain/access/visible-projects.server.ts':
		'decides which projects a person can open',
	'lib/domain/dashboard/dashboard-permissions.server.ts':
		'finds a project, scene or folder among the ones a person can open',
	'lib/domain/access/scene-lock.server.ts':
		'locks the row of a scene already resolved',
	'lib/domain/project/project-lock.server.ts':
		'locks the row of a project its caller resolved',
	'lib/domain/auth/preview-api-key-auth.server.ts':
		'matches an embed key to its project, and finds what a visitor may see',

	// Ask before they query
	'lib/domain/project/project-repository.server.ts':
		'joins what the person can open',
	'lib/domain/project/project-members.server.ts':
		'puts people on a project its caller resolved',
	'lib/domain/organization/organization-projects.server.ts':
		'joins what the reader can open',
	'lib/domain/project/project-people.server.ts':
		'finds the project among the ones the person can open, and asks who may choose its people',
	'lib/domain/scene/server/scene-folder-repository.server.ts':
		'joins what the person can open, or takes a SceneAccess',
	'lib/domain/dashboard/dashboard-entity-loader.server.ts':
		'joins what the person can open',
	'lib/domain/dashboard/dashboard-facts-repository.server.ts':
		'joins what the person can open',
	'lib/domain/auth/api-key-repository.server.ts':
		'checks that the projects of a key are in its organization',
	'lib/domain/project/release-project-files.server.ts':
		'keeps files of projects its caller may delete for the scenes using them',
	'lib/domain/organization/end-organization.server.ts':
		'deletes organizations its caller locked and may delete',
	'lib/domain/organization/organization-repository.server.ts':
		'resolves the membership first',
	'lib/domain/user/user-repository.server.ts':
		"works on one person's own organization and account",
	'lib/domain/invitation/find-invitation.server.ts':
		'names the projects one invitation is for',
	'lib/domain/invitation/send-invitation.server.ts':
		'resolves the role of the person who invites first',
	'lib/domain/invitation/project-invitations.server.ts':
		'resolves the role of the person who invites first',
	'lib/domain/invitation/answer-invitation.server.ts':
		'adds a person to the projects their own invitation names',

	// Take a resolved scene
	'lib/domain/scene/server/scene-settings-service.server.ts':
		'writes take a SceneAccess; reads by id are for callers that resolved the scene, or are resolving it',
	'lib/domain/scene/server/live-scene-copy.server.ts':
		'runs inside a write that holds the scene, after its access was checked',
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

/**
 * Which modules may read who belongs to an organization. Belonging to one is
 * not a right to open everything in it, so what a person can open is never
 * worked out from this. The functions here that reach projects all the same
 * are named in `NEED_NOT_ASK`.
 */
const MAY_READ_MEMBERSHIPS: Record<string, string> = {
	'lib/domain/access/visible-projects.server.ts':
		'decides which projects a person can open',
	'lib/domain/dashboard/dashboard-permissions.server.ts':
		'answers a role in an organization',
	'lib/domain/organization/organization-repository.server.ts':
		'keeps the memberships',
	'lib/domain/user/user-repository.server.ts':
		"finds and creates a person's own organization, and lists theirs",
	'lib/domain/organization/organization-projects.server.ts':
		'names the projects of people already in the organization',
	'lib/domain/project/project-people.server.ts':
		'names who is on a project and who could be',
	'lib/domain/user/account-deletion.server.ts':
		'decides what a deleted person leaves behind',
	'lib/domain/auth/api-key-repository.server.ts':
		'asks whose keys a role may manage',
	'lib/domain/agent/agent-grant-repository.server.ts':
		'ties a grant to a current membership',
	'lib/domain/invitation/invitation-rows.server.ts':
		'counts the seats taken, and asks whether a sender may still invite',
	'lib/domain/invitation/find-invitation.server.ts':
		'asks whether the sender may still invite',
	'lib/domain/invitation/send-invitation.server.ts':
		'refuses an address that is in the organization already',
	'lib/domain/invitation/answer-invitation.server.ts':
		'adds the person who said yes'
}

/**
 * The functions that read or write projects, scenes or folders and do not ask
 * which of them the person can open, each with why it need not.
 */
const NEED_NOT_ASK: Record<string, Record<string, string>> = {
	'lib/domain/access/visible-projects.server.ts': {
		visibleProjects: 'is what the others ask'
	},
	'lib/domain/project/project-repository.server.ts': {
		countOrganizationProjects: 'counts against the plan, and names none',
		createProject: 'asks for the role in the organization it adds to'
	},
	'lib/domain/project/project-lock.server.ts': {
		lockProject: 'locks a project its caller resolved, and returns nothing'
	},
	'lib/domain/project/release-project-files.server.ts': {
		releaseProjectFiles: 'runs for projects its caller may delete',
		findFilesInUseElsewhere:
			'finds the scenes that use files of those projects, and names them to nobody'
	},
	'lib/domain/scene/server/scene-folder-repository.server.ts': {
		getSceneFolderById: 'is called with a folder already found',
		getSceneFolderDescendantIds: 'walks down from a folder already found',
		getSceneFolderChildCounts: 'counts inside folders already found',
		assertFolderQuota: 'counts against the plan, and names none',
		assertOwnFolders: 'checks folders already found below one the person opened'
	},
	'lib/domain/scene/server/scene-settings-service.server.ts': {
		getProjectIdFromScene:
			'tells a save whether the scene exists; the save then asks',
		getSceneMetadata: 'is called with a scene already found',
		publishSceneWithin: 'is called with a scene resolved for publishing',
		assertFolderInProject: 'checks a folder against a resolved project',
		ensureSceneFolder: "finds the person's own folder in a resolved project"
	},
	'lib/domain/scene/server/live-scene-copy.server.ts': {
		takeLiveCopy: 'copies a scene the write around it already holds'
	},
	'lib/domain/scene/server/scene-publish.operations.server.ts': {
		assertPublishLimits: 'counts against the plan, and names none'
	},
	'lib/domain/asset/asset-storage.server.ts': {
		getProjectOrganizationId: 'finds whose storage a resolved project uses',
		findSceneThumbnailAsset: 'is called with a scene already found',
		isReferencedSql: 'tells whether anything still uses a file'
	},

	// For one organization, after asking for the person's role in it
	'lib/domain/auth/api-key-repository.server.ts': {
		verifyProjectsInOrganization: 'runs after the role check of its callers',
		getAllUserApiKeys: 'asks for the roles that may read keys',
		getApiKeyById: 'asks for the role that may read keys',
		createApiKey: 'asks for the role that may create keys'
	},
	'lib/domain/billing/billing-dashboard-loader.server.ts': {
		loadOrgUsage: 'runs for the billing pages of one organization',
		loadProjectUsageBreakdown: 'runs for the billing pages of one organization',
		loadStorageByAssetType: 'runs for the billing pages of one organization',
		loadLargestAssets: 'runs for the billing pages of one organization',
		loadHeaviestScenes: 'runs for the billing pages of one organization'
	},
	'lib/domain/organization/organization-repository.server.ts': {
		assertMayDeleteOrganization: 'counts what deleting it would take along'
	},
	'lib/domain/organization/end-organization.server.ts': {
		deleteWithContent: 'deletes an organization its caller may delete'
	},
	'lib/domain/invitation/find-invitation.server.ts': {
		findInvitation: 'names only the projects somebody is invited to',
		getProjectsOfInvitations: 'for whoever may invite, who opens every project'
	},
	'lib/domain/invitation/project-invitations.server.ts': {
		assertProjectOf: 'follows the role check: whoever may invite opens them all'
	},
	'lib/domain/user/user-repository.server.ts': {
		findDefaultProjectDb: "looks in the person's own organization",
		getOrCreateDefaultProjectDb: "adds to the person's own organization",
		saveOnboarding: 'renames only in the organization the person owns'
	},

	// For visitors, who are nobody's member
	'lib/domain/auth/preview-api-key-auth.server.ts': {
		findLiveKeyForScene: 'matches a key to the project the scene is in',
		findPublishedEmbedProject: 'finds what is published'
	},
	'lib/domain/scene/server/scene-preview-repository.server.ts': {
		selectPublishedScene: 'finds what is published'
	},
	'lib/domain/embed/oembed-scene.server.ts': {
		findOEmbedScene: 'finds what is published'
	}
}

describe('the tables that hold people’s work', () => {
	const modules = sourceFiles(APP)
		.map((file) => ({
			path: relative(APP, file),
			source: readFileSync(file, 'utf8')
		}))
		.filter(({ path }) => !path.startsWith('db/'))
		.map(({ path, source }) => ({ path, source, ...tableAccess(path, source) }))

	it('are queried only by the modules listed here', () => {
		expect(
			modules
				.filter(({ queries }) => queries)
				.map(({ path }) => path)
				.sort()
		).toEqual(Object.keys(MAY_QUERY).sort())
	})

	it('are not handed on, where a query would not show', () => {
		expect(
			modules.filter(({ reExports }) => reExports).map(({ path }) => path)
		).toEqual([])
	})

	it('are not looked up through the memberships of an organization', () => {
		expect(
			modules
				.filter(({ tables }) => tables.has('organizationMemberships'))
				.map(({ path }) => path)
				.sort()
		).toEqual(Object.keys(MAY_READ_MEMBERSHIPS).sort())
	})

	it('are read only after asking what the person can open', () => {
		const unasked = modules
			.filter(({ queries }) => queries)
			.map(({ path, source }) => [path, unaskedQueries(path, source).sort()])
			.filter(([, functions]) => functions.length)

		expect(Object.fromEntries(unasked)).toEqual(
			Object.fromEntries(
				Object.entries(NEED_NOT_ASK).map(([path, functions]) => [
					path,
					Object.keys(functions).sort()
				])
			)
		)
	})
})

describe('what counts as asking', () => {
	const imports =
		"import { projects, scenes, sceneFolders, users } from '../../db/schema'\n"
	const query = 'db.select().from(scenes)'

	it.each([
		['calls it', `function list() { visibleProjects(db, id); ${query} }`],
		[
			'calls a function that does',
			`function check() { resolveSceneMembership(a, b) }
			function list() { check(); ${query} }`
		],
		['takes a scene', `function list(scene: SceneAccess) { ${query} }`],
		[
			'calls a method that does',
			`class Scenes {
				check() { resolveSceneMembership(a, b) }
				list() { this.check(); ${query} }
			}`
		],
		['only names a type', 'function list(): typeof scenes.$inferSelect {}'],
		['reads something else', 'function list() { db.select().from(users) }']
	])('one that %s', (_, source) => {
		expect(unaskedQueries('a.ts', imports + source)).toEqual([])
	})

	it.each([
		['reads', `function list() { ${query} }`],
		['reads in an arrow function', `const list = () => ${query}`],
		['reads in a method', `class Scenes { list() { ${query} } }`],
		[
			'reads through the query API',
			'function list() { db.query.scenes.findMany() }'
		],
		[
			'reaches them from another table',
			'function list() { db.query.organizations.findMany({ with: { projects: true } }) }'
		],
		['counts', 'function list() { db.$count(projects) }'],
		[
			'puts the table in text',
			'function list() { sql`select 1 from ${scenes}` }'
		],
		['joins', 'function list() { db.select().from(a).leftJoin(projects, b) }'],
		['writes', 'function list() { db.update(sceneFolders).set({}) }'],
		['runs it as text', 'function list() { sql`select 1 from scene_folders` }'],
		[
			'calls a function that does not',
			`function check() { return list() }
			function list() { check(); ${query} }`
		]
	])('not one that only %s', (_, source) => {
		expect(unaskedQueries('a.ts', imports + source)).toEqual(['list'])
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

	it('sees through a namespace, whatever it is called', () => {
		const source =
			"import * as tables from '../../db/schema'\nfunction list() { db.select().from(tables.scenes).innerJoin(tables.organizationMemberships, x) }"

		expect(unaskedQueries('a.ts', source)).toEqual(['list'])
		expect(
			tableAccess('a.ts', source).tables.has('organizationMemberships')
		).toBe(true)
	})

	it('not under another name either', () => {
		expect(
			unaskedQueries(
				'a.ts',
				"import { scenes as rows } from '../../db/schema'\nfunction list() { db.select().from(rows) }"
			)
		).toEqual(['list'])
	})
})
