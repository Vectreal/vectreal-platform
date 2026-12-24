/**
 * Runs what `route-access.ts` declares: every handler that serves somebody's
 * project, folder, scene, key or organization, called by everybody it should
 * tell apart.
 *
 * Someone outside the organization and someone removed from it get the answer
 * an id that does not exist gets. Each role gets what the role table says, and
 * the table is changed under the handler to show that it asks for the
 * operations a case names and no other. Whoever is refused leaves every row
 * and stored file as it was. Whoever is allowed sends the same request and gets
 * what it asks for, so no refusal is about a request that never worked.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

import { eq, inArray } from 'drizzle-orm'
import { getTableColumns, is } from 'drizzle-orm'
import { PgTable, type PgColumn } from 'drizzle-orm/pg-core'
import { RouterContextProvider } from 'react-router'
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import { DASHBOARD_CONFIRMATION_TOKEN } from '../../app/lib/domain/dashboard/dashboard-confirmation'
import { serializeDashboardMutationRequest } from '../../app/lib/domain/dashboard/dashboard-mutations'
import {
	DASHBOARD_OPERATION_ROLES,
	PROJECT_CREATOR_OPERATIONS
} from '../../app/lib/domain/dashboard/dashboard-operations'
import { audiences, ROUTE_ACCESS, type Needs } from '../route-access'
import {
	createSaveAccessWorld,
	type SaveAccessWorld
} from './scene-save-access-world'

import type { AgentActor } from '../../app/lib/domain/agent/agent-actor.server'
import type { DashboardMutationRequest } from '../../app/lib/domain/dashboard/dashboard-mutations'
import type { MembershipRole } from '../../app/lib/domain/dashboard/dashboard-operations'
import type { HandlerAccess } from '../route-access'

/** The operations the role table allows nobody, while a test says so. */
const denied = vi.hoisted(() => ({
	is: (_operation: string): boolean => false
}))
vi.mock(
	'../../app/lib/domain/dashboard/dashboard-operations',
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import('../../app/lib/domain/dashboard/dashboard-operations')
			>()
		return {
			...actual,
			canPerformDashboardOperation: (
				...[operation, actor]: Parameters<
					typeof actual.canPerformDashboardOperation
				>
			) =>
				!denied.is(operation) &&
				actual.canPerformDashboardOperation(operation, actor)
		}
	}
)

// No test may write to anybody, whatever keys the shell holds.
vi.mock('../../app/lib/email/invitation-email-sender.server', () => ({
	sendInvitationEmail: async () => {}
}))
vi.mock('../../app/lib/http/csrf.server', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../app/lib/http/csrf.server')>()),
	ensureValidCsrfToken: async () => null,
	ensureValidCsrfFormData: async () => null
}))

/** A Stripe account without a customer in it. */
vi.mock('../../app/lib/stripe.server', () => {
	const none = async function* () {}
	return {
		isStripeConfigured: () => true,
		getStripeClient: () => ({
			subscriptions: { list: none, search: none },
			prices: { list: async () => ({ data: [] }) }
		})
	}
})

vi.mock('../../app/lib/supabase.server', async () => {
	const { getAuthUser } = await import('../../app/lib/http/auth.server')
	return {
		createSupabaseClient: async (request: Request) => ({
			client: {
				auth: {
					oauth: {
						listGrants: async () => ({ data: [], error: null }),
						getAuthorizationDetails: async () => ({
							data: null,
							error: { message: 'unknown' }
						})
					},
					getUser: async () => {
						const auth = (await getAuthUser(request)) as { user: unknown }
						return { data: { user: auth.user }, error: null }
					}
				}
			}
		})
	}
})

/** One of everything a request can name. */
interface Ids {
	organizationId: string
	projectId: string
	folderId: string
	sceneId: string
	assetId: string
	keyId: string
	memberId: string
	/** Another in the same project. */
	spareFolderId: string
	/** One nobody answered yet. */
	invitationId: string
	/** One into the project, for somebody external. */
	projectInvitationId: string
}

interface Call {
	params?: Record<string, string>
	search?: Record<string, string>
	form?: Record<string, string>
	json?: unknown
	context?: object
}

interface Case {
	name: string
	/** Every operation the request needs, and no other. */
	may: Needs[]
	/** Operations that decide how much an answer says, and refuse nobody. */
	cuts?: Needs[]
	/** `named` is what the caller asks for; `own` is what is theirs. */
	call: (named: Ids, own: Ids) => Call
	/** Puts another's thing among the caller's own, which nobody may. */
	mixes?: true
	/** What a page is opened for, where an id in it says too little. */
	shows?: string
	/** What an allowed action writes, looked for in the rows. */
	adds?: (named: Ids, caller: string) => string
	/** What it takes away. */
	removes?: (named: Ids, caller: string) => string
	/** An action that changes nothing. */
	reads?: true
	/** Whether the scene is published. */
	published?: true
	/** The organization holds nothing. */
	bare?: true
	/** An owner is refused for a reason that is not the role. */
	notForOwner?: true
}

const mutation = (request: DashboardMutationRequest): Call => ({
	form: serializeDashboardMutationRequest(request)
})

const into = (folderId: string) => ({ kind: 'folder', folderId }) as const

