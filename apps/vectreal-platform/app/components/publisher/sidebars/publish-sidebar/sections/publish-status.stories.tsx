import { ModelProvider } from '@vctrl/hooks/use-load-model'
import { createStore, Provider } from 'jotai'
import { useMemo } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'

import {
	currentSceneIdAtom,
	lastSavedAtAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
	sceneMetaAtom
} from '../../../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../../../lib/stores/scene-optimization-store'
import { sceneViewerSettingsAtom } from '../../../../../lib/stores/scene-settings-store'
import { PublishStatus } from './publish-status'

import type { EmbedApiKeysApi } from '../../../../embed/use-embed-api-keys'
import type { Meta, StoryObj } from '@storybook/react-vite'

const noop = () => undefined
const PUBLISHED_AT = '2026-12-20T09:12:00.000Z'

const KEYS: EmbedApiKeysApi = {
	keys: [],
	allowedDomains: [],
	embedRestricted: false,
	canCreateKey: true,
	loadError: null,
	hasAnswer: true,
	token: '',
	selectedKeyId: '',
	selectKey: noop,
	createKey: noop,
	creating: false,
	createError: null,
	createLimit: null,
	retry: noop,
	loading: false
}

interface ViewProps {
	isPublished?: boolean
	/** What the server says of the published file; null for an old publish. */
	publishedIsCurrent?: boolean | null
	/** Renamed since it was published, which waits for the next publish. */
	isRenamed?: boolean
	canPublish?: boolean
	isPublishing?: boolean
	error?: string | null
	disabledReason?: string
}

/**
 * The top of the publish panel: one status, what it means for visitors, and
 * one main action. One story per state a scene can be in.
 */
function View({
	isPublished = true,
	publishedIsCurrent = true,
	isRenamed = false,
	canPublish = true,
	isPublishing = false,
	error = null,
	disabledReason
}: ViewProps) {
	const store = useMemo(() => {
		const next = createStore()
		const settings = next.get(sceneViewerSettingsAtom)
		const meta = { name: 'Lounge chair', description: '', thumbnailUrl: '' }
		next.set(currentSceneIdAtom, 'scene-1')
		next.set(sceneMetaAtom, meta)
		next.set(lastSavedSceneMetaAtom, meta)
		next.set(lastSavedSettingsAtom, settings)
		next.set(lastSavedAtAtom, '2026-12-21T09:12:00.000Z')
		next.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				sceneId: 'scene-1',
				publishedIsCurrent,
				savesArePrivate: true,
				live: isRenamed ? { name: 'Chair', description: '', settings } : null
			} as never
		}))
		return next
	}, [publishedIsCurrent, isRenamed])

	return (
		<Provider store={store}>
			<ModelProvider>
				<PublishStatus
					publishState={{
						sceneId: 'scene-1',
						status: isPublished ? 'published' : 'draft',
						publishedAt: isPublished ? PUBLISHED_AT : null,
						publishedAssetId: null,
						publishedAssetSizeBytes: null
					}}
					publish={{
						publish: async () => undefined,
						retry: async () => undefined,
						clearError: noop,
						paymentDue: null,
						isPublishing,
						error
					}}
					canPublish={canPublish}
					disabledReason={disabledReason}
					embed={
						isPublished
							? { sceneId: 'scene-1', projectId: 'project-1', keysApi: KEYS }
							: null
					}
					isCompact={false}
					onPublished={noop}
				/>
			</ModelProvider>
		</Provider>
	)
}

const meta = {
	title: 'Publisher/Publish status',
	component: View,
	parameters: { layout: 'padded' },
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
} satisfies Meta<typeof View>

export default meta
type Story = StoryObj<typeof meta>

export const Draft: Story = { args: { isPublished: false } }

export const Live: Story = {}

export const UnpublishedChanges: Story = { args: { isRenamed: true } }

export const PublishedBeforeTracking: Story = {
	args: { publishedIsCurrent: null }
}

export const CannotStart: Story = {
	args: {
		isRenamed: true,
		disabledReason: 'Saving. Publish once the save finishes.'
	}
}

export const Failed: Story = {
	args: {
		isRenamed: true,
		error:
			'Publishing failed. The file could not be stored. Nothing changed for visitors.'
	}
}

export const RoleCannotPublish: Story = {
	args: { isRenamed: true, canPublish: false }
}
