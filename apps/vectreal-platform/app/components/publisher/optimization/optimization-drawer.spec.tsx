// @vitest-environment jsdom
/**
 * What the Optimize drawer offers beside its presets. The parts are covered by
 * their own specs; this holds that the drawer mounts them.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { originalPreset } from '../../../constants/optimizations'
import OptimizationDrawer from './optimization-drawer'

import type { ReactNode } from 'react'

const wait = vi.hoisted(() => ({ current: null as unknown }))
const probe = vi.hoisted(() => (testId: string) => () => (
	<div data-testid={testId} />
))

vi.mock('../sidebars/dynamic-sidebar', () => ({
	DynamicSidebar: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	)
}))
vi.mock('./use-optimization-settings', () => ({
	useOptimizationSettings: () => ({
		optimizations: originalPreset,
		optimizationPreset: 'original',
		sourceSettings: originalPreset,
		derivedFrom: originalPreset
	})
}))
vi.mock('./use-optimization-process', () => ({
	useOptimizationProcess: () => ({ sizeInfo: {}, sourceWait: wait.current })
}))
vi.mock('./use-hold-to-compare', () => ({
	COMPARE_HOLD_KEY: '\\',
	useHoldToCompare: () => ({ isPreparing: false, holdProps: {} })
}))
vi.mock('./keep-original-toggle', () => ({
	KeepOriginalToggle: probe('keep-original')
}))
vi.mock('./panels/preset-panel', () => ({
	PRESET_META: { original: { label: 'Original' } },
	PresetPanel: probe('presets')
}))
vi.mock('./panels/advanced-panel', () => ({ AdvancedPanel: probe('advanced') }))
vi.mock('./use-delivery-figures', () => ({ useDeliveryFigures: () => ({}) }))
vi.mock('./results/delivery-summary', () => ({
	DeliverySummary: probe('delivery')
}))
vi.mock('./results/pre-optimization-summary', () => ({
	PreOptimizationSummary: probe('summary')
}))
vi.mock('./scene-normalization-notice', () => ({
	SceneNormalizationNotice: () => null
}))

const renderDrawer = (isAuthenticated: boolean) =>
	render(
		<OptimizationDrawer
			open
			onOpenChange={vi.fn()}
			isOverSizeLimit={false}
			maxSceneBytes={null}
			isMobile={false}
			isAuthenticated={isAuthenticated}
		/>
	)

describe('OptimizationDrawer', () => {
	it('offers keeping the original under the presets', () => {
		renderDrawer(true)

		expect(
			screen
				.getByTestId('presets')
				.compareDocumentPosition(screen.getByTestId('keep-original'))
		).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
	})

	// A save that cannot read the original sends the author here to turn it off.
	it('keeps it usable while the original downloads', () => {
		wait.current = { subject: 'original', progress: { phase: 'fetching' } }
		try {
			renderDrawer(true)

			expect(screen.getByTestId('presets').closest('[inert]')).not.toBeNull()
			expect(screen.getByTestId('keep-original').closest('[inert]')).toBeNull()
		} finally {
			wait.current = null
		}
	})

	it('leaves it out signed out, where nothing can be saved', () => {
		renderDrawer(false)

		expect(screen.getByTestId('presets')).toBeTruthy()
		expect(screen.queryByTestId('keep-original')).toBeNull()
	})
})
