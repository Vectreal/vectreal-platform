import { createStore, Provider } from 'jotai'
import { useMemo } from 'react'

import { PublisherViewerCaptureProvider } from '../../../publisher-viewer-capture-context'
import { PublishOptions } from './publish-options'

import type { Meta, StoryObj } from '@storybook/react-vite'

/**
 * The Publish view's settings for a scene not yet live: Viewer and Advanced,
 * closed to their one-line hints. Open Viewer for its setting rows, each a
 * label, an info tooltip and its control.
 */
function View() {
	const store = useMemo(() => createStore(), [])
	return (
		<Provider store={store}>
			{/* What visitors see moves the stage through the viewer it captures. */}
			<PublisherViewerCaptureProvider>
				<PublishOptions sceneId="scene-1" isPublished={false} />
			</PublisherViewerCaptureProvider>
		</Provider>
	)
}

const meta = {
	title: 'Publisher/Publish view',
	component: View,
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<div className="shell-panel w-[21rem] p-4">
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof View>

export default meta
type Story = StoryObj<typeof meta>

export const Draft: Story = {}
