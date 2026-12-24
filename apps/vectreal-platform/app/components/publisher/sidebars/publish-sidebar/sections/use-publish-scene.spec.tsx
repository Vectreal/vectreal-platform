// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createBillingLimitErrorFromResponse } from '../../../../../lib/domain/billing/client/billing-limit-error'
import {
	ServerFailureError,
	UnansweredError
} from '../../../../../lib/domain/scene/client/post-form-with-progress'
import { runPublishExportInWorker } from '../../../../../lib/domain/scene/client/publish-export'
import {
	publishSceneFromGlb,
	publishWithLiveModel
} from '../../../../../lib/domain/scene/client/scene-publish'
import {
	currentSceneIdAtom,
	enterPreviewModeAtom,
	lastSavedAtAtom,
	lastSavedSceneMetaAtom,
	processAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	dispatchSaveProgressAtom,
	savePanelAtom
} from '../../../../../lib/stores/save-progress-store'
import { optimizationRuntimeAtom } from '../../../../../lib/stores/scene-optimization-store'
import { describePublishFailure, usePublishScene } from './use-publish-scene'

import type { ReactNode } from 'react'

const waiting = vi.hoisted(() => ({
	fileIsCurrent: false,
	settings: [] as string[],
	savesArePrivate: true
}))

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))
vi.mock('@vctrl/core/model-exporter', () => ({
	ModelExporter: class {
		exportDocumentGLB = async () => ({ data: new Uint8Array(1) })
	}
}))
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		optimizer: { isReady: true, _getDocument: () => ({}) },
		file: null
	})
}))
vi.mock('react-router', () => ({
	useNavigate: () => vi.fn(),
	useRevalidator: () => ({ revalidate: vi.fn() })
}))
vi.mock('sonner', () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() }
}))
vi.mock('../../compose-sidebar/lighting-settings/use-bake-preview', () => ({
	reusableFinish: () => null,
	settledPreview: async () => null,
	usePublishExport: () => ({ bakesAnything: false, finishKey: null }),
	useShowPublishedFinish: () => vi.fn()
}))
vi.mock('../../../../../lib/domain/scene/client/publish-export', () => ({
	runPublishExportInWorker: vi.fn()
}))
vi.mock('../../../../../lib/domain/scene/client/scene-publish', () => ({
	publishSceneFromGlb: vi.fn(),
	publishWithLiveModel: vi.fn()
}))
vi.mock('../../../optimization/use-publish-size-projection', () => ({
	usePublishedFileIsCurrent: () => waiting.fileIsCurrent
}))
vi.mock('../../../optimization/use-publication-state', () => ({
	useSavesArePrivate: () => waiting.savesArePrivate,
	useUnpublishedSettings: () => waiting.settings
}))

function renderPublish(
	saveSceneSettings: () => Promise<never>,
	sceneId?: string
) {
	const store = createStore()
	const view = renderHook(
		(open: { sceneId?: string }) =>
			usePublishScene({
				sceneId: open.sceneId,
				isPublished: true,
				saveSceneSettings
			}),
		{
			initialProps: { sceneId },
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
		}
	)
	return { store, view }
}

