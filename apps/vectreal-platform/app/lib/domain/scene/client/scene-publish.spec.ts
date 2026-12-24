import { afterEach, describe, expect, it, vi } from 'vitest'

import { ServerFailureError } from './post-form-with-progress'
import { publishSceneFromGlb, publishWithLiveModel } from './scene-publish'

const mocks = vi.hoisted(() => ({ postFormWithProgress: vi.fn() }))

vi.mock('./post-form-with-progress', async (original) => ({
	...(await original<object>()),
	postFormWithProgress: mocks.postFormWithProgress
}))

const MADE_FROM = {
	settingsUpdatedAt: '2026-06-01T10:00:00.000Z',
	name: 'Chair',
	description: ''
}

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		headers: { 'Content-Type': 'application/json' }
	})

describe('publishSceneFromGlb', () => {
	afterEach(() => {
		vi.unstubAllGlobals()
		vi.clearAllMocks()
	})

	// The size is what the server stored, never the buffer this browser sent.
	it('reports the published size the server recorded', async () => {
		mocks.postFormWithProgress.mockResolvedValue(
			json({ success: true, data: { assetId: 'a1' } })
		)
		const fetchSpy = vi.fn().mockResolvedValueOnce(
			json({
				success: true,
				data: { sceneId: 's1', stats: { currentSceneBytes: 42 } }
			})
		)
		vi.stubGlobal('fetch', fetchSpy)

		const { publishState } = await publishSceneFromGlb({
			sceneId: 's1',
			madeFrom: MADE_FROM,
			csrfToken: 'csrf-token',
			baseFileName: 'scene',
			glbData: new Uint8Array(7)
		})

		expect(publishState.publishedAssetSizeBytes).toBe(42)
		const commit = fetchSpy.mock.calls[0][1].body as FormData
		expect(commit.has('currentSceneBytes')).toBe(false)
		expect(commit.get('publishedAssetId')).toBe('a1')
		expect(commit.has('model')).toBe(false)
		expect(commit.get('savedAt')).toBe(MADE_FROM.settingsUpdatedAt)
		const upload = mocks.postFormWithProgress.mock.calls[0][1] as FormData
		expect([upload.get('csrf'), commit.get('csrf')]).toEqual([
			'csrf-token',
			'csrf-token'
		])
	})

	it('reports the upload as it goes, then the commit', async () => {
		const events: string[] = []
		mocks.postFormWithProgress.mockImplementation(
			async (
				_url: string,
				_body: FormData,
				onProgress: (f: number) => void
			) => {
				onProgress(0.25)
				onProgress(1)
				return json({ success: true, data: { assetId: 'a1' } })
			}
		)
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				events.push('commit request')
				return json({ success: true, data: { sceneId: 's1' } })
			})
		)

		await publishSceneFromGlb({
			sceneId: 's1',
			madeFrom: MADE_FROM,
			csrfToken: 'csrf-token',
			baseFileName: 'scene',
			glbData: new Uint8Array(7),
			onUploadProgress: (fraction) => events.push(`upload ${fraction}`),
			onCommitting: () => events.push('committing')
		})

		expect(events).toEqual([
			'upload 0.25',
			'upload 1',
			'committing',
			'commit request'
		])
	})
})

describe('publishWithLiveModel', () => {
	afterEach(() => vi.unstubAllGlobals())

	const publish = async (body: unknown, status = 200) => {
		const fetchSpy = vi.fn(
			async (_url: string, _init: { body: FormData }) =>
				new Response(JSON.stringify(body), { status })
		)
		vi.stubGlobal('fetch', fetchSpy)
		const result = publishWithLiveModel({
			sceneId: 's1',
			csrfToken: 'csrf-token',
			madeFrom: MADE_FROM
		})
		return { result, sent: fetchSpy.mock.calls[0][1].body }
	}

	// A gateway in between answers with a page, after the publish may have landed.
	it.each([
		['a page', '<html>Bad gateway</html>', 502],
		['our own words', '{"error":"Timed out"}', 500]
	])(
		'does not take a failed server for a refusal (%s)',
		async (_, body, status) => {
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => new Response(body, { status }))
			)

			await expect(
				publishWithLiveModel({
					sceneId: 's1',
					csrfToken: 'csrf-token',
					madeFrom: MADE_FROM
				})
			).rejects.toBeInstanceOf(ServerFailureError)
		}
	)

	it('passes a refusal on as one', async () => {
		const { result } = await publish({ error: 'Saved by somebody else.' }, 409)
		const error = await result.catch((reason: unknown) => reason)
		expect(error).toEqual(new Error('Saved by somebody else.'))
		expect(error).not.toBeInstanceOf(ServerFailureError)
	})

	it('sends no model, and the save it is made from', async () => {
		const { result, sent } = await publish({
			success: true,
			data: { sceneId: 's1', assetId: 'live-glb' }
		})

		expect((await result)?.publishState.publishedAssetId).toBe('live-glb')
		expect(sent.get('model')).toBe('live')
		expect(sent.has('publishedAssetId')).toBe(false)
		expect([sent.get('savedName'), sent.get('savedDescription')]).toEqual([
			'Chair',
			''
		])
	})

	it('answers null when the scene needs its model published again', async () => {
		const { result } = await publish(
			{ success: false, error: 'No', code: 'model_file_required' },
			409
		)
		expect(await result).toBeNull()
	})

	it('throws any other refusal, such as a newer save', async () => {
		const { result } = await publish(
			{ success: false, error: 'Someone saved this scene' },
			409
		)
		await expect(result).rejects.toThrow('Someone saved this scene')
	})
})
