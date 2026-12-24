import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'

import { PublishingSection } from './publishing-section'

import type { ScenePublishStateResponse } from '../../../types/api'
import type { Meta, StoryObj } from '@storybook/react-vite'

const DRAFT: ScenePublishStateResponse = {
	sceneId: 'scene-1',
	status: 'draft',
	publishedAt: null,
	publishedAssetId: null,
	publishedAssetSizeBytes: null
}

const PUBLISHED: ScenePublishStateResponse = {
	...DRAFT,
	status: 'published',
	publishedAt: '2026-11-27T13:02:00.000Z',
	publishedAssetId: 'asset-1',
	publishedAssetSizeBytes: 4_200_000
}

/**
 * A scene's publication and its action, shared by the Publisher's Publish
 * sidebar and scene detail's Publish & Embed drawer. The host passes the
 * action: the Publisher publishes, scene detail links to the Publisher.
 */
const meta = {
	title: 'Publishing/Publishing section',
	component: PublishingSection,
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<RouterProvider
				router={createMemoryRouter([
					{
						path: '*',
						element: (
							<AuthenticityTokenProvider token="story">
								<div className="ds-raised w-80 rounded-2xl p-4">
									<Story />
								</div>
							</AuthenticityTokenProvider>
						)
					}
				])}
			/>
		)
	],
	args: {
		publishState: PUBLISHED,
		action: { kind: 'publish', onPublish: () => undefined }
	}
} satisfies Meta<typeof PublishingSection>

export default meta
type Story = StoryObj<typeof meta>

export const PublisherLive: Story = {}

export const PublisherDraft: Story = { args: { publishState: DRAFT } }

export const PublisherCannotPublish: Story = {
	args: {
		action: {
			kind: 'publish',
			onPublish: () => undefined,
			disabledReason: 'Saving. Publish once the save finishes.'
		}
	}
}

export const SceneDetail: Story = {
	args: { action: { kind: 'open-publisher', to: '/publisher/scene-1' } }
}
