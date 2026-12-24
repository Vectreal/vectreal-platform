// @vitest-environment jsdom
/** What somebody external to an organization reads on its page. */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'

import { SharedWithYou } from './shared-with-you'

function show(names: string[], ownerNames: Array<string | null>) {
	const onLeave = vi.fn()
	const { container } = render(
		<MemoryRouter>
			<SharedWithYou
				organizationName="Nordform"
				projects={names.map((name) => ({ id: `id-${name}`, name }))}
				ownerNames={ownerNames}
				onLeave={onLeave}
			/>
		</MemoryRouter>
	)
	return { onLeave, text: container.textContent }
}

it('links their projects, and says whom to ask', () => {
	const { onLeave, text } = show(['Lounge chairs'], ['Lena Hoff'])
	expect(
		screen.getByRole('link', { name: /Lounge chairs/ }).getAttribute('href')
	).toBe('/dashboard/projects/id-Lounge chairs')
	expect(text).toContain('Questions about access go to Lena Hoff, the owner.')
	fireEvent.click(screen.getByRole('button', { name: 'Leave organization' }))
	expect(onLeave).toHaveBeenCalledOnce()
})

it.each([
	[['Lena Hoff'], 'Lena Hoff, the owner of Nordform, can add you to one.'],
	[[null, 'Jonas'], 'Jonas, an owner of Nordform, can add you to one.'],
	[[null], 'The owner of Nordform can add you to one.'],
	[[null, null], 'An owner of Nordform can add you to one.']
])('without a project, with %j as owners: %s', (owners, sentence) => {
	const { text } = show([], owners)
	expect(text).toContain('No projects shared with you yet')
	expect(text).toContain(sentence)
	expect(text).not.toContain('these projects')
})
