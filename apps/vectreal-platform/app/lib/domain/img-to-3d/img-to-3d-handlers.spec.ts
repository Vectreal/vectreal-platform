import { format } from 'node:util'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	IMG_TO_3D_DAILY_JOB_LIMIT,
	IMG_TO_3D_FIELDS,
	IMG_TO_3D_LIST_BATCH_LIMIT,
	IMG_TO_3D_MAX_IMAGE_BYTES,
	type ImgTo3dJobState
} from './img-to-3d-contract'
import {
	handleImgTo3dGenerationArtifact,
	handleImgTo3dGenerationStatus,
	handleSubmitImgTo3dGeneration,
	ImgTo3dRuntimeError,
	listImgTo3dGenerations,
	type ImgTo3dHandlerDeps,
	type ImgTo3dJobListing,
	type ImgTo3dJobRecord,
	type ImgTo3dRuntime
} from './img-to-3d-handlers'

import type { User } from '@supabase/supabase-js'
import type { MockInstance } from 'vitest'

const ENDPOINT = 'https://vectreal.test/api/img-to-3d/generations'
const OTHER_ORG_JOB = '99999999-9999-4999-8999-999999999999'

function uuid(n: number): string {
	return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
}

function harness(overrides: Partial<ImgTo3dHandlerDeps> = {}) {
	const rows = new Map<string, ImgTo3dJobRecord>([
		[
			OTHER_ORG_JOB,
			{
				id: OTHER_ORG_JOB,
				organizationId: 'org-2',
				createdBy: 'user-2',
				batchId: uuid(900),
				seed: 1,
				params: { resolution: 1024, textureSize: 2048, decimationTarget: 1e5 },
				sourceName: 'lamp'
			}
		]
	])
	const runtime = {
		submit: vi.fn<ImgTo3dRuntime['submit']>(async () => undefined),
		status: vi.fn<ImgTo3dRuntime['status']>(
			async (jobId): Promise<ImgTo3dJobState> => ({
				jobId,
				status: 'processing',
				progress: 40,
				message: 'Baking PBR textures',
				artifactReady: false,
				pollAfterMs: 1_000
			})
		),
		artifact: vi.fn<ImgTo3dRuntime['artifact']>(
			async () => new Response('glb-bytes')
		)
	}
	const jobs = {
		// Every fake row counts as recent; the 24-hour window and the lock are
		// the query's, held by tests/integration/img-to-3d-jobs.
		insertWithinDailyLimit: vi.fn(
			async (
				records: readonly ImgTo3dJobRecord[],
				userId: string,
				limit: number
			) => {
				const started = [...rows.values()].filter(
					(row) => row.createdBy === userId
				).length
				if (started + records.length > limit) return false
				for (const record of records) rows.set(record.id, record)
				return true
			}
		),
		findForOrganization: vi.fn(
			async (jobId: string, organizationId: string) => {
				const row = rows.get(jobId)
				return row?.organizationId === organizationId
					? { id: jobId, seed: row.seed, sourceName: row.sourceName }
					: null
			}
		),
		// Listing has its own describe block, which supplies the rows.
		listForOrganization: vi.fn(
			async (): Promise<readonly ImgTo3dJobListing[]> => []
		),
		remove: vi.fn(async (jobId: string) => {
			rows.delete(jobId)
		})
	}
	let ids = 0
	let seeds = 100
	const deps: ImgTo3dHandlerDeps = {
		authenticate: async () => ({
			user: { id: 'user-1', email: 'me@vectreal.com' } as User,
			headers: [
				['Set-Cookie', 'sb-access=rotated'],
				['Set-Cookie', 'sb-refresh=rotated']
			]
		}),
		resolveAccess: vi.fn(async () => ({ organizationId: 'org-1' })),
		validateCsrf: async () => null,
		jobs,
		runtime: () => runtime,
		newId: () => uuid(++ids),
		newSeed: () => ++seeds,
		...overrides
	}
	return { deps, rows, runtime, jobs }
}