beforeEach(() => {
	vi.clearAllMocks()
	waiting.fileIsCurrent = false
	waiting.settings = []
	waiting.savesArePrivate = true
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

const storageRefusal = () =>
	createBillingLimitErrorFromResponse(
		403,
		{
			success: false,
			error: 'Storage limit reached for your plan.',
			quota: {
				limitKey: 'storage_bytes_total',
				currentValue: 1,
				limit: 524_288_000,
				plan: 'free',
				upgradeTo: 'business'
			},
			upgrade: { kind: 'contact', plan: 'business', href: '/contact' }
		},
		'Refused'
	)

describe('a publish the plan refuses', () => {
	it('keeps the limit on the run, with no error line or toast', async () => {
		const { store, view } = renderPublish(() =>
			Promise.reject(storageRefusal())
		)

		await act(() => view.result.current.publish())

		expect(store.get(savePanelAtom)).toMatchObject({
			status: 'failed',
			limit: { title: 'Storage limit reached', limitKey: 'storage_bytes_total' }
		})
		expect(view.result.current.error).toBeNull()
		expect(toast.error).not.toHaveBeenCalled()
	})

	const refusePayment = (store: ReturnType<typeof createStore>) =>
		act(() =>
			store.set(savePanelAtom, {
				status: 'failed',
				files: [],
				limit: { title: 'Payment required', body: 'Pay first.', limitKey: null }
			} as never)
		)

	it('holds publishing back for a payment until the author comes back', () => {
		const { store, view } = renderPublish(vi.fn(), 'scene-1')
		expect(view.result.current.paymentDue).toBeNull()
		refusePayment(store)
		expect(view.result.current.paymentDue).toBe('Pay first.')

		act(() => void window.dispatchEvent(new Event('focus')))
		expect(view.result.current.paymentDue).toBeNull()
		// The click that brings focus back may be on the notice's own button.
		expect(store.get(savePanelAtom)).not.toBeNull()

		refusePayment(store)
		expect(view.result.current.paymentDue).toBe('Pay first.')
	})

	it('does not hold it back at a limit, which may have been cleared', async () => {
		const { view } = renderPublish(() => Promise.reject(storageRefusal()))
		await act(() => view.result.current.publish())
		expect(view.result.current.paymentDue).toBeNull()
	})

	it('is toasted while preview hides every notice', async () => {
		const { store, view } = renderPublish(() =>
			Promise.reject(storageRefusal())
		)
		act(() => store.set(enterPreviewModeAtom))

		await act(() => view.result.current.publish())

		expect(toast.error).toHaveBeenCalledWith(
			'Storage limit reached for your plan.'
		)
		expect(view.result.current.error).toBeNull()
	})

	it('says any other failure under the button and in a toast', async () => {
		const { store, view } = renderPublish(() =>
			Promise.reject(new Error('Network down'))
		)

		await act(() => view.result.current.publish())

		expect(store.get(savePanelAtom)).toMatchObject({
			status: 'failed',
			limit: null
		})
		const message =
			'Publishing failed. Network down. Nothing changed for visitors.'
		expect(view.result.current.error).toBe(message)
		expect(toast.error).toHaveBeenCalledWith(message)
	})
})

describe('which model a publish sends', () => {
	const PUBLISHED = {
		response: { sceneId: 'scene-1', stats: { sceneId: 'scene-1' } },
		publishState: { sceneId: 'scene-1', status: 'published' }
	} as never
	const madeFrom = {
		settingsUpdatedAt: 'saved-at',
		name: 'Chair',
		description: ''
	}

	const publish = async (options?: { rebuild: boolean }) => {
		vi.mocked(runPublishExportInWorker).mockResolvedValue({
			buffer: new ArrayBuffer(1)
		} as never)
		vi.mocked(publishSceneFromGlb).mockResolvedValue(PUBLISHED)
		const { store, view } = renderPublish(vi.fn(), 'scene-1')
		store.set(currentSceneIdAtom, 'scene-1')
		store.set(lastSavedAtAtom, 'saved-at')
		store.set(lastSavedSceneMetaAtom, {
			name: 'Chair',
			description: '',
			thumbnailUrl: ''
		})
		await act(() => view.result.current.publish(options))
		return store
	}

	// The server publishes, then may fail to read them back.
	it('shows the publish as landed when the answer has no stats', async () => {
		vi.mocked(runPublishExportInWorker).mockResolvedValue({
			buffer: new ArrayBuffer(7)
		} as never)
		vi.mocked(publishSceneFromGlb).mockResolvedValue({
			response: { sceneId: 'scene-1', stats: null },
			publishState: { sceneId: 'scene-1', status: 'published' }
		} as never)
		const { store, view } = renderPublish(vi.fn(), 'scene-1')
		store.set(currentSceneIdAtom, 'scene-1')
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				sceneId: 'scene-1',
				publishedIsCurrent: false,
				currentSceneBytes: 3,
				live: { name: 'Old' }
			} as never
		}))

		await act(() => view.result.current.publish())
		expect(store.get(optimizationRuntimeAtom).latestSceneStats).toEqual({
			sceneId: 'scene-1',
			publishedIsCurrent: true,
			currentSceneBytes: 7,
			live: null
		})
	})

	it('is none while only settings wait', async () => {
		waiting.fileIsCurrent = true
		waiting.settings = ['Camera']
		vi.mocked(publishWithLiveModel).mockResolvedValue(PUBLISHED)

		const store = await publish()

		expect(publishWithLiveModel).toHaveBeenCalledWith({
			sceneId: 'scene-1',
			csrfToken: 'csrf-token',
			madeFrom
		})
		expect(runPublishExportInWorker).not.toHaveBeenCalled()
		expect(publishSceneFromGlb).not.toHaveBeenCalled()
		expect(store.get(savePanelAtom)).toMatchObject({
			status: 'published',
			publish: { steps: [{ key: 'commit', state: 'done' }] }
		})
		expect(store.get(optimizationRuntimeAtom).latestSceneStats).toEqual({
			sceneId: 'scene-1'
		})
	})

	it('is a new one after all when the server needs it', async () => {
		waiting.fileIsCurrent = true
		waiting.settings = ['Camera']
		vi.mocked(publishWithLiveModel).mockResolvedValue(null)

		await publish()

		expect(publishSceneFromGlb).toHaveBeenCalledWith(
			expect.objectContaining({ sceneId: 'scene-1', madeFrom })
		)
	})

	it.each([
		['the model changed too', false, ['Camera']],
		['nothing changed, so Publish again builds it', true, []]
	])('is a new one when %s', async (_, fileIsCurrent, settings) => {
		waiting.fileIsCurrent = fileIsCurrent
		waiting.settings = settings

		await publish()

		expect(publishWithLiveModel).not.toHaveBeenCalled()
		expect(publishSceneFromGlb).toHaveBeenCalledOnce()
	})

	it('is a new one when the author asks for that, whatever waits', async () => {
		waiting.fileIsCurrent = true
		waiting.settings = ['Camera']

		await publish({ rebuild: true })

		expect(publishWithLiveModel).not.toHaveBeenCalled()
		expect(publishSceneFromGlb).toHaveBeenCalledOnce()
	})

	/*
	  Once the request that publishes is out, a lost connection leaves open
	  whether it landed, so the message may not say that nothing changed.
	*/
	it.each([
		['before', false, /^No connection\. Nothing was published\./],
		['after', true, /^The connection dropped before the answer came\./]
	])(
		'fails honestly when the connection drops %s the commit',
		async (_, committing, message) => {
			vi.mocked(runPublishExportInWorker).mockResolvedValue({
				buffer: new ArrayBuffer(1)
			} as never)
			vi.mocked(publishSceneFromGlb).mockImplementation(
				async ({ onCommitting }) => {
					if (committing) onCommitting?.()
					throw new UnansweredError('The upload was interrupted.')
				}
			)
			const { store, view } = renderPublish(vi.fn(), 'scene-1')
			store.set(currentSceneIdAtom, 'scene-1')

			await act(() => view.result.current.publish())
			expect(view.result.current.error).toMatch(message)
		}
	)
})

