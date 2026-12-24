// @vitest-environment jsdom
/**
 * The button's label against the button's state.
 *
 * The bug this covers: the label used to cross-fade through `AnimatePresence
 * mode="wait"`, which holds the outgoing label until an exit animation lands on
 * framer's rAF loop. A throttled loop left the button reading "Save" while it
 * was already disabled, so the label is asserted on the render that changed the
 * state, with no frame in between.
 */

import { render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it, vi } from 'vitest'

import { dispatchSaveProgressAtom } from '../../lib/stores/save-progress-store'
import SaveButton from './save-button'

import type { SaveAvailabilityState } from '../../lib/domain/scene'

vi.mock('../../hooks/use-publisher-save-action', () => ({
	usePublisherSaveAction: () => ({ handleSaveScene: vi.fn() })
}))

const renderSaveButton = (saveAvailability: SaveAvailabilityState) => (
	<SaveButton
		sceneId="scene-1"
		userId="user-1"
		saveLocationTarget={{ targetProjectId: undefined, targetFolderId: null }}
		saveAvailability={saveAvailability}
		saveSceneSettings={vi.fn()}
	/>
)

describe('SaveButton', () => {
	it('swaps the label on the render that swaps the state', () => {
		const view = render(
			renderSaveButton({ canSave: false, reason: 'no-unsaved-changes' })
		)

		expect(screen.getByRole('button')).toHaveTextContent('Saved')
		expect(screen.getByRole('button')).toBeDisabled()

		view.rerender(renderSaveButton({ canSave: true, reason: 'ready' }))

		expect(screen.getByRole('button')).toHaveTextContent(/^Save$/)
		expect(screen.getByRole('button')).toBeEnabled()
	})

	/*
	  The header is up before anything is loaded. Signed out, "Sign In to Save"
	  over an empty stage sent the visitor to sign in carrying an empty draft.
	*/
	it('offers nothing to save before a model is on the stage, signed out too', () => {
		const signedOut = (saveAvailability: SaveAvailabilityState) => (
			<SaveButton
				sceneId={null}
				saveLocationTarget={{
					targetProjectId: undefined,
					targetFolderId: null
				}}
				saveAvailability={saveAvailability}
				saveSceneSettings={vi.fn()}
			/>
		)
		const view = render(signedOut({ canSave: false, reason: 'no-model' }))

		expect(screen.getByRole('button')).toHaveTextContent(/^Save$/)
		expect(screen.getByRole('button')).toBeDisabled()

		view.rerender(signedOut({ canSave: false, reason: 'no-user' }))

		expect(screen.getByRole('button')).toHaveTextContent('Sign In to Save')
		expect(screen.getByRole('button')).toBeEnabled()
	})

	/*
	  A saved scene still loading used to share the empty stage's "Save", which
	  is also what unsaved changes read, until its model reported ready.
	*/
	it('reads Saved while a saved scene is still loading', () => {
		render(renderSaveButton({ canSave: false, reason: 'opening' }))

		expect(screen.getByRole('button')).toHaveTextContent('Saved')
		expect(screen.getByRole('button')).toBeDisabled()
	})

	// An icon says "nothing to do" well enough; what can be done keeps its word.
	it('shows its word or its icon on a phone, by whether there is anything to save', () => {
		const view = render(
			renderSaveButton({ canSave: false, reason: 'no-unsaved-changes' })
		)
		const word = (text: string) => screen.getByText(text).parentElement
		const icon = () =>
			screen.getByRole('button').querySelector('svg')?.parentElement
				?.parentElement
		expect(word('Saved')).toHaveClass('max-sm:sr-only')
		expect(icon()).not.toHaveClass('max-sm:hidden')
		expect(screen.getByRole('button')).toHaveAccessibleName('Saved')

		view.rerender(renderSaveButton({ canSave: true, reason: 'ready' }))
		expect(word('Save')).not.toHaveClass('max-sm:sr-only')
		expect(icon()).toHaveClass('max-sm:hidden')
	})

	it('waits out a publish, which saves first itself', () => {
		const store = createStore()
		store.set(dispatchSaveProgressAtom, {
			type: 'publish-started',
			saves: true
		})
		render(
			<Provider store={store}>
				{renderSaveButton({ canSave: true, reason: 'ready' })}
			</Provider>
		)

		expect(screen.getByRole('button')).toBeDisabled()
	})
})
