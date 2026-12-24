import { cliClientSchema, type CliClient } from './cli-client'
import {
	allowedDomainsSchema,
	createdEmbedKeySchema,
	embedKeyListSchema,
	sceneEmbedSchema,
	type AllowedDomains,
	type CreatedEmbedKey,
	type CreateEmbedKeyInput,
	type EmbedKeyList,
	type SceneEmbed,
	type SetAllowedDomainsInput
} from './embed'
import { apiFailureSchema, apiSuccessSchema, type ApiFailure } from './envelope'
import { meSchema, type Me } from './me'
import {
	createdProjectSchema,
	projectListSchema,
	type CreatedProject,
	type CreateProjectInput,
	type ProjectList
} from './projects'
import {
	sceneSettingsSchema,
	type SceneSettingsDocument,
	type UpdateSceneSettingsInput
} from './scene-settings'
import {
	createdSceneSchema,
	sceneListSchema,
	scenePublicationSchema,
	type CreatedScene,
	type CreateSceneInput,
	type PublishSceneInput,
	type SceneList,
	type ScenePublication
} from './scenes'
import { endedSessionSchema, type EndedSession } from './session'

import type { z } from 'zod'

/**
 * The server refused, or failed: its status and its message. `body` is the
 * whole failure envelope when there was one, so fields the server adds, such
 * as `quota` on a plan limit, reach the caller.
 */
export class VectrealApiError extends Error {
	override readonly name = 'VectrealApiError'

	constructor(
		readonly status: number,
		message: string,
		readonly body?: ApiFailure
	) {
		super(message)
	}

	/** What to branch on: one of `API_ERROR_CODES`, or a newer one. */
	get code(): string | undefined {
		return this.body?.code
	}
}

/**
 * The server answered with a body this client cannot read: a server newer or
 * older than the client, or an origin that is not a Vectreal server. Kept
 * apart from `VectrealApiError` so a version skew is never reported as a
 * refusal, and a server failure never as a version skew.
 */
export class VectrealContractError extends Error {
	override readonly name = 'VectrealContractError'

	constructor(
		readonly status: number,
		message: string,
		readonly issues: readonly z.core.$ZodIssue[] = []
	) {
		super(message)
	}
}

export interface VectrealClientOptions {
	/** Where Vectreal is served, for example `https://vectreal.com`. */
	baseUrl: string
	/** The agent's OAuth access token. Not needed for public calls. */
	getAccessToken?: () => string | Promise<string>
	fetch?: typeof globalThis.fetch
}

