import { cn } from '@shared/utils'

import { EMBED_COPY } from '../../lib/domain/embed/embed-snippet'
import { InlineNotice } from '../layout-components'
import { EmbedAccessSection } from './embed-access-section'
import { EmbedCodeSection } from './embed-code-section'
import { useEmbedApiKeys } from './use-embed-api-keys'

import type { FC } from 'react'

interface EmbedOptionsPanelProps {
	sceneId?: string
	projectId?: string
	className?: string
}

/**
 * Everything needed to put a published scene on someone else's site, as two
 * sections reading one set of keys: Access, the domains allowed to load it,
 * and Embed Code, the key and the snippet you take away.
 *
 * The two are separate components so a host can place them apart. This
 * panel is the pair, for a host that shows them together.
 *
 * `headingLevel="h4"` because that is the rung both hosts leave open. The
 * dashboard drawer nests it under `h3 Publishing`, in a wrapper left
 * deliberately untitled so these land directly beneath it.
 *
 * No width or height fields. Both land in the snippet's inline `style`, which
 * is on screen and editable in the code being handed over, so a field would be
 * a second place to make the same edit.
 */
export const EmbedOptionsPanel: FC<EmbedOptionsPanelProps> = ({
	sceneId,
	projectId,
	className
}) => {
	const keysApi = useEmbedApiKeys({
		projectId,
		enabled: Boolean(sceneId && projectId)
	})

	return (
		<div className={cn('space-y-4', className)}>
			{sceneId && projectId ? (
				<>
					<EmbedAccessSection projectId={projectId} keysApi={keysApi} />
					<EmbedCodeSection
						sceneId={sceneId}
						projectId={projectId}
						keysApi={keysApi}
					/>
				</>
			) : (
				<InlineNotice>{EMBED_COPY.unavailableUntilSaved}</InlineNotice>
			)}
		</div>
	)
}
