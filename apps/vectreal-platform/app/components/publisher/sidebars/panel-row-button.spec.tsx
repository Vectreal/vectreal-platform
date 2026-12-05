// @vitest-environment jsdom
/**
 * A row's name is its label, then its state: "Optimize, Off", read as two
 * words with a pause, never "OptimizeOff".
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PanelRowButton } from './panel-row-button'

describe('PanelRowButton', () => {
	it('names the row by its label, then its summary after a comma', () => {
		render(
			<PanelRowButton label="Optimize" summary="Off" trailingIcon={null} />
		)

		expect(screen.getByRole('button', { name: 'Optimize, Off' })).toBeTruthy()
	})

	it('reads the summary as words when it is markup', () => {
		render(
			<PanelRowButton
				label="Optimize"
				summary={
					<span>
						<span aria-hidden>•</span>
						<span>Balanced</span>
					</span>
				}
				trailingIcon={null}
			/>
		)

		expect(
			screen.getByRole('button', { name: 'Optimize, Balanced' })
		).toBeTruthy()
	})

	it('is named by its label alone without a summary', () => {
		render(<PanelRowButton label="Optimize" trailingIcon={null} />)

		expect(screen.getByRole('button', { name: 'Optimize' })).toBeTruthy()
	})
})