/** By module and handler. Every `member` entry in the table needs one. */
const CASES: Record<string, Case[]> = {
	'./routes/layouts/publisher-layout.tsx loader': [
		{
			name: 'open a scene',
			shows: '"sceneManifest":{',
			may: ['scene:read'],
			call: ({ sceneId }) => ({ params: { sceneId } })
		},
		{
			name: 'be offered to publish and unpublish it',
			shows: '"publishRights":{"canPublish":true,"canUnpublish":true}',
			may: ['scene:read'],
			cuts: ['scene:publish', 'scene:unpublish'],
			call: ({ sceneId }) => ({ params: { sceneId } })
		}
	],
	'./routes/layouts/preview-layout.tsx loader': [
		{
			name: 'preview a scene',
			shows: '"manifest":{',
			published: true,
			may: ['scene:read'],
			call: ({ projectId, sceneId }) => ({ params: { projectId, sceneId } })
		},
		{
			name: "preview a scene under the caller's own project",
			shows: '"manifest":{',
			may: ['scene:read'],
			mixes: true,
			published: true,
			call: ({ sceneId }, { projectId }) => ({ params: { projectId, sceneId } })
		}
	],
	'./routes/api/scenes.$sceneId.ts loader': [
		{
			name: 'read a scene',
			may: ['scene:read'],
			call: ({ sceneId }) => ({ params: { sceneId } })
		},
		{
			name: 'read a draft as its preview',
			may: ['scene:read'],
			call: ({ projectId, sceneId }) => ({
				params: { sceneId },
				search: { preview: '1', projectId }
			})
		}
	],
	'./routes/dashboard-page/projects/project.tsx loader': [
		{
			name: 'open a project',
			may: ['project:read'],
			call: ({ projectId }) => ({ params: { projectId } })
		}
	],
	'./routes/dashboard-page/projects/projects-new.tsx action': [
		{
			name: 'create a project',
			adds: () => '"name":"New project"',
			may: ['project:create'],
			call: ({ organizationId }) => ({
				form: { name: 'New project', organizationId }
			})
		}
	],
	'./routes/dashboard-page/projects/projects-people.tsx loader': [
		{
			name: 'open the people of a project',
			shows: '"alwaysOpen":',
			may: ['project-member:manage'],
			cuts: ['organization-member:invite'],
			call: ({ projectId }) => ({ params: { projectId } })
		}
	],
	'./routes/dashboard-page/projects/projects-people.tsx action': [
		{
			name: 'make a project private and add somebody',
			adds: () => '"access":"private"',
			may: ['project-member:manage'],
			call: ({ projectId, memberId }) => ({
				params: { projectId },
				form: { access: 'private', add: memberId }
			})
		},
		{
			name: 'invite somebody into a project',
			adds: () => `"email":"${INVITED}"`,
			may: ['project-member:manage', 'organization-member:invite'],
			call: ({ projectId }) => ({
				params: { projectId },
				form: { invite: INVITED }
			})
		},
		{
			name: 'take a project out of an invitation',
			adds: () => '"withdrawnAt":"20',
			may: ['project-member:manage', 'organization-member:invite'],
			call: ({ projectId, projectInvitationId }) => ({
				params: { projectId },
				form: { withdraw: projectInvitationId }
			})
		}
	],
	'./routes/dashboard-page/projects/projects-edit.tsx loader': [
		{
			name: 'open the settings of a project',
			may: ['project:update', 'project:read'],
			call: ({ projectId }) => ({ params: { projectId } })
		}
	],
	'./routes/dashboard-page/projects/projects-edit.tsx action': [
		{
			name: 'rename a project',
			adds: () => '"name":"New name"',
			may: ['project:update'],
			call: ({ projectId }) => ({
				params: { projectId },
				form: { name: 'New name' }
			})
		},
		{
			name: 'choose the sites that may embed a project',
			adds: () => '"allowedEmbedDomains":"example.com"',
			may: ['project:update', 'project-embed-domains:update'],
			call: ({ projectId }) => ({
				params: { projectId },
				form: {
					name: 'Access',
					allowedEmbedDomains: 'example.com',
					embedRestricted: 'on'
				}
			})
		}
	],
	'./routes/api/scenes.$sceneId.assets.$assetId.ts loader': [
		{
			name: 'read a file',
			may: ['scene:read'],
			call: ({ sceneId, assetId }) => ({ params: { sceneId, assetId } })
		},
		{
			name: "read a file through the caller's own scene",
			may: ['scene:read'],
			mixes: true,
			call: ({ assetId }, { sceneId }) => ({ params: { sceneId, assetId } })
		}
	],
	'./routes/api/scenes.$sceneId.thumbnail.$assetId.ts loader': [
		{
			name: 'read a thumbnail',
			may: ['scene:read'],
			call: ({ sceneId, assetId }) => ({ params: { sceneId, assetId } })
		},
		{
			name: "read a thumbnail through the caller's own scene",
			may: ['scene:read'],
			mixes: true,
			call: ({ assetId }, { sceneId }) => ({ params: { sceneId, assetId } })
		}
	],
	'./routes/dashboard-page/projects/scene.tsx loader': [
		{
			name: 'open the scene page',
			may: ['scene:read', 'project:read'],
			call: ({ projectId, sceneId }) => ({ params: { projectId, sceneId } })
		},
		{
			name: "open the scene page under the caller's own project",
			may: ['scene:read', 'project:read'],
			mixes: true,
			call: ({ sceneId }, { projectId }) => ({ params: { projectId, sceneId } })
		}
	],
	'./routes/dashboard-page/projects/folder.tsx loader': [
		{
			name: 'open a folder',
			may: ['project:read'],
			call: ({ projectId, folderId }) => ({ params: { projectId, folderId } })
		},
		{
			name: "open a folder under the caller's own project",
			may: ['project:read'],
			mixes: true,
			call: ({ folderId }, { projectId }) => ({
				params: { projectId, folderId }
			})
		}
	],
	'./routes/api/dashboard.mutations.ts action': [
		{
			name: 'create a folder',
			adds: () => '"name":"New"',
			may: ['scene-folder:create'],
			call: ({ projectId }) =>
				mutation({
					verb: 'create-folder',
					projectId,
					name: 'New',
					description: null,
					parentFolderId: null
				})
		},
		{
			name: "create a folder in the caller's project under another's folder",
			adds: () => '"name":"New"',
			may: ['scene-folder:create', 'project:read'],
			mixes: true,
			call: ({ folderId }, { projectId }) =>
				mutation({
					verb: 'create-folder',
					projectId,
					name: 'New',
					description: null,
					parentFolderId: folderId
				})
		},
		{
			name: 'rename a project',
			adds: () => '"name":"New"',
			may: ['project:update'],
			call: ({ projectId }) =>
				mutation({
					verb: 'rename',
					target: { type: 'project', id: projectId },
					name: 'New'
				})
		},
		{
			name: 'rename a folder',
			adds: () => '"name":"New"',
			may: ['scene-folder:update'],
			call: ({ folderId }) =>
				mutation({
					verb: 'rename',
					target: { type: 'folder', id: folderId },
					name: 'New'
				})
		},
		{
			name: 'rename a scene',
			adds: () => '"name":"New"',
			may: ['scene:update'],
			call: ({ sceneId }) =>
				mutation({
					verb: 'rename',
					target: { type: 'scene', id: sceneId },
					name: 'New'
				})
		},
		{
			name: 'move a scene',
			adds: ({ folderId }) => `"folderId":"${folderId}"`,
			may: ['scene:move', 'project:read'],
			call: ({ sceneId, folderId }) =>
				mutation({
					verb: 'move',
					targets: [{ type: 'scene', id: sceneId }],
					moveTarget: into(folderId)
				})
		},
		{
			name: 'move a folder',
			adds: ({ spareFolderId }) => `"parentFolderId":"${spareFolderId}"`,
			may: ['scene-folder:move', 'project:read'],
			call: ({ folderId, spareFolderId }) =>
				mutation({
					verb: 'move',
					targets: [{ type: 'folder', id: folderId }],
					moveTarget: into(spareFolderId)
				})
		},
		{
			name: "move the caller's scene into another's folder",
			adds: ({ folderId }) => `"folderId":"${folderId}"`,
			may: ['scene:move', 'project:read'],
			mixes: true,
			call: ({ folderId }, { sceneId }) =>
				mutation({
					verb: 'move',
					targets: [{ type: 'scene', id: sceneId }],
					moveTarget: into(folderId)
				})
		},
		{
			name: "move the caller's folder into another's folder",
			adds: ({ folderId }) => `"parentFolderId":"${folderId}"`,
			may: ['scene-folder:move', 'project:read'],
			mixes: true,
			call: ({ folderId }, own) =>
				mutation({
					verb: 'move',
					targets: [{ type: 'folder', id: own.folderId }],
					moveTarget: into(folderId)
				})
		},
		...(['scene', 'folder', 'project'] as const).map((type): Case => ({
			name: `delete a ${type}`,
			removes: (named) => `"id":"${named[`${type}Id`]}"`,
			may: [type === 'folder' ? 'scene-folder:delete' : `${type}:delete`],
			call: (named) =>
				mutation({
					verb: 'delete',
					targets: [{ type, id: named[`${type}Id`] }],
					confirmationText: DASHBOARD_CONFIRMATION_TOKEN
				})
		}))
	],
	'./routes/api/projects.$projectId.api-keys.ts loader': [
		{
			name: 'list the keys of a project',
			may: ['api-key:read', 'project:read'],
			call: ({ projectId }) => ({ params: { projectId } })
		}
	],
	'./routes/api/projects.$projectId.api-keys.ts action': [
		{
			name: 'create a key for a project',
			adds: () => '"name":"Embed key for Access"',
			may: ['api-key:create', 'project:read'],
			call: ({ projectId }) => ({
				params: { projectId },
				form: { intent: 'create' }
			})
		}
	],
	'./routes/dashboard-page/api-keys.tsx action': [
		{
			name: 'rotate a key',
			removes: ({ keyId }) => `"hash-${keyId}"`,
			may: ['api-key:rotate', 'api-key:read'],
			call: ({ keyId }) => ({ form: { intent: 'rotate', apiKeyId: keyId } })
		},
		{
			name: 'revoke a key',
			adds: () => '"revokedAt":"',
			may: ['api-key:revoke', 'api-key:read'],
			call: ({ keyId }) => ({ form: { intent: 'revoke', apiKeyId: keyId } })
		}
	],
	'./routes/dashboard-page/api-keys-new.tsx action': [
		{
			name: 'create a key',
			adds: () => '"name":"New key"',
			may: ['api-key:create'],
			call: ({ organizationId, projectId }) => newKey(organizationId, projectId)
		},
		{
			name: "create a key in the caller's organization for another's project",
			adds: () => '"name":"New key"',
			may: ['api-key:create'],
			mixes: true,
			call: ({ projectId }, { organizationId }) =>
				newKey(organizationId, projectId)
		}
	],
	'./routes/dashboard-page/api-keys-edit.tsx loader': [
		{
			name: 'open a key',
			may: ['api-key:read'],
			call: ({ keyId }) => ({ params: { keyId } })
		}
	],
	'./routes/dashboard-page/api-keys-edit.tsx action': [
		{
			name: 'edit a key',
			adds: () => '"name":"Edited key"',
			may: ['api-key:update', 'api-key:read'],
			call: ({ keyId, projectId }) => editedKey(keyId, projectId)
		},
		{
			name: "give the caller's key another's project",
			adds: () => '"name":"Edited key"',
			may: ['api-key:update', 'api-key:read'],
			mixes: true,
			call: ({ projectId }, { keyId }) => editedKey(keyId, projectId)
		}
	],
	'./routes/api/scenes.$sceneId.ts action': [
		{
			name: 'read the settings of a scene',
			may: ['scene:read'],
			reads: true,
			call: ({ sceneId }) => ({
				params: { sceneId },
				form: { action: 'get-scene-settings', sceneId }
			})
		},
		{
			name: 'rename a scene',
			adds: () => '"name":"New"',
			may: ['scene:update'],
			call: ({ sceneId }) => ({
				params: { sceneId },
				form: { action: 'update-scene-metadata', name: 'New' }
			})
		},
		{
			name: 'take a scene off the web',
			removes: ({ sceneId }) => `"sceneId":"${sceneId}","assetId"`,
			may: ['scene:unpublish'],
			published: true,
			call: ({ sceneId }) => ({
				params: { sceneId },
				form: { action: 'revoke-scene-publish', sceneId }
			})
		}
	],
	'./routes/dashboard-page/organizations.$organizationId.tsx loader': [
		{
			name: 'open an organization',
			may: ['membership'],
			cuts: ['organization-member:read'],
			call: ({ organizationId }) => ({ params: { organizationId } })
		}
	],
	'./routes/dashboard-page/organizations.$organizationId.tsx action': [
		{
			name: 'rename an organization',
			adds: () => '"name":"New name"',
			may: ['organization:update'],
			call: ({ organizationId }) =>
				organization(organizationId, 'update-name', { name: 'New name' })
		},
		{
			name: 'invite somebody',
			adds: () => `"email":"${INVITED}"`,
			may: ['organization-member:invite'],
			call: ({ organizationId }) =>
				organization(organizationId, 'invite-member', {
					email: INVITED,
					role: 'member'
				})
		},
		{
			name: 'send an invitation again',
			adds: () => '"sentCount":2',
			may: ['organization-member:invite'],
			call: ({ organizationId, invitationId }) =>
				organization(organizationId, 'resend-invitation', { invitationId })
		},
		{
			name: 'withdraw an invitation',
			adds: () => '"withdrawnAt":"20',
			may: ['organization-member:invite'],
			call: ({ organizationId, invitationId }) =>
				organization(organizationId, 'withdraw-invitation', { invitationId })
		},
		{
			name: 'change a role',
			adds: (named) => membership(named, named.memberId, 'admin'),
			may: ['organization-member:update'],
			call: ({ organizationId, memberId }) =>
				organization(organizationId, 'update-role', {
					targetUserId: memberId,
					role: 'admin'
				})
		},
		{
			name: 'hand an organization over',
			adds: (named) => membership(named, named.memberId, 'owner'),
			may: ['organization:hand-over'],
			call: ({ organizationId, memberId }) =>
				organization(organizationId, 'make-owner', { targetUserId: memberId })
		},
		{
			name: 'remove somebody',
			removes: (named) => membership(named, named.memberId),
			may: ['organization-member:remove'],
			call: ({ organizationId, memberId }) =>
				organization(organizationId, 'remove-member', {
					targetUserId: memberId
				})
		},
		{
			name: 'leave',
			removes: (named, caller) => membership(named, caller),
			may: ['membership'],
			notForOwner: true,
			call: ({ organizationId }) =>
				organization(organizationId, 'leave-organization')
		},
		{
			name: 'delete an organization',
			removes: ({ organizationId }) => `"id":"${organizationId}"`,
			may: ['organization:delete'],
			bare: true,
			call: ({ organizationId }) =>
				organization(organizationId, 'delete-organization')
		}
	]
}

