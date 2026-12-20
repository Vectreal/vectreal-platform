// @vitest-environment jsdom
/**
 * The lab's list of batches: a ready variant downloads, or opens in the
 * Publisher by its URL; a batch past its 7 days offers neither.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { GenerationList } from './generation-list'

import type { ImgTo3dListedBatch } from '../../lib/domain/img-to-3d/img-to-3d-contract'

const JOB = '00000000-0000-4000-8000-000000000002'

function listed(
	overrides: Partial<ImgTo3dListedBatch> = {}
): ImgTo3dListedBatch {
	return {
		batchId: 'batch',
		sourceName: 'chair',
		createdByName: 'Moritz',
		createdAt: '2026-11-13T10:00:00.000Z',
		keptUntil: '2026-11-20T10:00:00.000Z',
		expired: false,
		variants: [
			{ jobId: JOB, seed: 7, status: 'succeeded', progress: 100, error: null }
		],
		...overrides
	}
}

describe('GenerationList', () => {
	it('opens a ready variant in the Publisher by its URL, and downloads it without opening', () => {
		render(
			<MemoryRouter>
				<GenerationList batches={[listed()]} />
			</MemoryRouter>
		)

		expect(
			screen.getByRole('link', { name: 'Open chair-7.glb in the Publisher' })
		).toHaveAttribute('href', `/publisher?generation=${JOB}`)
		expect(
			screen.getByRole('link', { name: 'Download chair-7.glb' })
		).toHaveAttribute('href', `/api/img-to-3d/generations/${JOB}/artifact`)
	})

	it('offers nothing to open from a batch past its 7 days', () => {
		render(
			<MemoryRouter>
				<GenerationList batches={[listed({ expired: true })]} />
			</MemoryRouter>
		)

		expect(screen.getByText('Expired: models are kept for 7 days')).toBeTruthy()
		expect(screen.queryByRole('link', { name: /in the Publisher/ })).toBeNull()
	})
})
