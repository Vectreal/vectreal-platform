// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EMBED_COPY } from '../../lib/domain/embed/embed-snippet'
import { embedVisibilityLine, LiveEmbedSection } from './live-embed-section'

import type { EmbedApiKeysApi } from './use-embed-api-keys'
import type { ReactNode } from 'react'

const PROJECT_ID = '08db6be1-f87b-4278-abfc-d80ef549e3a7'
const SCENE_ID = '1ee4f724-2ee5-4162-9804-2de08bcb0eca'

const writeText = vi.fn<(text: string) => Promise<void>>()

vi.mock('react-router', () => ({
	Link: ({
		to,
		children,
		target
	}: {
		to: string
		children: ReactNode
		target?: string
	}) => (
		<a href={to} target={target}>
			{children}
		</a>
	)
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

beforeEach(() => {
	writeText.mockReset().mockResolvedValue(undefined)
	Object.defineProperty(navigator, 'clipboard', {
		value: { writeText },
		configurable: true
	})
})

function keysApi(
	state: Pick<EmbedApiKeysApi, 'allowedDomains' | 'embedRestricted'> & {
		hasAnswer?: boolean
		loadError?: string | null
	}
): EmbedApiKeysApi {
	const loadError = state.loadError ?? null
	return {
		keys: [],
		allowedDomains: state.allowedDomains,
		embedRestricted: state.embedRestricted,
		canCreateKey: true,
		loadError,
		hasAnswer: (state.hasAnswer ?? true) && loadError === null,
		token: '',
		selectedKeyId: '',
		selectKey: vi.fn(),
		createKey: vi.fn(),
		creating: false,
		createError: null,
		createLimit: null,
		retry: vi.fn(),
		loading: false
	}
}

const renderSection = (api: EmbedApiKeysApi) =>
	render(
		<LiveEmbedSection sceneId={SCENE_ID} projectId={PROJECT_ID} keysApi={api} />
	)

describe('who can see a live scene', () => {
	it('says anyone with the code can view it, on any site, when the project shows anywhere', () => {
		renderSection(keysApi({ allowedDomains: [], embedRestricted: false }))

		expect(
			screen.getByText(
				'Unlisted. Anyone with this code can view it, on any site.'
			)
		).not.toBeNull()
		expect(screen.queryByRole('link', { name: /Project settings/ })).toBeNull()
	})

	it('says it shows only on the listed sites, with the way to them', () => {
		renderSection(
			keysApi({ allowedDomains: ['shop.example.com'], embedRestricted: true })
		)

		expect(
			screen.getByText(/^Unlisted\. Shows only on your listed sites\./)
		).not.toBeNull()
		const link = screen.getByRole('link', { name: /Project settings/ })
		expect(link.getAttribute('href')).toBe(
			`/dashboard/projects/${PROJECT_ID}/edit`
		)
		expect(link.getAttribute('target')).toBe('_blank')
	})

	it('says it shows on no site while the project lists none', () => {
		renderSection(keysApi({ allowedDomains: [], embedRestricted: true }))

		expect(
			screen.getByText(
				'Unlisted. Shows on no site until you list one in project settings.'
			)
		).not.toBeNull()
	})

	it('claims nothing until the project settings answer', () => {
		const { container } = renderSection(
			keysApi({ allowedDomains: [], embedRestricted: false, hasAnswer: false })
		)

		expect(container.textContent).not.toContain('Unlisted')
	})

	it('claims nothing after a refused load either', () => {
		const { container } = renderSection(
			keysApi({
				allowedDomains: [],
				embedRestricted: false,
				loadError: 'refused'
			})
		)

		expect(container.textContent).not.toContain('Unlisted')
	})

	it('keeps a domain list the project has switched off from narrowing the claim', () => {
		expect(
			embedVisibilityLine(
				keysApi({
					allowedDomains: ['shop.example.com'],
					embedRestricted: false
				})
			)
		).toBe(EMBED_COPY.visibilityAnySite)
	})
})

describe('the live embed', () => {
	const copied = async () => {
		await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
		return writeText.mock.calls[0]?.[0] ?? ''
	}
	const pickFormat = async (name: string) => {
		fireEvent.keyDown(
			await screen.findByRole('button', { name: EMBED_COPY.copyOptions }),
			{ key: 'Enter' }
		)
		fireEvent.click(await screen.findByRole('menuitem', { name }))
	}

	it('copies the keyless HTML snippet', async () => {
		renderSection(keysApi({ allowedDomains: [], embedRestricted: false }))

		fireEvent.click(
			await screen.findByRole('button', { name: 'Copy embed code' })
		)

		const html = await copied()
		expect(html).toContain('<iframe')
		// The SDK code holds an iframe too.
		expect(html).not.toContain('VectrealEmbed')
		expect(html).toContain(`/embed/${PROJECT_ID}/${SCENE_ID}`)
		expect(html).not.toContain('token=')
	})

	it.each([
		['Copy HTML', /^(?![^]*VectrealEmbed)[^]*<iframe/],
		['Copy SDK', /VectrealEmbed/],
		['Copy URL', new RegExp(`^http\\S+/embed/${PROJECT_ID}/${SCENE_ID}$`)]
	])('has %s in its menu', async (name, expected) => {
		renderSection(keysApi({ allowedDomains: [], embedRestricted: false }))

		await pickFormat(name)

		expect(await copied()).toMatch(expected)
	})

	it('copies the snippet handed to a coding agent', async () => {
		renderSection(keysApi({ allowedDomains: [], embedRestricted: false }))

		await pickFormat('Copy for your agent')

		const prompt = await copied()
		expect(prompt).toMatch(/^Add this Vectreal 3D scene to the site/)
		expect(prompt).toContain(`Scene id: ${SCENE_ID}`)
		// jsdom's origin is localhost, so the prompt says the URL is for trying
		// out, and never that it works as it is.
		expect(prompt).toContain('local development instance')
		expect(prompt).not.toContain('No API key is needed')
		expect(prompt).toContain('It loads on any site.')
	})

	it('opens the embed as a visitor loads it', async () => {
		const open = vi.spyOn(window, 'open').mockReturnValue(null)
		renderSection(keysApi({ allowedDomains: [], embedRestricted: false }))

		fireEvent.click(
			await screen.findByRole('button', { name: 'Open the live scene' })
		)

		expect(open).toHaveBeenCalledWith(
			expect.stringContaining(`/embed/${PROJECT_ID}/${SCENE_ID}`),
			'_blank',
			'noopener'
		)
		open.mockRestore()
	})
})
