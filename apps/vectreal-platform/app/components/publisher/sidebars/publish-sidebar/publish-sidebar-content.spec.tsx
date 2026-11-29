// @vitest-environment jsdom
/**
 * The publish panel's way to save, signed out.
 *
 * The panel is on screen while a dropped file still parses, and signed out its
 * Save is a sign-in button. Pressed with nothing loaded, it tried to keep an
 * empty scene as a draft and failed with a toast. It reads the same rule as the
 * header's Save, so the two agree about a stage with no model on it.
 */
import { render, screen } from '@testing-library/react'
import { getDefaultStore } from 'jotai'
import { describe, expect, it, vi } from 'vitest'

import { optimizationRuntimeAtom } from '../../../../lib/stores/scene-optimization-store'
import PublishSidebarContent from './publish-sidebar-content'
import { PublishSidebarProvider } from './publish-sidebar-context'
import { buildPublishSidebarViewModel } from './publish-sidebar-view-model'

import type { SaveAvailabilityState } from '../../../../lib/domain/scene'

const { probe } = vi.hoisted(() => ({
	probe: (name: string) => () => <div data-testid={name} />
}))

vi.mock('../../../../hooks/use-publisher-save-action', () => ({
	usePublisherSaveAction: () => ({ handleSaveScene: vi.fn() })
}))
vi.mock('./sections/delivery-summary', () => ({
	DeliverySummary: ({
		modelBytes,
		liveBytes
	}: {
		modelBytes?: null | number
		liveBytes?: null | number
	}) => (
		<div
			data-testid="delivery"
			data-model-bytes={String(modelBytes ?? null)}
			data-live-bytes={String(liveBytes ?? null)}
		/>
	)
}))
vi.mock('./sections/embed-options', () => ({ EmbedOptions: probe('embed') }))
vi.mock('./sections/optimization-options', () => ({
	OptimizationOptions: probe('optimization')
}))
vi.mock('./sections/publish-options', () => ({
	PublishOptions: probe('publish')
}))
vi.mock('./sections/save-options', () => ({ SaveOptions: probe('download') }))
vi.mock('./sections/scene-preview', () => ({ ScenePreview: probe('preview') }))

function renderSignedOut(saveAvailability: SaveAvailabilityState) {
	render(
		<PublishSidebarProvider
			value={{
				saveSceneSettings: vi.fn(),
				saveAvailability,
				viewModel: buildPublishSidebarViewModel({})
			}}
		>
			<PublishSidebarContent />
		</PublishSidebarProvider>
	)
	return screen.getByRole('button', { name: 'Sign In or Sign Up to Save' })
}

describe('the publish panel, signed out', () => {
	it('offers no sign-in to save while nothing is on the stage', () => {
		expect(
			renderSignedOut({ canSave: false, reason: 'no-model' })
		).toBeDisabled()
	})

	it('offers it once there is a model to keep', () => {
		expect(renderSignedOut({ canSave: false, reason: 'no-user' })).toBeEnabled()
	})
})

/*
  Beside a live size the Delivery block's next publish is the measured
  projection only: before one lands that is nothing, not the published file
  the resolved size falls back to.
*/
describe('the delivery figures', () => {
	it('hands Delivery the live size and no next publish before one is measured', () => {
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: null,
			latestSceneStats: {
				currentSceneBytes: 2000,
				publishedIsCurrent: null
			} as never
		}))

		render(
			<PublishSidebarProvider
				value={{
					saveSceneSettings: vi.fn(),
					saveAvailability: { canSave: true, reason: 'ready' },
					viewModel: buildPublishSidebarViewModel({
						resolvedMetrics: {
							sceneBytes: { initial: 9000, current: 2000 }
						} as never
					})
				}}
			>
				<PublishSidebarContent />
			</PublishSidebarProvider>
		)

		const delivery = screen.getByTestId('delivery')
		expect(Number(delivery.dataset.liveBytes)).toBeGreaterThanOrEqual(2000)
		expect(delivery.dataset.modelBytes).toBe('null')
	})
})