export function createVectrealClient({
	baseUrl,
	getAccessToken,
	fetch = globalThis.fetch
}: VectrealClientOptions) {
	// Relative paths against a base ending in `/`, so a base with a path keeps it.
	const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`

	async function send<Data extends z.ZodType>(
		method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
		path: string,
		data: Data,
		{
			auth,
			body: payload,
			headers: extraHeaders
		}: {
			auth: 'bearer' | 'public'
			body?: unknown
			headers?: Record<string, string>
		}
	): Promise<z.infer<Data>> {
		const headers = new Headers({ Accept: 'application/json', ...extraHeaders })
		// A FormData body leaves Content-Type to fetch, which adds the boundary.
		const isForm = payload instanceof FormData
		if (payload !== undefined && !isForm) {
			headers.set('Content-Type', 'application/json')
		}
		if (auth === 'bearer') {
			if (!getAccessToken) {
				throw new Error(`${path} needs an access token: pass getAccessToken`)
			}
			headers.set('Authorization', `Bearer ${await getAccessToken()}`)
		}

		const response = await fetch(new URL(path, base), {
			method,
			headers,
			body: payload === undefined || isForm ? payload : JSON.stringify(payload)
		})

		const body: unknown = await response.json().catch(() => undefined)

		const failure = apiFailureSchema.safeParse(body)
		if (failure.success) {
			throw new VectrealApiError(
				response.status,
				failure.data.error,
				failure.data
			)
		}

		// A failure outside the envelope: an error thrown past a route, a rate
		// limiter, a proxy's error page. Only a 404 without one says the route
		// does not exist, which is a server older than this client.
		if (!response.ok) {
			const message = `${path} answered ${response.status}`
			throw response.status === 404
				? new VectrealContractError(response.status, message)
				: new VectrealApiError(response.status, message)
		}

		const success = apiSuccessSchema(data).safeParse(body)
		if (!success.success) {
			throw new VectrealContractError(
				response.status,
				`${path} answered with a body this client does not understand`,
				success.error.issues
			)
		}

		// zod cannot resolve a property of an object built from a generic schema.
		return (success.data as { data: z.infer<Data> }).data
	}

	return {
		/** Who the access token acts as. */
		me: (): Promise<Me> =>
			send('GET', 'api/v1/me', meSchema, { auth: 'bearer' }),
		/** The projects in the organization the token's grant names. */
		projects: (): Promise<ProjectList> =>
			send('GET', 'api/v1/projects', projectListSchema, { auth: 'bearer' }),
		/**
		 * Creates a project in the grant's organization.
		 *
		 * To retry safely after a timeout, pass your own `idempotencyKey` and
		 * send it again unchanged: the server answers with the first outcome for
		 * a day instead of creating a second project. Without one, each call
		 * gets a fresh key and is a new operation.
		 */
		createProject: (
			input: CreateProjectInput,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<CreatedProject> =>
			send('POST', 'api/v1/projects', createdProjectSchema, {
				auth: 'bearer',
				body: input,
				headers: { 'Idempotency-Key': sfString(idempotencyKey) }
			}),
		/**
		 * Creates a scene in a project from one GLB, stored as it is: nothing is
		 * re-encoded, so compress it before sending if it should be smaller.
		 *
		 * Retrying works as for `createProject`: pass your own `idempotencyKey`
		 * and send the same name and file again.
		 */
		createScene: (
			projectId: string,
			{ file, name }: CreateSceneInput,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<CreatedScene> => {
			const form = new FormData()
			form.set('name', name)
			form.set('file', file)
			return send(
				'POST',
				`api/v1/projects/${encodeURIComponent(projectId)}/scenes`,
				createdSceneSchema,
				{
					auth: 'bearer',
					body: form,
					headers: { 'Idempotency-Key': sfString(idempotencyKey) }
				}
			)
		},
		/** A project's scenes, the most recently edited first. */
		listScenes: (projectId: string): Promise<SceneList> =>
			send(
				'GET',
				`api/v1/projects/${encodeURIComponent(projectId)}/scenes`,
				sceneListSchema,
				{ auth: 'bearer' }
			),
		/** How a scene looks and behaves: every settings section, defaults filled in. */
		getSceneSettings: (sceneId: string): Promise<SceneSettingsDocument> =>
			send(
				'GET',
				`api/v1/scenes/${encodeURIComponent(sceneId)}/settings`,
				sceneSettingsSchema,
				{ auth: 'bearer' }
			),
		/**
		 * Changes a scene's settings and answers with them as stored. Each
		 * section sent replaces that section whole, so read it first and send it
		 * back changed; sections left out stay as they are. The model and its
		 * files are untouched, and so is the stored shadow bake.
		 *
		 * `publication.unpublishedChanges` in the answer names what visitors of a
		 * live scene do not see yet; `publishScene` makes it live. A save running at the same moment answers 409
		 * `scene_busy`: retry with the same `idempotencyKey`.
		 */
		updateSceneSettings: (
			sceneId: string,
			input: UpdateSceneSettingsInput,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<SceneSettingsDocument> =>
			send(
				'PATCH',
				`api/v1/scenes/${encodeURIComponent(sceneId)}/settings`,
				sceneSettingsSchema,
				{
					auth: 'bearer',
					body: input,
					headers: { 'Idempotency-Key': sfString(idempotencyKey) }
				}
			),
		/**
		 * Publishes a scene with the GLB visitors will load. Nothing is
		 * re-encoded on the server, so send the compressed export (Draco, KTX2),
		 * as the publisher does. Publishing again replaces the GLB.
		 *
		 * The saved settings go live with it. When only they changed, send
		 * `{ model: 'live' }` and the GLB visitors load now stays. When the
		 * settings answered `publication.modelFileRequired`, that is refused with
		 * 409 `model_file_required`: send the GLB, with a new `idempotencyKey`,
		 * but not over a model that was changed in the Publisher. Your file
		 * would undo that, so publish from there.
		 */
		publishScene: (
			sceneId: string,
			input: PublishSceneInput,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<ScenePublication> => {
			let body: FormData | typeof input = input
			if ('file' in input) {
				body = new FormData()
				body.set('file', input.file)
			}
			return send(
				'POST',
				`api/v1/scenes/${encodeURIComponent(sceneId)}/publication`,
				scenePublicationSchema,
				{
					auth: 'bearer',
					body,
					headers: { 'Idempotency-Key': sfString(idempotencyKey) }
				}
			)
		},
		/** Takes a scene offline. A scene that was not published stays a draft. */
		unpublishScene: (
			sceneId: string,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<ScenePublication> =>
			send(
				'DELETE',
				`api/v1/scenes/${encodeURIComponent(sceneId)}/publication`,
				scenePublicationSchema,
				{
					auth: 'bearer',
					headers: { 'Idempotency-Key': sfString(idempotencyKey) }
				}
			),
		/** A project's embed keys, usable first. Tokens are not included. */
		listEmbedKeys: (projectId: string): Promise<EmbedKeyList> =>
			send(
				'GET',
				`api/v1/projects/${encodeURIComponent(projectId)}/embed-keys`,
				embedKeyListSchema,
				{ auth: 'bearer' }
			),
		/**
		 * Creates an embed key for one project; it expires after 90 days. The
		 * answer names the key but carries no token: `getSceneEmbed` puts it in
		 * the snippet.
		 */
		createEmbedKey: (
			projectId: string,
			input: CreateEmbedKeyInput,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<CreatedEmbedKey> =>
			send(
				'POST',
				`api/v1/projects/${encodeURIComponent(projectId)}/embed-keys`,
				createdEmbedKeySchema,
				{
					auth: 'bearer',
					body: input,
					headers: { 'Idempotency-Key': sfString(idempotencyKey) }
				}
			),
		/** The sites that may show a project's embeds. */
		getAllowedDomains: (projectId: string): Promise<AllowedDomains> =>
			send(
				'GET',
				`api/v1/projects/${encodeURIComponent(projectId)}/allowed-domains`,
				allowedDomainsSchema,
				{ auth: 'bearer' }
			),
		/**
		 * Replaces the sites that may show a project's embeds, and answers with
		 * the list as stored. Send the whole list: one left out stops working.
		 */
		setAllowedDomains: (
			projectId: string,
			input: SetAllowedDomainsInput,
			{ idempotencyKey = crypto.randomUUID() }: { idempotencyKey?: string } = {}
		): Promise<AllowedDomains> =>
			send(
				'PUT',
				`api/v1/projects/${encodeURIComponent(projectId)}/allowed-domains`,
				allowedDomainsSchema,
				{
					auth: 'bearer',
					body: input,
					headers: { 'Idempotency-Key': sfString(idempotencyKey) }
				}
			),
		/**
		 * The embed for a published scene: the iframe URL and two snippets to
		 * paste. With `keyless: true` they carry no token and show on any site
		 * unless the project only shows on its listed ones (`restricted`).
		 * Otherwise they carry a key's token: `keyId`'s, else the project's best
		 * usable key.
		 */
		getSceneEmbed: (
			sceneId: string,
			options:
				| { keyId?: string; keyless?: never }
				| { keyless: true; keyId?: never } = {}
		): Promise<SceneEmbed> => {
			const params: Record<string, string> | undefined = options.keyless
				? { keyless: '1' }
				: options.keyId
					? { keyId: options.keyId }
					: undefined
			const query = params ? `?${new URLSearchParams(params)}` : ''
			return send(
				'GET',
				`api/v1/scenes/${encodeURIComponent(sceneId)}/embed${query}`,
				sceneEmbedSchema,
				{ auth: 'bearer' }
			)
		},
		/**
		 * Ends the session the token belongs to: it and its refresh token stop
		 * working. The agent's grant stays; revoking it is the dashboard's job.
		 */
		endSession: (): Promise<EndedSession> =>
			send('DELETE', 'api/v1/session', endedSessionSchema, { auth: 'bearer' }),
		/** How the CLI signs in against this origin. */
		cliClient: (): Promise<CliClient> =>
			send('GET', 'api/v1/cli/client', cliClientSchema, { auth: 'public' })
	}
}

export type VectrealClient = ReturnType<typeof createVectrealClient>

/** An RFC 8941 String, which is what `Idempotency-Key` carries. */
function sfString(value: string): string {
	return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}