const newKey = (organizationId: string, projectId: string): Call => ({
	form: {
		name: 'New key',
		organizationId,
		projectIds: JSON.stringify([projectId]),
		expiration: '30'
	}
})
const editedKey = (keyId: string, projectId: string): Call => ({
	params: { keyId },
	form: { name: 'Edited key', projectIds: JSON.stringify([projectId]) }
})
/** How somebody's place in an organization reads in its row. */
const membership = (
	{ organizationId }: Ids,
	userId: string,
	role?: MembershipRole
) =>
	`"userId":"${userId}","organizationId":"${organizationId}","role":"${role ?? ''}`

const invitedId = randomUUID()
const INVITED = `invited-${randomUUID()}@access.test`
const organization = (
	organizationId: string,
	intent: string,
	fields: Record<string, string> = {}
): Call => ({ params: { organizationId }, form: { intent, ...fields } })

/** Let in by the layout around it, which `lab-layout.spec.ts` holds. */
const HELD_BY_LAYOUT = './routes/dashboard-page/lab/generations.tsx loader'

const V1 = [
	['projects.$projectId.scenes', 'loader', 'GET'],
	['projects.$projectId.scenes', 'action', 'POST'],
	['projects.$projectId.embed-keys', 'loader', 'GET'],
	['projects.$projectId.embed-keys', 'action', 'POST'],
	['projects.$projectId.allowed-domains', 'loader', 'GET'],
	['projects.$projectId.allowed-domains', 'action', 'PUT'],
	['scenes.$sceneId.publication', 'action', 'POST'],
	['scenes.$sceneId.publication', 'action', 'DELETE'],
	['scenes.$sceneId.embed', 'loader', 'GET'],
	['scenes.$sceneId.settings', 'loader', 'GET'],
	['scenes.$sceneId.settings', 'action', 'PATCH']
] as const

