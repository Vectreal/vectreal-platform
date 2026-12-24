// @vitest-environment jsdom
/**
 * The scene's name and save location share one header row. On a phone the name
 * gets it: jsdom has no widths, so this holds the classes that decide it.
 */
import { render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it } from 'vitest'

import { currentLocationAtom } from '../../lib/stores/publisher-config-store'
import { SceneNameAndLocation } from './scene-name-and-location'

it('leaves the save location its folder alone on a phone, still named', () => {
	const store = createStore()
	store.set(currentLocationAtom, (previous) => ({
		...previous,
		projectName: 'My Project',
		folderName: null
	}))
	render(
		<Provider store={store}>
			<RouterProvider
				router={createMemoryRouter([
					{ path: '*', element: <SceneNameAndLocation authenticated /> }
				])}
			/>
		</Provider>
	)

	expect(screen.getByText('My Project / Root')).toHaveClass('max-sm:hidden')
	const button = screen.getByRole('button', {
		name: 'Toggle save location picker'
	})
	const [folder, chevron] = button.querySelectorAll('svg')
	expect(folder).not.toHaveClass('max-sm:hidden')
	expect(chevron).toHaveClass('max-sm:hidden')
	expect(button.parentElement).toHaveClass('max-sm:shrink-0')
})
