// @vitest-environment jsdom
/**
 * The Delivery heading pairs the size with its load time, unless the size
 * leaves out the GPU texture encoding that only publishing measures. The size
 * is the model and its environment map, what a visitor downloads.
 */
import { TooltipProvider } from '@shared/components/ui/tooltip'
import { formatFileSize } from '@shared/utils'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DeliverySummary } from './delivery-summary'

import type { SizePartLeftOut } from '../../../optimization/use-publish-size-projection'

const renderSummary = (
	sizeLeavesOut: SizePartLeftOut[],
	environmentBytes: null | number = null,
	sideAssetBytes = 0
) =>
	render(
		<TooltipProvider>
			<DeliverySummary
				onOpenOptimization={vi.fn()}
				modelBytes={881_392}
				downloadExtras={{ environmentBytes, sideAssetBytes }}
				sizeReductionPercent={43}
				originalBytes={1_523_000}
				sizeLeavesOut={sizeLeavesOut}
			/>
		</TooltipProvider>
	)

describe('DeliverySummary', () => {
	it('gives the load time for a size that is the whole file', () => {
		renderSummary([])

		expect(screen.getByText(/on 4G/)).toBeTruthy()
		expect(screen.queryByText(/GPU textures/)).toBeNull()
	})

	it('names GPU textures instead when the size leaves them out', () => {
		renderSummary(['GPU textures'])

		expect(screen.getByText(/\+ GPU textures/)).toBeTruthy()
		expect(screen.queryByText(/on 4G/)).toBeNull()
	})

	it('names a studio finish not drawn yet after the next publish size', () => {
		render(
			<TooltipProvider>
				<DeliverySummary
					onOpenOptimization={vi.fn()}
					modelBytes={881_392}
					liveBytes={1_753_644}
					sizeReductionPercent={43}
					sizeLeavesOut={['studio finish']}
				/>
			</TooltipProvider>
		)

		expect(
			screen.getByText(
				`Next publish: ${formatFileSize(881_392)} + studio finish`
			)
		).toBeTruthy()
	})

	it('counts the environment map into what a visitor downloads', () => {
		renderSummary([], 73_838)

		expect(screen.getByText(formatFileSize(881_392 + 73_838))).toBeTruthy()
	})

	it('counts the files an embed fetches beside the model', () => {
		renderSummary([], 73_838, 31_494)

		expect(
			screen.getByText(formatFileSize(881_392 + 73_838 + 31_494))
		).toBeTruthy()
	})

	it('leads with the live size and gives the next publish beneath it', () => {
		render(
			<TooltipProvider>
				<DeliverySummary
					onOpenOptimization={vi.fn()}
					modelBytes={400_000}
					liveBytes={1_753_644}
					sizeReductionPercent={null}
				/>
			</TooltipProvider>
		)

		expect(screen.getByText(formatFileSize(1_753_644))).toBeTruthy()
		expect(
			screen.getByText(`Next publish: ${formatFileSize(400_000)}`)
		).toBeTruthy()
	})

	it('compares the model with the original upload, not the download', () => {
		renderSummary([], 73_838)

		expect(
			screen.getByText(`/ from ${formatFileSize(1_523_000)} original`)
		).toBeTruthy()
	})

	/*
	  Optimize is a row of this group, the panel's one way into the drawer,
	  since what it changes is the size above it.
	*/
	it('opens the optimization drawer from its Optimize row', () => {
		const onOpenOptimization = vi.fn()
		render(
			<TooltipProvider>
				<DeliverySummary
					modelBytes={881_392}
					sizeReductionPercent={null}
					onOpenOptimization={onOpenOptimization}
				/>
			</TooltipProvider>
		)

		const row = screen.getByRole('button', { name: /Optimize/ })
		expect(row.textContent).toMatch(/Off|· \d+ steps?/)
		row.click()
		expect(onOpenOptimization).toHaveBeenCalledOnce()
	})

	it('marks the Optimize row of a slow scene', () => {
		render(
			<TooltipProvider>
				<DeliverySummary
					modelBytes={80_000_000}
					sizeReductionPercent={null}
					onOpenOptimization={vi.fn()}
				/>
			</TooltipProvider>
		)

		expect(screen.getByText(', slow to load')).toBeTruthy()
	})
})