const isFor = (
	file: string,
	handler: 'loader' | 'action',
	...who: HandlerAccess['who'][]
) => audiences(file, handler).some((audience) => who.includes(audience.who))

const importRoute = (file: string) =>
	import(join(import.meta.dirname, '../../app', file))

interface Answer {
	status: number
	body: unknown
}

/** What a handler answered, however it answered it. */
async function answerOf(run: () => Promise<unknown>): Promise<Answer> {
	const result = await run().catch((thrown: unknown) => {
		if (thrown instanceof Response) return thrown
		throw thrown
	})
	if (result instanceof Response) {
		const text = await result.text()
		let body: unknown = text
		try {
			body = JSON.parse(text)
		} catch {
			// A page's refusal is plain text.
		}
		return { status: result.status, body }
	}
	const { data, init } = result as {
		data?: unknown
		init?: { status?: number } | null
	}
	return { status: init?.status ?? 200, body: data ?? result }
}

/** The same value with every promise a page streams waited for. */
async function settled(value: unknown): Promise<unknown> {
	const ready = await value
	if (Array.isArray(ready)) return Promise.all(ready.map(settled))
	if (ready && Object.getPrototypeOf(ready) === Object.prototype) {
		return Object.fromEntries(
			await Promise.all(
				Object.entries(ready).map(
					async ([key, inner]) => [key, await settled(inner)] as const
				)
			)
		)
	}
	return ready
}

/** The pages whose loader lists what a person has. */
const LISTS = [
	'./routes/layouts/dashboard-layout.tsx',
	'./routes/dashboard-page/dashboard-page.tsx',
	'./routes/dashboard-page/usage.tsx',
	'./routes/api/scene-location-options.ts',
	'./routes/layouts/publisher-layout.tsx',
	'./routes/dashboard-page/projects/projects.tsx',
	'./routes/dashboard-page/projects/projects-new.tsx',
	'./routes/dashboard-page/settings.tsx',
	'./routes/dashboard-page/organizations.tsx',
	'./routes/dashboard-page/api-keys.tsx',
	'./routes/dashboard-page/api-keys-new.tsx'
]

/** Refused by its status, by a form's error, or target by target. */
function isRefused({ status, body }: Answer): boolean {
	// A crash refuses nobody.
	expect(status, JSON.stringify(body)).toBeLessThan(500)
	if (status >= 400) return true
	const { error, refused, data } = (body ?? {}) as {
		error?: unknown
		refused?: boolean
		data?: { summary?: { succeeded: number } }
	}
	return Boolean(error) || refused === true || data?.summary?.succeeded === 0
}

/** Refused for the role, rather than as something that is not there. */
function isRefusedByRole(answer: Answer): boolean {
	const said = JSON.stringify(answer.body)
	return (
		isRefused(answer) &&
		(answer.status === 403 ||
			/"refused":true|"code":"forbidden"|Your role is \w+\.|must be an admin or owner/.test(
				said
			))
	)
}

/** What ties a row to an organization, nearest first. */
const SCOPES = [
	'organizationId',
	'projectId',
	'sceneId',
	'sceneSettingsId',
	'apiKeyId',
	'folderId'
] as const

/** Tables no organization's rows are in. */
const UNSCOPED = [
	'agentIdempotencyKeys',
	'billingWebhookEvents',
	'consentRecords',
	'contactSubmissions',
	'groupMemberships',
	'groups',
	'modelIntakeLetterScans',
	'modelIntakeLetters',
	'modelIntakeSubmissions',
	'sceneRuntimeLimits',
	'users'
]

