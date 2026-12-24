import { Accordion } from '@shared/components/ui/accordion'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { ConsentProvider } from '../consent/consent-context'
import { EmbedAccessSection } from './embed-access-section'
import { EmbedCodeSection } from './embed-code-section'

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

const READY: EmbedApiKeysApi = {
	...LOADING,
	keys: [
		{
			id: 'key-live',
			name: 'Embed key for Demo',
			keyPreview: 'ab3x',
			value: 'vctrl_realkeyab3x',
			expiresAt: null,
			lastUsedAt: null,
			revoked: false,
			expired: false
		}
	],
	allowedDomains: ['shop.example.com', 'staging.example.com'],
	embedRestricted: true,
	hasAnswer: true,
	token: 'vctrl_realkeyab3x',
	selectedKeyId: 'key-live',
	loading: false
}

/**
 * Access and Embed code as the Publisher's Publish view holds them: accordion
 * items over one read of the project's keys. Before that read answers, each
 * holds the place of what it will show, so nothing moves when it does.
 */
function Sections({
	keysApi,
	open
}: {
	keysApi: EmbedApiKeysApi
	open: boolean
}) {
	return (
		<Accordion
			type="multiple"
			defaultValue={open ? ['access', 'embed-code'] : []}
			className="space-y-3"
		>
			<EmbedAccessSection
				projectId="project-1"
				keysApi={keysApi}
				collapsible={{ value: 'access' }}
			/>
			<EmbedCodeSection
				sceneId="scene-1"
				projectId="project-1"
				keysApi={keysApi}
				collapsible={{ value: 'embed-code' }}
			/>
		</Accordion>
	)
}

const meta = {
	title: 'Publishing/Access and Embed code',
	component: Sections,
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<RouterProvider
				router={createMemoryRouter([
					{
						path: '*',
						element: (
							<ConsentProvider>
								<div className="ds-raised w-80 rounded-2xl p-4">
									<Story />
								</div>
							</ConsentProvider>
						)
					}
				])}
			/>
		)
	]
} satisfies Meta<typeof Sections>

export default meta
type Story = StoryObj<typeof meta>

export const ClosedLoading: Story = { args: { keysApi: LOADING, open: false } }

export const ClosedReady: Story = { args: { keysApi: READY, open: false } }

export const OpenLoading: Story = { args: { keysApi: LOADING, open: true } }

export const OpenReady: Story = { args: { keysApi: READY, open: true } }
