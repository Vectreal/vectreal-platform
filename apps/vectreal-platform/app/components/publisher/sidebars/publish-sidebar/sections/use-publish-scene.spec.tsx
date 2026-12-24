// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createBillingLimitErrorFromResponse } from '../../../../../lib/domain/billing/client/billing-limit-error'
import { UploadInterruptedError } from '../../../../../lib/domain/scene/client/post-form-with-progress'
import { runPublishExportInWorker } from '../../../../../lib/domain/scene/client/publish-export'
import {
	publishSceneFromGlb,
	publishWithLiveModel
} from '../../../../../lib/domain/scene/client/scene-publish'
import {
	currentSceneIdAtom,
	enterPreviewModeAtom,
	lastSavedAtAtom,
	lastSavedSceneMetaAtom
} from '../../../../../lib/stores/publisher-config-store'
import { savePanelAtom } from '../../../../../lib/stores/save-progress-store'
import { optimizationRuntimeAtom } from '../../../../../lib/stores/scene-optimization-store'
import { describePublishFailure, usePublishScene } from './use-publish-scene'

import type { ReactNode } from 'react'

const waiting = vi.hoisted(() => ({
	fileIsCurrent: false,
	settings: [] as string[]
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
	useUnpublishedSettings: () => waiting.settings
}))

function renderPublish(
	saveSceneSettings: () => Promise<never>,
	sceneId?: string
) {
	const store = createStore()
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	const view = renderHook(
		() => usePublishScene({ sceneId, isPublished: true, saveSceneSettings }),
		{
			wrapper
		}
	)
	return { store, view }
}

beforeEach(() => {
	vi.clearAllMocks()
	waiting.fileIsCurrent = false
	waiting.settings = []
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
					throw new UploadInterruptedError()
				}
			)
			const { store, view } = renderPublish(vi.fn(), 'scene-1')
			store.set(currentSceneIdAtom, 'scene-1')

			await act(() => view.result.current.publish())
			expect(view.result.current.error).toMatch(message)
		}
	)
})

describe('describePublishFailure', () => {
	const none = { isCommitting: false, isLive: false }

	it.each(['Failed to fetch', 'Load failed', 'NetworkError when attempting'])(
		'reads "%s" as no connection',
		(message) => {
			expect(describePublishFailure(new TypeError(message), none)).toMatch(
				/^No connection/
			)
		}
	)

	it('does not blame the connection for a mistake of our own', () => {
		expect(
			describePublishFailure(new TypeError('x is not a function'), none)
		).toBe('Publishing failed. x is not a function.')
	})

	it('speaks of visitors only when there are any', () => {
		const error = new Error('Could not be stored.')
		expect(describePublishFailure(error, none)).toBe(
			'Publishing failed. Could not be stored.'
		)
		expect(describePublishFailure(error, { ...none, isLive: true })).toBe(
			'Publishing failed. Could not be stored. Nothing changed for visitors.'
		)
	})
})