function submission(seedCount = '3', fileName = 'chair.png'): Request {
	const body = new FormData()
	body.set(
		IMG_TO_3D_FIELDS.image,
		new File([new Uint8Array(16)], fileName, { type: 'image/png' })
	)
	body.set(IMG_TO_3D_FIELDS.resolution, '1024')
	body.set(IMG_TO_3D_FIELDS.textureSize, '2048')
	body.set(IMG_TO_3D_FIELDS.decimationTarget, '200000')
	body.set(IMG_TO_3D_FIELDS.seedCount, seedCount)
	// Undici does not derive a length for a form body; a browser always sends one.
	return new Request(ENDPOINT, {
		method: 'POST',
		body,
		headers: { 'Content-Length': '1024' }
	})
}

async function readBody(response: Response) {
	return (await response.json()) as {
		success: boolean
		data?: unknown
		error?: unknown
	}
}

let consoleError: MockInstance<typeof console.error>
beforeEach(() => {
	// The handlers log every runtime failure with its detail; that is asserted
	// where it matters and silenced everywhere else.
	consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
	/* The handlers log every runtime failure under their own prefix. That, and nothing else. */
	for (const args of consoleError.mock.calls) {
		expect(format(...args)).toMatch(/^\[img-to-3d\] /)
	}
})

describe('a caller the gate refuses', () => {
	const routes = [
		[
			'submit',
			(deps: ImgTo3dHandlerDeps) =>
				handleSubmitImgTo3dGeneration(submission(), deps)
		],
		[
			'status',
			(deps: ImgTo3dHandlerDeps) =>
				handleImgTo3dGenerationStatus(new Request(ENDPOINT), uuid(1), deps)
		],
		[
			'artifact',
			(deps: ImgTo3dHandlerDeps) =>
				handleImgTo3dGenerationArtifact(new Request(ENDPOINT), uuid(1), deps)
		]
	] as const

	it.each(routes)(
		'gets a 404 from %s, and nothing reaches the jobs or the runtime',
		async (_, call) => {
			const { deps, runtime, jobs } = harness({
				resolveAccess: async () => null
			})

			const response = await call(deps)

			expect(response.status).toBe(404)
			expect(jobs.insertWithinDailyLimit).not.toHaveBeenCalled()
			expect(jobs.findForOrganization).not.toHaveBeenCalled()
			expect(runtime.submit).not.toHaveBeenCalled()
			expect(runtime.status).not.toHaveBeenCalled()
			expect(runtime.artifact).not.toHaveBeenCalled()
		}
	)

	it.each(routes)(
		'keeps every rotated auth cookie on the %s 404',
		async (_, call) => {
			const { deps } = harness({ resolveAccess: async () => null })

			const response = await call(deps)

			expect(response.headers.getSetCookie()).toEqual([
				'sb-access=rotated',
				'sb-refresh=rotated'
			])
		}
	)

	it.each(routes)(
		'answers a signed-out %s with 404, not the 401 that would confirm it',
		async (_, call) => {
			const { deps, jobs, runtime } = harness({
				authenticate: async () => new Response(null, { status: 401 })
			})

			expect((await call(deps)).status).toBe(404)
			expect(jobs.insertWithinDailyLimit).not.toHaveBeenCalled()
			expect(runtime.submit).not.toHaveBeenCalled()
		}
	)

	it.each([
		['submit', 'PUT', handleSubmitImgTo3dGeneration],
		[
			'status',
			'DELETE',
			(request: Request, deps: ImgTo3dHandlerDeps) =>
				handleImgTo3dGenerationStatus(request, uuid(1), deps)
		],
		[
			'artifact',
			'POST',
			(request: Request, deps: ImgTo3dHandlerDeps) =>
				handleImgTo3dGenerationArtifact(request, uuid(1), deps)
		]
	] as const)(
		'answers a %s %s with 404 before looking at the method',
		async (_, method, call) => {
			const { deps } = harness({ resolveAccess: async () => null })

			const response = await call(new Request(ENDPOINT, { method }), deps)

			expect(response.status).toBe(404)
		}
	)
})