describe('what each route refuses', () => {
	let world: SaveAccessWorld
	const strangerId = randomUUID()
	const formerId = randomUUID()
	const adminId = randomUUID()

	const key = async (
		organizationId: string,
		projectId: string,
		userId: string
	) => {
		const id = randomUUID()
		await world.db.insert(world.schema.apiKeys).values({
			id,
			organizationId,
			userId,
			name: 'Key',
			hashedKey: `hash-${id}`,
			keyPreview: id.slice(0, 4),
			kind: 'embed'
		})
		await world.db
			.insert(world.schema.apiKeyProjects)
			.values({ apiKeyId: id, projectId })
		return id
	}

	/** An organization with somebody in every role, and a person removed. */
	const organizationOf = async (ownerId: string) => {
		const { db, schema, people } = world
		const id = randomUUID()
		await db
			.insert(schema.organizations)
			.values({ id, name: `access-${id}`, ownerId })
		await db
			.insert(schema.orgSubscriptions)
			.values({ organizationId: id, plan: 'business', billingState: 'active' })
		await db.insert(schema.organizationMemberships).values(
			ownerId === people.owner
				? [
						{ organizationId: id, userId: ownerId, role: 'owner' as const },
						{ organizationId: id, userId: adminId, role: 'admin' as const },
						{
							organizationId: id,
							userId: people.member,
							role: 'member' as const
						},
						{ organizationId: id, userId: formerId, role: 'admin' as const }
					]
				: [{ organizationId: id, userId: ownerId, role: 'owner' as const }]
		)
		await db
			.delete(schema.organizationMemberships)
			.where(eq(schema.organizationMemberships.userId, formerId))
		return id
	}

	/** One of everything, whose folder, file and key `creatorId` made. */
	/** Sent long enough ago to be sent again. */
	const invitation = async (
		organizationId: string,
		invitedBy: string,
		projectId?: string
	) => {
		const { organizationInvitations } = world.schema
		const [{ id }] = await world.db
			.insert(organizationInvitations)
			.values({
				organizationId,
				invitedBy,
				email: `open-${randomUUID()}@access.test`,
				role: projectId ? 'external' : 'member',
				lastSentAt: new Date(Date.now() - 60 * 60 * 1000),
				expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
			})
			.returning({ id: organizationInvitations.id })
		if (projectId) {
			await world.db
				.insert(world.schema.organizationInvitationProjects)
				.values({ invitationId: id, organizationId, projectId })
		}
		return id
	}

	const resources = async (
		ownerId = world.people.owner,
		creatorId: string = strangerId,
		{ published = false, bare = false } = {}
	): Promise<Ids> => {
		const organizationId = await organizationOf(ownerId)
		const project = await world.project(organizationId)
		const scene = await world.scene(project, { published })
		const assetId = scene.files.sceneAssetIds[1]
		await world.db
			.update(world.schema.assets)
			.set({ ownerId: creatorId })
			.where(eq(world.schema.assets.id, assetId))
		await world.db
			.update(world.schema.scenes)
			.set({
				thumbnailUrl: `/api/scenes/${scene.id}/thumbnail/${assetId}`
			})
			.where(eq(world.schema.scenes.id, scene.id))
		const ids = {
			organizationId,
			projectId: project.id,
			folderId: await world.folder(project, creatorId),
			spareFolderId: await world.folder(project, creatorId),
			sceneId: scene.id,
			assetId,
			keyId: await key(organizationId, project.id, creatorId),
			memberId: world.people.member,
			invitationId: await invitation(organizationId, ownerId),
			projectInvitationId: await invitation(organizationId, ownerId, project.id)
		}
		if (bare) {
			await world.db
				.delete(world.schema.projects)
				.where(eq(world.schema.projects.id, project.id))
			// Nothing to cancel at Stripe before it goes.
			await world.db
				.delete(world.schema.orgSubscriptions)
				.where(eq(world.schema.orgSubscriptions.organizationId, organizationId))
		}
		return ids
	}

	const nothing = (): Ids => ({
		organizationId: randomUUID(),
		projectId: randomUUID(),
		folderId: randomUUID(),
		sceneId: randomUUID(),
		assetId: randomUUID(),
		keyId: randomUUID(),
		memberId: randomUUID(),
		invitationId: randomUUID(),
		projectInvitationId: randomUUID(),
		spareFolderId: randomUUID()
	})

	const tables = () =>
		Object.entries(world.schema).flatMap(([name, table]) =>
			is(table, PgTable) ? [{ name, table }] : []
		)

	/** Every row that belongs to these organizations, and every file call. */
	const everything = async (organizationIds: string[]) => {
		const { db, schema } = world
		const ids = async (
			table: PgTable & { id: PgColumn },
			column: PgColumn,
			within: string[]
		) =>
			(
				await db
					.select({ id: table.id })
					.from(table as PgTable)
					.where(inArray(column, within))
			).map(({ id }) => id as string)

		const projectId = await ids(
			schema.projects,
			schema.projects.organizationId,
			organizationIds
		)
		const sceneId = await ids(schema.scenes, schema.scenes.projectId, projectId)
		const scoped: Record<(typeof SCOPES)[number], string[]> = {
			organizationId: organizationIds,
			projectId,
			sceneId,
			sceneSettingsId: await ids(
				schema.sceneSettings,
				schema.sceneSettings.sceneId,
				sceneId
			),
			apiKeyId: await ids(
				schema.apiKeys,
				schema.apiKeys.organizationId,
				organizationIds
			),
			folderId: await ids(schema.folders, schema.folders.projectId, projectId)
		}

		const rows: Record<string, string[]> = {
			organizations: (
				await db
					.select()
					.from(schema.organizations)
					.where(inArray(schema.organizations.id, organizationIds))
			).map((row) => JSON.stringify(row))
		}
		for (const { name, table } of tables()) {
			const columns: Record<string, PgColumn> = getTableColumns(table)
			const scope = SCOPES.find((column) => column in columns)
			if (!scope) continue
			rows[name] = (
				await db
					.select()
					.from(table)
					.where(inArray(columns[scope], scoped[scope]))
			).map((row) =>
				JSON.stringify(row, (_key, value: unknown) =>
					typeof value === 'bigint' ? String(value) : value
				)
			)
		}
		for (const list of Object.values(rows)) list.sort()
		return { rows, files: [...world.storageCalls] }
	}

	const send = async (route: string, call: Call): Promise<Answer> => {
		const [file, handler] = route.split(' ')
		const module = await importRoute(file)
		const url = new URL('http://localhost/access')
		for (const [name, value] of Object.entries(call.search ?? {})) {
			url.searchParams.set(name, value)
		}
		const form = new FormData()
		for (const [name, value] of Object.entries(call.form ?? {})) {
			form.append(name, value)
		}
		const request = new Request(url, {
			method: handler === 'action' ? 'POST' : 'GET',
			headers: { origin: url.origin, cookie: 'sb-local-auth-token=1' },
			...(handler === 'action' && {
				body: call.json ? JSON.stringify(call.json) : form
			})
		})
		return answerOf(async () =>
			module[handler]({
				request,
				params: call.params ?? {},
				context: call.context ?? new RouterContextProvider()
			})
		)
	}

	beforeAll(async () => {
		vi.stubEnv('PROJECT_SHARING_ENABLED', 'true')
		vi.stubEnv(
			'EMBED_TOKEN_ENCRYPTION_KEY',
			Buffer.alloc(32, 7).toString('base64')
		)
		world = await createSaveAccessWorld()
		await world.db.insert(world.schema.users).values(
			[strangerId, formerId, adminId].map((id) => ({
				id,
				name: 'Outside',
				email: `outside-${id}@access.test`
			}))
		)
		await world.db.insert(world.schema.users).values({
			id: invitedId,
			name: 'Invited',
			email: INVITED
		})
		// Loaded here, so no case pays for its route's imports.
		await Promise.all(
			[...new Set(Object.keys(CASES).map((route) => route.split(' ')[0]))].map(
				importRoute
			)
		)
	}, 60_000)

	afterAll(async () => {
		const { db, schema } = world
		await db
			.delete(schema.organizations)
			.where(
				inArray(schema.organizations.ownerId, [strangerId, formerId, adminId])
			)
		await world.dispose()
		await db
			.delete(schema.users)
			.where(
				inArray(schema.users.id, [strangerId, formerId, adminId, invitedId])
			)
	})

	beforeEach(() => {
		denied.is = () => false
		// Where a form answers in general terms, the reason goes to the log.
		vi.spyOn(console, 'error').mockImplementation(() => undefined)
	})

	it('is run for every handler that serves a resource', () => {
		const declared = Object.keys(ROUTE_ACCESS).flatMap((file) =>
			(['loader', 'action'] as const)
				.filter((handler) => isFor(file, handler, 'member'))
				.map((handler) => `${file} ${handler}`)
		)
		expect(Object.keys(CASES).sort()).toEqual(declared.sort())
	})

	it('asks every agent route that names something', () => {
		const declared = Object.keys(ROUTE_ACCESS).flatMap((file) =>
			(['loader', 'action'] as const)
				.filter((handler) => isFor(file, handler, 'agent'))
				.map((handler) => `${file} ${handler}`)
		)
		const asked = V1.map(
			([name, handler]) => `./routes/api/v1/${name}.ts ${handler}`
		)
		expect([...new Set(asked)].sort()).toEqual(
			declared.filter((route) => route.includes('$')).sort()
		)
	})

	it.each(
		Object.keys(ROUTE_ACCESS).flatMap((file) =>
			(['loader', 'action'] as const)
				.filter(
					(handler) =>
						isFor(file, handler, 'signed-in', 'member', 'internal') &&
						!isFor(file, handler, 'public')
				)
				.map((handler) => `${file} ${handler}`)
				.filter((route) => route !== HELD_BY_LAYOUT)
		)
	)(
		'%s answers nobody who is signed out',
		async (route) => {
			const named = await resources()
			const before = await everything([named.organizationId])
			world.signOut()

			const call = CASES[route]?.[0].call(named, named) ?? {
				params: { ...named },
				form: { action: 'get-scene-settings' }
			}
			const { status } = await send(route, call)

			// To the sign-up page, or refused. A form of its own may be read first.
			expect([302, 401, 404, ...(CASES[route] ? [] : [400])]).toContain(status)
			expect(await everything([named.organizationId])).toEqual(before)
		},
		30_000
	)

	it('asks for nothing a handler does not declare', () => {
		for (const [route, cases] of Object.entries(CASES)) {
			const [file, handler] = route.split(' ')
			const operations = audiences(
				file,
				handler as 'loader' | 'action'
			).flatMap((audience) => (audience.who === 'member' ? audience.may : []))
			for (const { name, may } of cases) {
				expect(operations, `${route}: ${name}`).toEqual(
					expect.arrayContaining(may)
				)
			}
		}
	})

	const all = Object.entries(CASES).flatMap(([route, cases]) =>
		cases.map((entry) => ({ route, ...entry }))
	)

	it('compares every table an organization has rows in', () => {
		const left = tables().filter(
			({ name, table }) =>
				name !== 'organizations' &&
				!SCOPES.some((column) => column in getTableColumns(table))
		)
		expect(left.map(({ name }) => name).sort()).toEqual(UNSCOPED)
	})

	/** The ids differ between two answers, and nothing else may. */
	const anonymous = (value: Answer) =>
		JSON.stringify(value).replace(
			/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
			'id'
		)

	it.each(all)(
		'$route: $name',
		async ({
			route,
			may,
			cuts = [],
			call,
			mixes,
			reads,
			shows,
			adds,
			removes,
			published,
			bare,
			notForOwner
		}) => {
			const operations = may.filter((need) => need !== 'membership')
			const own = await resources(strangerId, strangerId, { published })

			/** Sends the case as this person, and says whether anything moved. */
			const ask = async (id: string, named: Ids, mine = own) => {
				world.signInAs(id, 'person')
				const organizations = [named.organizationId, mine.organizationId]
				const before = await everything(organizations)
				const answer = await send(route, call(named, mine))
				const after = await everything(organizations)
				return { id, answer, before, after, named, mine }
			}
			type Asked = Awaited<ReturnType<typeof ask>>

			/** It did what was asked: showed the thing, or wrote what it should. */
			const expectDone = ({
				id,
				answer,
				before,
				after,
				named,
				mine
			}: Asked) => {
				const said = JSON.stringify(answer)
				expect(isRefused(answer), said).toBe(false)
				if (shows) expect(said).toContain(shows)
				if (reads || route.endsWith(' loader')) {
					// An id that was sent may only have been sent back.
					const sent = JSON.stringify(call(named, mine))
					expect(
						answer.body === 'file' ||
							Object.values(named).some(
								(value) => said.includes(value) && !sent.includes(value)
							),
						said
					).toBe(true)
					return
				}
				const was = JSON.stringify(Object.values(before.rows).flat())
				const is = JSON.stringify(Object.values(after.rows).flat())
				// Rows are JSON inside that list, so its quotes are escaped.
				const has = (rows: string, text: string) =>
					rows.includes(JSON.stringify(text).slice(1, -1))
				expect(adds ?? removes, 'says what it changes').toBeDefined()
				if (adds) {
					expect([has(was, adds(named, id)), has(is, adds(named, id))]).toEqual(
						[false, true]
					)
				}
				if (removes) {
					expect([
						has(was, removes(named, id)),
						has(is, removes(named, id))
					]).toEqual([true, false])
				}
			}

			world.signInAs(strangerId, 'person')
			const unknown = await send(route, call(nothing(), own))
			for (const person of mixes ? [strangerId] : [strangerId, formerId]) {
				const { answer, before, after } = await ask(
					person,
					await resources(undefined, person, { published, bare })
				)
				expect(isRefused(answer)).toBe(true)
				expect(anonymous(answer)).toBe(anonymous(unknown))
				expect(after).toEqual(before)
			}
			// Made by somebody else: who creates a folder may do more with it.
			const fresh = () => resources(undefined, undefined, { published, bare })
			const people = {
				member: world.people.member,
				admin: adminId,
				owner: world.people.owner
			}
			const allowed = people[notForOwner ? 'member' : 'owner']

			if (mixes) {
				// Seeing the other's thing does not make it part of the caller's own.
				const seen = await resources(undefined, undefined, { published })
				await world.db.insert(world.schema.organizationMemberships).values({
					organizationId: seen.organizationId,
					userId: strangerId,
					role: 'member'
				})
				const { answer, before, after } = await ask(strangerId, seen)
				expect(isRefused(answer), JSON.stringify(answer)).toBe(true)
				expect(after).toEqual(before)
			}

			/** The case as somebody who may, with everything named theirs. */
			const askAllowed = async () => {
				if (!mixes) return ask(allowed, await fresh())
				const mine = await resources(strangerId, strangerId, { published })
				return ask(strangerId, { ...mine, folderId: mine.spareFolderId }, mine)
			}
			/** Which operations the request needs: these, and no other. */
			const expectNeeds = async () => {
				denied.is = (operation) =>
					![...may, ...cuts].includes(operation as Needs)
				expectDone(await askAllowed())
				for (const operation of operations) {
					denied.is = (asked) => asked === operation
					const { answer, before, after } = await askAllowed()
					expect(isRefused(answer), JSON.stringify([operation, answer])).toBe(
						true
					)
					expect(after).toEqual(before)
				}
			}
			if (mixes) return expectNeeds()

			for (const role of ['member', 'admin', 'owner'] as const) {
				if (role === 'owner' && notForOwner) continue
				const asked = await ask(people[role], await fresh())
				if (
					operations.every((operation) =>
						DASHBOARD_OPERATION_ROLES[operation].includes(role)
					)
				) {
					expectDone(asked)
				} else {
					expect(
						isRefusedByRole(asked.answer),
						JSON.stringify([role, asked.answer])
					).toBe(true)
					expect(asked.after).toEqual(asked.before)
				}
			}

			await expectNeeds()
		},
		60_000
	)

	/** Puts somebody in the organization, on the project or not. */
	const join = async (
		{ organizationId, projectId }: Ids,
		userId: string,
		role: 'member' | 'external',
		{ onProject = false, created = false } = {}
	) => {
		const { db, schema } = world
		await db
			.insert(schema.organizationMemberships)
			.values({ organizationId, userId, role })
		await db
			.update(schema.projects)
			.set({
				// Members open the shared ones anyway; to an external person even
				// those are closed.
				access: role === 'member' ? 'private' : 'organization',
				...(created && { createdBy: userId })
			})
			.where(eq(schema.projects.id, projectId))
		if (onProject) {
			await db
				.insert(schema.projectMembers)
				.values({ organizationId, projectId, userId })
		}
	}

	it.each(
		all.filter(({ route }) => {
			const [file, handler] = route.split(' ')
			return audiences(file, handler as 'loader' | 'action').some(
				(audience) =>
					audience.who === 'member' &&
					['project', 'folder', 'scene'].includes(audience.of)
			)
		})
	)(
		'$route: $name, as somebody in the organization',
		async ({ route, may, call, mixes, published }) => {
			const own = await resources(strangerId, strangerId, { published })
			const ask = async (named: Ids) => {
				world.signInAs(strangerId, 'person')
				const organizations = [named.organizationId, own.organizationId]
				const before = await everything(organizations)
				const answer = await send(route, call(named, own))
				return { answer, before, after: await everything(organizations) }
			}
			const fresh = () =>
				resources(undefined, world.people.owner, { published })

			for (const role of ['member', 'external'] as const) {
				// Not on the project: it does not exist, whoever made it.
				for (const created of [false, true]) {
					const named = await fresh()
					await join(named, strangerId, role, { created })
					const { answer, before, after } = await ask(named)
					expect(isRefused(answer), JSON.stringify([role, answer])).toBe(true)
					expect(anonymous(answer)).toBe(
						anonymous(await send(route, call(nothing(), own)))
					)
					expect(after).toEqual(before)
				}
				if (mixes) continue

				// On it: what the role may, and what the creator may as a member.
				for (const created of [false, true]) {
					const named = await fresh()
					await join(named, strangerId, role, { onProject: true, created })
					const { answer, before, after } = await ask(named)
					const allowed = may.every(
						(need) =>
							need === 'membership' ||
							DASHBOARD_OPERATION_ROLES[need].includes(role) ||
							(created &&
								role === 'member' &&
								PROJECT_CREATOR_OPERATIONS.has(need))
					)
					expect(
						allowed ? isRefused(answer) : isRefusedByRole(answer),
						JSON.stringify([role, { created }, answer])
					).toBe(!allowed)
					if (!allowed) expect(after).toEqual(before)
				}
			}
		},
		60_000
	)

	it('adds somebody at once while invitations are off, as before', async () => {
		const { organizationId } = await resources()
		world.signIn('owner')
		vi.stubEnv('PROJECT_SHARING_ENABLED', '')
		const answer = await send(
			'./routes/dashboard-page/organizations.$organizationId.tsx action',
			organization(organizationId, 'invite-member', {
				email: INVITED,
				role: 'member'
			})
		).finally(() => vi.stubEnv('PROJECT_SHARING_ENABLED', 'true'))

		expect(answer.body).toMatchObject({ success: true })
		const rows = JSON.stringify(await everything([organizationId]))
		expect(rows).toContain(invitedId)
		expect(rows).not.toContain(INVITED)
	})

	it('takes external as a role from nobody, whatever the form says', async () => {
		const route =
			'./routes/dashboard-page/organizations.$organizationId.tsx action'
		const named = await resources()
		const { organizationId } = named
		world.signIn('owner')
		const before = await everything([organizationId])
		const forms: Record<string, string>[] = [
			{ intent: 'invite-member', email: INVITED, role: 'external' },
			{ intent: 'update-role', targetUserId: named.memberId, role: 'external' }
		]
		for (const form of forms) {
			const answer = await send(route, { params: { organizationId }, form })
			expect(answer.status, JSON.stringify(answer)).toBe(400)
			expect(answer.body).toHaveProperty('fieldErrors.role')
		}
		expect(await everything([organizationId])).toEqual(before)
	})

	it('sends a member the plan, and that it has team members', async () => {
		const { organizationId } = await resources()
		world.signIn('member')
		const page = await send(
			'./routes/dashboard-page/organizations.$organizationId.tsx loader',
			{ params: { organizationId } }
		)
		expect(page.body).toMatchObject({
			billing: { plan: 'business', billingState: 'active' },
			entitlements: { orgMultiMember: true, orgRoles: true }
		})
	})

	it('shows an external person their project, and nothing of the rest', async () => {
		const { db, schema } = world
		const marks = { theirs: 'AA-theirs', other: 'AA-other' }
		const named = await resources(undefined, world.people.owner)
		await join(named, strangerId, 'external', { onProject: true })
		const rest = await world.project(named.organizationId)
		for (const [id, name] of [
			[named.projectId, marks.theirs],
			[rest.id, marks.other]
		]) {
			await db
				.update(schema.projects)
				.set({ name })
				.where(eq(schema.projects.id, id))
		}
		await db
			.update(schema.orgSubscriptions)
			.set({
				plan: 'enterprise',
				billingState: 'unpaid',
				stripeSubscriptionId: `sub_${named.organizationId}`
			})
			.where(eq(schema.orgSubscriptions.organizationId, named.organizationId))
		const colleagues = await db
			.select({ email: schema.users.email })
			.from(schema.users)
			.where(
				inArray(schema.users.id, [
					world.people.owner,
					world.people.member,
					adminId
				])
			)
		expect(colleagues).toHaveLength(3)

		world.signInAs(strangerId, 'person')
		const page = await send(
			'./routes/dashboard-page/organizations.$organizationId.tsx loader',
			{ params: { organizationId: named.organizationId } }
		)
		expect(page.body).toMatchObject({
			members: [{ user: { email: null } }, { user: { id: strangerId } }],
			projectsTotal: 1,
			billing: null,
			hasPaidSubscription: false,
			entitlements: { orgMultiMember: false, orgRoles: false },
			seatNotice: null,
			isReadOnlyBillingState: false
		})

		const { memberId: _memberId, ...params } = named
		const seen: string[] = []
		for (const file of Object.keys(ROUTE_ACCESS)) {
			if (!isFor(file, 'loader', 'signed-in', 'member')) continue
			const route = `${file} loader`
			const ask = async (person: string) => {
				world.signInAs(person, 'person')
				const call = CASES[route]?.[0].call(named, named) ?? {
					params: { ...params }
				}
				return JSON.stringify(await settled(await send(route, call)))
			}
			const said = await ask(strangerId)
			if (said.includes(marks.theirs)) seen.push(file)
			for (const word of [
				marks.other,
				rest.id,
				'"unpaid"',
				'"plan":"enterprise"',
				...colleagues.map(({ email }) => email)
			]) {
				expect(said, route).not.toContain(word)
			}
		}
		expect(seen).toContain('./routes/dashboard-page/projects/projects.tsx')
		expect(seen).toContain('./routes/dashboard-page/projects/project.tsx')
	}, 60_000)

	it.each([
		[
			'./routes/layouts/publisher-layout.tsx loader',
			({ projectId, folderId }: Ids) => ({ projectId, folderId })
		],
		[
			'./routes/api/scene-location-options.ts loader',
			({ projectId }: Ids) => ({ projectId })
		]
	])('%s shows a place only to its members', async (route, search) => {
		const named = await resources()
		const ask = (person: string, ids: Ids) => {
			world.signInAs(person, 'person')
			return send(route, { search: search(ids) })
		}

		for (const person of [strangerId, formerId]) {
			expect(anonymous(await ask(person, named))).toBe(
				anonymous(await ask(person, nothing()))
			)
		}
		expect(JSON.stringify(await ask(world.people.member, named))).toContain(
			named.folderId
		)
	})

	it('shows a signed-in person nothing of somebody else', async () => {
		// Sorts first, where a page lists only a few.
		const mark = `AA-${randomUUID().slice(0, 8)}`
		const { db, schema } = world
		const { memberId: _memberId, ...theirs } = await resources()
		const renamed = [
			[schema.organizations, theirs.organizationId],
			[schema.projects, theirs.projectId],
			[schema.sceneFolders, theirs.folderId],
			[schema.scenes, theirs.sceneId],
			[schema.apiKeys, theirs.keyId]
		] as const
		for (const [table, id] of renamed) {
			await db.update(table).set({ name: mark }).where(eq(table.id, id))
		}
		await db
			.update(schema.users)
			.set({ defaultOrganizationId: theirs.organizationId })
			.where(eq(schema.users.id, world.people.owner))
		await resources(strangerId, strangerId)

		const seenByOwner: string[] = []
		for (const file of Object.keys(ROUTE_ACCESS)) {
			if (!isFor(file, 'loader', 'signed-in')) continue
			const route = `${file} loader`
			const ask = async (person: string) => {
				world.signInAs(person, 'person')
				return JSON.stringify(await settled(await send(route, {})))
			}
			if ((await ask(world.people.owner)).includes(mark)) seenByOwner.push(file)
			for (const person of [strangerId, formerId]) {
				const said = await ask(person)
				for (const word of [mark, ...Object.values(theirs)]) {
					expect(said, `${route} as ${person}`).not.toContain(word)
				}
			}
		}
		// The pages that list things do show them to whoever has them.
		expect(seenByOwner).toEqual(LISTS)
	}, 60_000)

	it('asks the role table wherever a signed-in handler declares it', async () => {
		await resources(strangerId, strangerId)
		world.signInAs(strangerId, 'outside')
		const declared = Object.keys(ROUTE_ACCESS).flatMap((file) =>
			(['loader', 'action'] as const).flatMap((handler) =>
				audiences(file, handler).flatMap((audience) =>
					audience.who === 'signed-in' && audience.may
						? [{ route: `${file} ${handler}`, may: audience.may }]
						: []
				)
			)
		)
		expect(declared.length).toBeGreaterThan(0)

		for (const { route, may } of declared) {
			const ask = async (...refused: string[]) => {
				denied.is = (operation) => refused.includes(operation)
				const answer = await send(route, {
					json: { planId: 'business', billingPeriod: 'monthly' },
					context: { posthog: { isFeatureEnabled: async () => true } }
				})
				return { ...answer, body: JSON.stringify(answer.body) }
			}
			const allowed = await ask()
			expect(await ask(), route).toEqual(allowed)
			expect(await ask(may), route).not.toEqual(allowed)
		}
	})

	it('shows a folder or a scene only under its own project', async () => {
		const page = (name: string) =>
			`./routes/dashboard-page/projects/${name}.tsx loader`
		const [one, other] = [await resources(), await resources()]
		world.signIn('owner')

		for (const { route, of } of [
			{ route: page('folder'), of: ({ folderId }: Ids) => ({ folderId }) },
			{ route: page('scene'), of: ({ sceneId }: Ids) => ({ sceneId }) }
		]) {
			const open = (named: Ids) =>
				send(route, { params: { projectId: one.projectId, ...of(named) } })
			expect((await open(one)).status, route).toBe(200)
			expect((await open(other)).status, route).toBe(404)
		}
	})

	it('shows a visitor what is published, and no draft', async () => {
		const scenes = './routes/api/scenes.$sceneId.ts loader'
		const assets = './routes/api/scenes.$sceneId.assets.$assetId.ts loader'
		const { home } = world
		const draft = await world.scene(home)
		const live = await world.scene(home, { published: true })
		const search = { preview: '1', projectId: home.id }
		world.signOut()

		const read = async (sceneId: string, assetId?: string | null) =>
			(
				await send(assetId ? assets : scenes, {
					params: { sceneId, ...(assetId && { assetId }) },
					search
				})
			).status

		expect(await read(live.id)).toBe(200)
		expect(await read(live.id, live.publishedAssetId)).toBe(200)
		expect(await read(draft.id)).toBeGreaterThanOrEqual(400)
		expect(await read(draft.id, draft.files.sceneAssetIds[0])).toBe(404)

		// The publisher opens for everybody, with nothing of the scene in it.
		const publisher = './routes/layouts/publisher-layout.tsx loader'
		for (const sceneId of [live.id, draft.id]) {
			expect(await send(publisher, { params: { sceneId } })).toMatchObject({
				status: 200,
				body: {
					projectId: null,
					sceneManifest: null,
					publishedMeta: null,
					recentScenes: []
				}
			})
		}
	})

	it.each(V1)('/api/v1 %s %s %s', async (name, handler, method) => {
		const { agentActorContext } =
			await import('../../app/lib/domain/agent/agent-actor-context')
		const module = await importRoute(`./routes/api/v1/${name}.ts`)
		// One person owns both, and the agent was approved for `own` alone.
		const named = await resources()
		const own = await resources()
		const organizations = [named.organizationId, own.organizationId]
		const [{ grantId }] = await world.db
			.insert(world.schema.agentGrants)
			.values({
				userId: world.people.owner,
				organizationId: own.organizationId,
				oauthClientId: randomUUID(),
				scopes: []
			})
			.returning({ grantId: world.schema.agentGrants.id })
		const before = await everything(organizations)

		const ask = ({ projectId, sceneId }: Ids) =>
			answerOf(async () =>
				module[handler]({
					request: new Request('http://localhost/api/v1/access', {
						method,
						headers: { 'Idempotency-Key': randomUUID() }
					}),
					params: { projectId, sceneId },
					context: new RouterContextProvider(
						new Map([
							[
								agentActorContext,
								{
									userId: world.people.owner,
									email: null,
									clientId: 'client',
									grantId,
									organizationId: own.organizationId,
									organizationName: 'Own',
									role: 'owner',
									scopes: []
								} satisfies AgentActor
							]
						])
					)
				})
			)

		const answer = await ask(named)
		expect(answer).toMatchObject({ status: 404, body: { code: 'not_found' } })
		expect(answer).toEqual(await ask(nothing()))
		expect(await everything(organizations)).toEqual(before)

		// The same request about what it was approved for gets further.
		expect(await ask(own)).not.toEqual(answer)
	})
})