/*
  A save that is not private puts the settings live before the model is even
  built, so a publish that fails after it has changed what visitors see.
*/
describe('a publish that fails after its own save', () => {
	it.each([
		[true, 'Nothing changed for visitors.'],
		[false, 'Your settings are saved and live, but the model is not.']
	])('says what visitors have (private saves: %s)', async (priv, says) => {
		waiting.savesArePrivate = priv
		vi.mocked(runPublishExportInWorker).mockRejectedValue(
			new Error('GPU reset')
		)
		const { store, view } = renderPublish(
			vi.fn(async () => ({ sceneId: 'scene-1' })) as never,
			'scene-1'
		)
		act(() =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		)

		await act(() => view.result.current.publish())
		expect(view.result.current.error).toBe(
			`Publishing failed. GPU reset. ${says}`
		)
	})

	// Servers restart one by one when the setting changes.
	it('believes the save over the page about who sees it', async () => {
		waiting.savesArePrivate = false
		vi.mocked(runPublishExportInWorker).mockRejectedValue(
			new Error('GPU reset')
		)
		const { store, view } = renderPublish(
			vi.fn(async () => ({
				sceneId: 'scene-1',
				stats: { savesArePrivate: true }
			})) as never,
			'scene-1'
		)
		act(() =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		)

		await act(() => view.result.current.publish())
		expect(view.result.current.error).toBe(
			'Publishing failed. GPU reset. Nothing changed for visitors.'
		)
	})
})

