// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createBillingLimitErrorFromResponse } from '../../../../../lib/domain/billing/client/billing-limit-error'
import { enterPreviewModeAtom } from '../../../../../lib/stores/publisher-config-store'
import { savePanelAtom } from '../../../../../lib/stores/save-progress-store'
import { usePublishScene } from './use-publish-scene'

import type { ReactNode } from 'react'

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))
vi.mock('@vctrl/core/model-exporter', () => ({
	ModelExporter: class {}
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
	publishSceneFromGlb: vi.fn()
}))

function renderPublish(saveSceneSettings: () => Promise<never>) {
	const store = createStore()
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	const view = renderHook(() => usePublishScene({ saveSceneSettings }), {
		wrapper
	})
	return { store, view }
}

beforeEach(() => {
	vi.clearAllMocks()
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
		expect(view.result.current.error).toBe('Network down')
		expect(toast.error).toHaveBeenCalledWith('Network down')
	})
})