describe('handleSubmitImgTo3dGeneration', () => {
	it('answers anything but POST with 405 once admitted', async () => {
		const { deps } = harness()
		const response = await handleSubmitImgTo3dGeneration(
			new Request(ENDPOINT),
			deps
		)
		expect(response.status).toBe(405)
	})

	it.each([
		['too long', String(IMG_TO_3D_MAX_IMAGE_BYTES + 64_000 + 1)],
		['missing', null]
	])(
		'refuses a body whose length is %s before reading it',
		async (_, length) => {
			const { deps, jobs } = harness()
			const request = new Request(ENDPOINT, {
				method: 'POST',
				body: 'x',
				headers: length ? { 'Content-Length': length } : {}
			})
			const formData = vi.spyOn(request, 'formData')

			const response = await handleSubmitImgTo3dGeneration(request, deps)

			expect(response.status).toBe(413)
			expect(await readBody(response)).toMatchObject({
				error: 'image_too_large'
			})
			expect(formData).not.toHaveBeenCalled()
			expect(jobs.insertWithinDailyLimit).not.toHaveBeenCalled()
		}
	)

	it('records nothing when the CSRF check fails', async () => {
		const refusal = new Response(null, { status: 403 })
		const { deps, jobs, runtime } = harness({
			validateCsrf: async () => refusal
		})

		const response = await handleSubmitImgTo3dGeneration(submission(), deps)

		expect(response.status).toBe(403)
		expect(jobs.insertWithinDailyLimit).not.toHaveBeenCalled()
		expect(runtime.submit).not.toHaveBeenCalled()
	})

	it('answers invalid settings with their kind', async () => {
		const { deps, jobs } = harness()

		const response = await handleSubmitImgTo3dGeneration(submission('4'), deps)

		expect(response.status).toBe(400)
		expect(await readBody(response)).toMatchObject({
			error: 'invalid_settings'
		})
		expect(jobs.insertWithinDailyLimit).not.toHaveBeenCalled()
	})

	it('records one job per seed for the payer, then starts each', async () => {
		const { deps, rows, runtime } = harness()

		const response = await handleSubmitImgTo3dGeneration(submission(), deps)

		expect(response.status).toBe(202)
		expect(response.headers.getSetCookie()).toHaveLength(2)
		const { data } = await readBody(response)
		expect(data).toEqual({
			batchId: uuid(1),
			jobs: [
				{ jobId: uuid(2), seed: 101, status: 'queued', error: null },
				{ jobId: uuid(3), seed: 102, status: 'queued', error: null },
				{ jobId: uuid(4), seed: 103, status: 'queued', error: null }
			]
		})
		expect(rows.get(uuid(2))).toEqual({
			id: uuid(2),
			organizationId: 'org-1',
			createdBy: 'user-1',
			batchId: uuid(1),
			seed: 101,
			params: {
				resolution: 1024,
				textureSize: 2048,
				decimationTarget: 200_000
			},
			sourceName: 'chair'
		})
		expect(runtime.submit).toHaveBeenCalledTimes(3)
		expect(runtime.submit).toHaveBeenCalledWith(
			expect.objectContaining({
				jobId: uuid(3),
				seed: 102,
				resolution: 1024,
				textureSize: 2048,
				decimationTarget: 200_000
			})
		)
	})

	it('reserves the batch against the caller’s own daily limit', async () => {
		const { deps, jobs } = harness()

		const response = await handleSubmitImgTo3dGeneration(submission('3'), deps)

		expect(response.status).toBe(202)
		expect(jobs.insertWithinDailyLimit).toHaveBeenCalledWith(
			expect.any(Array),
			'user-1',
			IMG_TO_3D_DAILY_JOB_LIMIT
		)
	})

	it('starts nothing when the limit refuses the batch', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.insertWithinDailyLimit.mockResolvedValue(false)

		const response = await handleSubmitImgTo3dGeneration(submission('3'), deps)

		expect(response.status).toBe(429)
		expect(response.headers.getSetCookie()).toHaveLength(2)
		expect(await readBody(response)).toMatchObject({ error: 'daily_limit' })
		expect(runtime.submit).not.toHaveBeenCalled()
	})

	it('never runs the same seed twice in one batch', async () => {
		const repeated = [7, 7, 7, 8, 7, 9]
		const { deps, runtime } = harness({ newSeed: () => repeated.shift()! })

		await handleSubmitImgTo3dGeneration(submission(), deps)

		expect(runtime.submit.mock.calls.map(([job]) => job.seed)).toEqual([
			7, 8, 9
		])
	})

	it('removes a job the runtime refused and reports it by kind, not detail', async () => {
		const { deps, rows, runtime } = harness()
		runtime.submit.mockImplementation(async ({ jobId }) => {
			if (jobId === uuid(3)) {
				throw new ImgTo3dRuntimeError(
					'runtime_rejected',
					422,
					'pydantic: image unreadable'
				)
			}
		})

		const response = await handleSubmitImgTo3dGeneration(submission(), deps)

		expect(response.status).toBe(202)
		const { data } = (await readBody(response)) as {
			data: { jobs: { jobId: string; status: string; error: unknown }[] }
		}
		expect(data.jobs[1]).toEqual({
			jobId: uuid(3),
			seed: 102,
			status: 'failed',
			error: 'runtime_rejected'
		})
		expect(JSON.stringify(data)).not.toContain('pydantic')
		expect(rows.has(uuid(3))).toBe(false)
		expect(rows.has(uuid(2))).toBe(true)
	})

	it('keeps a job whose submit timed out, since the runtime may be running it', async () => {
		const { deps, rows, runtime, jobs } = harness()
		runtime.submit.mockRejectedValue(
			new ImgTo3dRuntimeError(
				'runtime_unavailable',
				503,
				'/generations did not answer',
				true
			)
		)

		const response = await handleSubmitImgTo3dGeneration(submission('1'), deps)

		expect(response.status).toBe(202)
		const { data } = (await readBody(response)) as {
			data: { jobs: { status: string; error: unknown }[] }
		}
		expect(data.jobs).toEqual([
			{ jobId: uuid(2), seed: 101, status: 'queued', error: null }
		])
		expect(rows.has(uuid(2))).toBe(true)
		expect(jobs.remove).not.toHaveBeenCalled()
	})

	it('still reports the variants that started when removing a refused one fails', async () => {
		const { deps, runtime, jobs } = harness()
		runtime.submit.mockImplementation(async ({ jobId }) => {
			if (jobId === uuid(2)) {
				throw new ImgTo3dRuntimeError('runtime_rejected', 422)
			}
		})
		jobs.remove.mockRejectedValue(new Error('connection terminated'))

		const response = await handleSubmitImgTo3dGeneration(submission(), deps)

		expect(response.status).toBe(202)
		const { data } = (await readBody(response)) as {
			data: { jobs: { status: string }[] }
		}
		expect(data.jobs.map((job) => job.status)).toEqual([
			'failed',
			'queued',
			'queued'
		])
	})

	it('fails the request only when every job was refused', async () => {
		const { deps, rows, runtime } = harness()
		runtime.submit.mockRejectedValue(new Error('socket hang up'))

		const response = await handleSubmitImgTo3dGeneration(submission(), deps)

		expect(response.status).toBe(502)
		expect(await readBody(response)).toMatchObject({ error: 'unexpected' })
		expect([...rows.keys()]).toEqual([OTHER_ORG_JOB])
	})
})

