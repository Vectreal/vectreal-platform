// @vitest-environment jsdom
/**
 * What a visitor downloads, at the top of the optimization drawer: the size
 * with its load time, unless the size leaves out something only publishing
 * measures, and what the next publish would make of it.
 */
import { TooltipProvider } from '@shared/components/ui/tooltip'
import { formatFileSize } from '@shared/utils'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DeliverySummary } from './delivery-summary'

import type { DeliveryFigures } from '../use-delivery-figures'

const renderSummary = (figures: Partial<DeliveryFigures>) =>
	render(
		<TooltipProvider>
			<DeliverySummary
				figures={{
					visitorBytes: 881_392,
					nextDiffers: false,
					nextBytes: null,
					visitorLeavesOut: [],
					nextLeavesOut: [],
					downloadExtras: { environmentBytes: null, sideAssetBytes: 0 },
					...figures
				}}
			/>
		</TooltipProvider>
	)

describe('DeliverySummary', () => {
	it('gives the load time for a size that is the whole file', () => {
		renderSummary({})

		expect(screen.getByText(formatFileSize(881_392))).toBeTruthy()
		expect(screen.getByText(/on 4G/)).toBeTruthy()
		expect(screen.queryByText(/Next publish/)).toBeNull()
	})

	it('names GPU textures instead when the size leaves them out', () => {
		renderSummary({ visitorLeavesOut: ['GPU textures'] })

		expect(screen.getByText(/\+ GPU textures/)).toBeTruthy()
		expect(screen.queryByText(/on 4G/)).toBeNull()
	})

	it('gives the next publish beneath the live size, with what it leaves out', () => {
		renderSummary({ nextBytes: 400_000, nextLeavesOut: ['studio finish'] })

		expect(screen.getByText(/on 4G/)).toBeTruthy()
		expect(
			screen.getByText(
				`Next publish: ${formatFileSize(400_000)} + studio finish`
			)
		).toBeTruthy()
	})
})
