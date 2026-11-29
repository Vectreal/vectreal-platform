// @vitest-environment jsdom
/**
 * What the closed Access and Embed code items say. Nothing until the keys
 * have answered: an empty list is also what a request in flight looks like.
 */
import { Accordion } from '@shared/components/ui/accordion'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { EmbedAccessSection, embedAccessHint } from './embed-access-section'
import { embedCodeHint } from './embed-code-section'

import type { EmbedApiKeysApi } from './use-embed-api-keys'

describe('the Access hint', () => {
	it('says nothing before the keys answer', () => {
		expect(
			embedAccessHint({ hasAnswer: false, allowedDomains: [] })
		).toBeUndefined()
	})

	it('counts the sites allowed', () => {
		expect(embedAccessHint({ hasAnswer: true, allowedDomains: [] })).toBe(
			'No sites allowed yet'
		)
		expect(
			embedAccessHint({ hasAnswer: true, allowedDomains: ['a.com'] })
		).toBe('1 site allowed')
		expect(
			embedAccessHint({ hasAnswer: true, allowedDomains: ['a.com', 'b.com'] })
		).toBe('2 sites allowed')
	})
})

describe('the Embed code hint', () => {
	it('says nothing before the keys answer', () => {
		expect(embedCodeHint({ hasAnswer: false, token: '' })).toBeUndefined()
	})

	it('is ready once there is a key, and says when there is none', () => {
		expect(embedCodeHint({ hasAnswer: true, token: 'tok' })).toBe(
			'Ready to copy'
		)
		expect(embedCodeHint({ hasAnswer: true, token: '' })).toBe('Needs a key')
	})
})

describe('Access as an accordion item', () => {
	it('opens from its title and says what it holds while closed', () => {
		const keysApi = {
			hasAnswer: true,
			allowedDomains: ['shop.example.com'],
			loadError: null
		} as unknown as EmbedApiKeysApi
		render(
			<MemoryRouter>
				<Accordion type="multiple">
					<EmbedAccessSection
						projectId="project-1"
						keysApi={keysApi}
						collapsible={{ value: 'access' }}
					/>
				</Accordion>
			</MemoryRouter>
		)

		const trigger = screen.getByRole('button', { name: 'Access' })
		expect(trigger.getAttribute('aria-expanded')).toBe('false')
		expect(
			document.getElementById(trigger.getAttribute('aria-describedby') ?? '')
				?.textContent
		).toBe('1 site allowed')
	})
})