describe('after a failure', () => {
	const failRebuild = async () => {
		waiting.fileIsCurrent = true
		waiting.settings = ['Camera']
		vi.mocked(runPublishExportInWorker).mockRejectedValue(
			new Error('GPU reset')
		)
		const { store, view } = renderPublish(vi.fn(), 'scene-1')
		store.set(currentSceneIdAtom, 'scene-1')
		await act(() => view.result.current.publish({ rebuild: true }))
		expect(view.result.current.error).toMatch(/GPU reset/)
		return view
	}

	// Without it, the retry would publish the settings on the file it was
	// meant to replace, and call that done.
	it('builds the file again when that is what failed', async () => {
		const view = await failRebuild()
		vi.mocked(runPublishExportInWorker).mockClear()

		await act(() => view.result.current.retry())
		expect(runPublishExportInWorker).toHaveBeenCalledOnce()
		expect(publishWithLiveModel).not.toHaveBeenCalled()
	})

	// Coming back loads the scene afresh, without the edits it spoke of.
	it('forgets it once another scene opens', async () => {
		const view = await failRebuild()
		view.rerender({ sceneId: 'scene-2' })
		view.rerender({ sceneId: 'scene-1' })
		expect(view.result.current.error).toBeNull()
	})

	it('keeps none for a scene that was left while it published', async () => {
		waiting.fileIsCurrent = false
		let fail = (_: Error) => {}
		vi.mocked(runPublishExportInWorker).mockReturnValue(
			new Promise((_, reject) => {
				fail = reject
			}) as never
		)
		const { view } = renderPublish(vi.fn(), 'scene-1')
		let run: Promise<unknown> = Promise.resolve()
		await act(async () => {
			run = view.result.current.publish()
		})
		// To the empty Publisher, which has no scene of its own.
		view.rerender({ sceneId: undefined })
		await act(async () => {
			fail(new Error('GPU reset'))
			await run
		})
		view.rerender({ sceneId: 'scene-1' })

		expect(toast.error).toHaveBeenCalled()
		expect(view.result.current.error).toBeNull()
	})

	// A save may put settings live, after which "nothing changed" is untrue.
	it('forgets it once the scene is saved', async () => {
		waiting.fileIsCurrent = false
		vi.mocked(runPublishExportInWorker).mockRejectedValue(
			new Error('GPU reset')
		)
		const { store, view } = renderPublish(vi.fn(), 'scene-1')
		await act(() => view.result.current.publish())
		expect(view.result.current.error).not.toBeNull()

		act(() =>
			store.set(dispatchSaveProgressAtom, { type: 'preparing' } as never)
		)
		expect(view.result.current.error).toBeNull()
	})

	// Else its refusal would stand over the next scene, and hold it back.
	it('takes a refusal down with the scene it was for', async () => {
		const { store, view } = renderPublish(vi.fn(), 'scene-1')
		act(() =>
			store.set(savePanelAtom, { status: 'failed', files: [] } as never)
		)
		view.rerender({ sceneId: 'scene-2' })
		expect(store.get(savePanelAtom)).toBeNull()
	})

	it('can be told to forget it', async () => {
		const view = await failRebuild()
		act(() => view.result.current.clearError())
		expect(view.result.current.error).toBeNull()
	})
})

describe('describePublishFailure', () => {
	const before = { isCommitting: false, visitors: 'unchanged' } as const

	it.each(['Failed to fetch', 'Load failed', 'NetworkError when attempting'])(
		'reads "%s" as no connection',
		(message) => {
			expect(describePublishFailure(new TypeError(message), before)).toBe(
				'No connection. Nothing was published. Your changes are still here.'
			)
		}
	)

	it('does not blame the connection for a mistake of our own', () => {
		expect(
			describePublishFailure(new TypeError('x is not a function'), {
				...before,
				visitors: 'none'
			})
		).toBe('Publishing failed. x is not a function.')
	})

	it.each([
		['settings', /^No connection\. Your settings are saved and live/],
		['unknown', /^No connection\. The model was not published\./]
	] as const)(
		'never says nothing was published when the save may have (%s)',
		(visitors, says) => {
			expect(
				describePublishFailure(new UnansweredError('No answer.'), {
					isCommitting: false,
					visitors
				})
			).toMatch(says)
		}
	)

	it('is sure of nothing when the server failed at the commit itself', () => {
		const failed = new ServerFailureError('Timed out')
		expect(
			describePublishFailure(failed, { ...before, isCommitting: true })
		).toBe(
			'The server failed before it confirmed the publish. Try again to be sure it is live.'
		)
		// Before that, nothing was sent that could be live.
		expect(describePublishFailure(failed, before)).toBe(
			'Publishing failed. Timed out. Nothing changed for visitors.'
		)
	})

	it('claims nothing about visitors once a save of unknown end failed', () => {
		expect(
			describePublishFailure(new Error('Refused.'), {
				isCommitting: false,
				visitors: 'unknown'
			})
		).toBe('Publishing failed. Refused.')
	})
})