describe('handleImgTo3dGenerationStatus', () => {
	it('answers 404 for another organization’s job without asking the runtime', async () => {
		const { deps, runtime } = harness()

		const response = await handleImgTo3dGenerationStatus(
			new Request(ENDPOINT),
			OTHER_ORG_JOB,
			deps
		)

		expect(response.status).toBe(404)
		expect(runtime.status).not.toHaveBeenCalled()
	})

	it('answers 404 for a malformed id without querying', async () => {
		const { deps, jobs } = harness()

		for (const jobId of ['not-a-uuid', undefined, `${uuid(1)}x`]) {
			const response = await handleImgTo3dGenerationStatus(
				new Request(ENDPOINT),
				jobId,
				deps
			)
			expect(response.status).toBe(404)
		}
		expect(jobs.findForOrganization).not.toHaveBeenCalled()
	})

	it('reports an owned job’s state', async () => {
		const { deps } = harness()
		await handleSubmitImgTo3dGeneration(submission('1'), deps)

		const response = await handleImgTo3dGenerationStatus(
			new Request(ENDPOINT),
			uuid(2),
			deps
		)

		expect(response.status).toBe(200)
		expect(response.headers.getSetCookie()).toHaveLength(2)
		expect((await readBody(response)).data).toMatchObject({
			jobId: uuid(2),
			status: 'processing',
			message: 'Baking PBR textures'
		})
	})

	it('logs a failed job’s runtime detail and never sends it on', async () => {
		const { deps, runtime } = harness()
		await handleSubmitImgTo3dGeneration(submission('1'), deps)
		runtime.status.mockResolvedValue({
			jobId: uuid(2),
			status: 'failed',
			progress: null,
			message: 'torch.OutOfMemoryError: CUDA out of memory',
			artifactReady: false,
			pollAfterMs: 0
		})

		const response = await handleImgTo3dGenerationStatus(
			new Request(ENDPOINT),
			uuid(2),
			deps
		)

		expect((await readBody(response)).data).toMatchObject({
			status: 'failed',
			message: null
		})
		expect(console.error).toHaveBeenCalledWith(
			expect.stringContaining('CUDA out of memory')
		)
	})

	it('answers a runtime failure with its status and kind only', async () => {
		const { deps, runtime } = harness()
		await handleSubmitImgTo3dGeneration(submission('1'), deps)
		runtime.status.mockRejectedValue(
			new ImgTo3dRuntimeError(
				'runtime_unavailable',
				503,
				'/generations/x could not be reached'
			)
		)

		const response = await handleImgTo3dGenerationStatus(
			new Request(ENDPOINT),
			uuid(2),
			deps
		)

		expect(response.status).toBe(503)
		expect(await readBody(response)).toEqual({
			success: false,
			error: 'runtime_unavailable'
		})
	})
})

