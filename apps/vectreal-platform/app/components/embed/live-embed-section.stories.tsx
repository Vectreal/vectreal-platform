import { createMemoryRouter, RouterProvider } from 'react-router'

import { LiveEmbedSection } from './live-embed-section'

import type { EmbedApiKeysApi } from './use-embed-api-keys'
import type { Meta, StoryObj } from '@storybook/react-vite'

const noop = () => undefined

const LOADING: EmbedApiKeysApi = {
	keys: [],
	allowedDomains: [],
	embedRestricted: false,
	canCreateKey: true,
	loadError: null,
	hasAnswer: false,
	token: '',
	selectedKeyId: '',
	selectKey: noop,
	createKey: noop,
	creating: false,
	createError: null,
	createLimit: null,
	retry: noop,
	loading: true
}

const answered = (
	state: Pick<EmbedApiKeysApi, 'allowedDomains' | 'embedRestricted'>
): EmbedApiKeysApi => ({
	...LOADING,
	...state,
	hasAnswer: true,
	loading: false
})

/**
 * A live scene's embed, first on the Publisher's publish panel: who can see
 * it, the keyless snippet, and the copy for a coding agent. One story per
 * thing the visibility line can say, and the line's place while the
 * project's settings load.
 */
const meta = {
	title: 'Publishing/Live embed',
	component: LiveEmbedSection,
	parameters: { layout: 'padded' },
	args: { sceneId: 'scene-1', projectId: 'project-1', keysApi: LOADING },
	decorators: [
		(Story) => (
			<RouterProvider
				router={createMemoryRouter([
					{
						path: '*',
						element: (
							<div className="shell-panel w-[21rem] p-4">
								<Story />
							</div>
						)
					}
				])}
			/>
		)
	]
} satisfies Meta<typeof LiveEmbedSection>

export default meta
type Story = StoryObj<typeof meta>

export const Loading: Story = {}

export const AnySite: Story = {
	args: { keysApi: answered({ allowedDomains: [], embedRestricted: false }) }
}

export const ListedSites: Story = {
	args: {
		keysApi: answered({
			allowedDomains: ['shop.example.com'],
			embedRestricted: true
		})
	}
}

export const NoSitesListed: Story = {
	args: { keysApi: answered({ allowedDomains: [], embedRestricted: true }) }
}
