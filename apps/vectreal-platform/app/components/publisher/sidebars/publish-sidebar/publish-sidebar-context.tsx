import {
	createContext,
	type FC,
	type PropsWithChildren,
	useContext
} from 'react'

import { type PublishSidebarViewModel } from './publish-sidebar-view-model'

import type { SaveAvailabilityState } from '../../../../lib/domain/scene'
import type { SaveSceneFn } from '../../../../types/publisher-scene'
import type { PublishSceneController } from './sections/use-publish-scene'

export interface PublishSidebarContextValue {
	sceneId?: string
	projectId?: string
	userId?: string
	onRequireAuth?: () => Promise<void> | void
	saveSceneSettings: SaveSceneFn
	/** The publisher's one publish run, owned by the shell. */
	publish: PublishSceneController
	saveAvailability: SaveAvailabilityState
	viewModel: PublishSidebarViewModel
	/** Opens the optimization drawer, from the size group's Optimize row. */
	onOpenOptimizationDrawer: () => void
}

const PublishSidebarContext = createContext<PublishSidebarContextValue | null>(
	null
)

interface PublishSidebarProviderProps extends PropsWithChildren {
	value: PublishSidebarContextValue
}

export const PublishSidebarProvider: FC<PublishSidebarProviderProps> = ({
	value,
	children
}) => (
	<PublishSidebarContext.Provider value={value}>
		{children}
	</PublishSidebarContext.Provider>
)

export const usePublishSidebarContext = (): PublishSidebarContextValue => {
	const context = useContext(PublishSidebarContext)

	if (!context) {
		throw new Error(
			'usePublishSidebarContext must be used within a PublishSidebarProvider'
		)
	}

	return context
}