describe('handleImgTo3dGenerationArtifact', () => {
	it('answers 404 for another organization’s job without asking the runtime', async () => {
		const { deps, runtime } = harness()

		const response = await handleImgTo3dGenerationArtifact(
			new Request(ENDPOINT),
			OTHER_ORG_JOB,
			deps
		)

		expect(response.status).toBe(404)
		expect(runtime.artifact).not.toHaveBeenCalled()
	})

	it('streams an owned model through as an uncached GLB', async () => {
		const { deps } = harness()
		await handleSubmitImgTo3dGeneration(submission('1'), deps)

		const response = await handleImgTo3dGenerationArtifact(
			new Request(ENDPOINT),
			uuid(2),
			deps
		)

		expect(response.status).toBe(200)
		expect(response.headers.get('Content-Type')).toBe('model/gltf-binary')
		expect(response.headers.get('Cache-Control')).toBe('no-store')
		expect(response.headers.getSetCookie()).toHaveLength(2)
		expect(await response.text()).toBe('glb-bytes')
	})

	it('names the download after the photo and the seed', async () => {
		const { deps } = harness()
		await handleSubmitImgTo3dGeneration(submission('1'), deps)

		const response = await handleImgTo3dGenerationArtifact(
			new Request(ENDPOINT),
			uuid(2),
			deps
		)

		expect(response.headers.get('Content-Disposition')).toBe(
			`attachment; filename="chair-101.glb"; filename*=UTF-8''chair-101.glb`
		)
	})

	it('never writes a photo name into the header raw', async () => {
		const { deps } = harness()
		await handleSubmitImgTo3dGeneration(
			submission('1', 'Stühl "x"\\y.png'),
			deps
		)

		const response = await handleImgTo3dGenerationArtifact(
			new Request(ENDPOINT),
			uuid(2),
			deps
		)

		const header = response.headers.get('Content-Disposition') ?? ''
		const fallback = /filename="([^"]*)"/.exec(header)?.[1]
		const exact = /filename\*=UTF-8''(.*)$/.exec(header)?.[1]
		expect(fallback).toBe('St_hl _x__y-101.glb')
		expect(decodeURIComponent(exact ?? '')).toBe('Stühl "x"\\y-101.glb')
	})
})

