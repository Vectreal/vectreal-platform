// @vitest-environment jsdom
/**
 * The lab's generate form. A photo dropped on it is the form's, never the
 * browser's to open in place of the page.
 *
 * jsdom has no constructible `FileList`, so an accepted image (which the panel
 * mirrors into its file field) is checked in the browser; here a drop the panel
 * ignores shows that no drop escapes it.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { GenerateFromImage } from './generate-from-image'

import type { ImgTo3dSubmit } from '../../hooks/use-img-to-3d-generation'

const submit: ImgTo3dSubmit = {
	isSubmitting: false,
	submitError: null,
	generate: vi.fn()
}

describe('GenerateFromImage', () => {
	it('keeps a drop on the panel from reaching the page behind it', () => {
		const pageDrop = vi.fn()
		render(
			<div onDrop={pageDrop} onDragOver={pageDrop} onDragEnter={pageDrop}>
				<GenerateFromImage submit={submit} />
			</div>
		)
		const panel = screen.getByRole('region', {
			name: 'Generate from an image (internal)'
		})
		const dataTransfer = {
			files: [new File(['glb'], 'chair.glb', { type: 'model/gltf-binary' })]
		}

		fireEvent.dragEnter(panel, { dataTransfer })
		fireEvent.dragOver(panel, { dataTransfer })
		fireEvent.drop(panel, { dataTransfer })

		expect(pageDrop).not.toHaveBeenCalled()
		expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
	})

	it('says why a submit was refused', () => {
		render(
			<GenerateFromImage
				submit={{ ...submit, submitError: 'runtime_unavailable' }}
			/>
		)

		expect(screen.getByRole('alert')).toBeTruthy()
	})
})