describe('listImgTo3dGenerations', () => {
	const CREATED = new Date('2026-11-01T10:00:00.000Z')
	// A day after CREATED: well inside the 7 days a model is kept.
	const NOW = new Date('2026-11-02T10:00:00.000Z')

	function listing(
		id: string,
		batchId: string,
		seed: number
	): ImgTo3dJobListing {
		return {
			id,
			batchId,
			seed,
			sourceName: 'chair',
			createdAt: CREATED,
			createdByName: 'Moritz'
		}
	}

	it('groups the organization’s jobs into batches, in the order listed', async () => {
		const { deps, jobs } = harness()
		jobs.listForOrganization.mockResolvedValue([
			listing(uuid(11), uuid(10), 1),
			listing(uuid(12), uuid(10), 2),
			listing(uuid(21), uuid(20), 5)
		])

		const batches = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(jobs.listForOrganization).toHaveBeenCalledWith(
			'org-1',
			IMG_TO_3D_LIST_BATCH_LIMIT
		)
		expect(batches.map((batch) => batch.batchId)).toEqual([uuid(10), uuid(20)])
		expect(batches[0]).toMatchObject({
			sourceName: 'chair',
			createdByName: 'Moritz',
			createdAt: '2026-11-01T10:00:00.000Z',
			keptUntil: '2026-11-08T10:00:00.000Z',
			expired: false
		})
		expect(batches[0].variants).toEqual([
			{
				jobId: uuid(11),
				seed: 1,
				status: 'processing',
				progress: 40,
				error: null
			},
			{
				jobId: uuid(12),
				seed: 2,
				status: 'processing',
				progress: 40,
				error: null
			}
		])
	})

	it('shows a job the runtime no longer knows as failed by that kind', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])
		runtime.status.mockRejectedValue(
			new ImgTo3dRuntimeError('runtime_rejected', 404, 'Job not found')
		)

		const [batch] = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(batch.variants[0]).toMatchObject({
			status: 'failed',
			error: 'runtime_rejected'
		})
	})

	it('leaves a state it could not read unknown, for the page to poll', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])
		runtime.status.mockRejectedValue(
			new ImgTo3dRuntimeError('runtime_unavailable', 503)
		)

		const [batch] = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(batch.variants[0]).toMatchObject({ status: null, error: null })
	})

	it('still lists every batch when the runtime is not configured', async () => {
		const { deps, jobs } = harness({
			runtime: () => {
				throw new Error('IMG_TO_3D_RUNTIME_BASE_URL is not set')
			}
		})
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])

		const [batch] = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(batch.variants[0]).toMatchObject({ status: null })
	})

	it('treats a batch past its 7 days as expired without asking the runtime', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])

		const [batch] = await listImgTo3dGenerations('org-1', deps, {
			now: new Date('2026-11-08T10:00:00.000Z')
		})

		// Polling its state would keep that alive while the GLB expires on its own.
		expect(runtime.status).not.toHaveBeenCalled()
		expect(batch.expired).toBe(true)
		expect(batch.variants[0]).toMatchObject({ status: null })
	})

	it('polls on, rather than ending, a variant the runtime refused for another reason', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])
		runtime.status.mockRejectedValue(
			new ImgTo3dRuntimeError('runtime_rejected', 401, 'Bad proxy token')
		)

		const [batch] = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(batch.variants[0]).toMatchObject({ status: null, error: null })
	})

	it('keeps only a few status requests in flight at once', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue(
			Array.from({ length: 20 }, (_, index) =>
				listing(uuid(100 + index), uuid(10), index)
			)
		)
		let inFlight = 0
		let most = 0
		runtime.status.mockImplementation(async (jobId) => {
			inFlight += 1
			most = Math.max(most, inFlight)
			await new Promise((resolve) => setTimeout(resolve, 1))
			inFlight -= 1
			return {
				jobId,
				status: 'succeeded',
				progress: 100,
				message: null,
				artifactReady: true,
				pollAfterMs: 0
			}
		})

		const [batch] = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(runtime.status).toHaveBeenCalledTimes(20)
		expect(most).toBeGreaterThan(1)
		expect(most).toBeLessThanOrEqual(6)
		expect(batch.variants.every((v) => v.status === 'succeeded')).toBe(true)
	})

	it('asks the runtime nothing when told not to, and limits the batches', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])

		const [batch] = await listImgTo3dGenerations('org-1', deps, {
			now: NOW,
			batchLimit: 5,
			askRuntime: false
		})

		expect(jobs.listForOrganization).toHaveBeenCalledWith('org-1', 5)
		expect(runtime.status).not.toHaveBeenCalled()
		expect(batch.variants[0]).toMatchObject({ status: null })
	})

	it('never passes a failed job’s runtime detail on', async () => {
		const { deps, jobs, runtime } = harness()
		jobs.listForOrganization.mockResolvedValue([listing(uuid(11), uuid(10), 1)])
		runtime.status.mockResolvedValue({
			jobId: uuid(11),
			status: 'failed',
			progress: null,
			message: 'CUDA out of memory',
			artifactReady: false,
			pollAfterMs: 0
		})

		const [batch] = await listImgTo3dGenerations('org-1', deps, { now: NOW })

		expect(batch.variants[0]).toEqual({
			jobId: uuid(11),
			seed: 1,
			status: 'failed',
			progress: null,
			error: 'generation_failed'
		})
	})
})
