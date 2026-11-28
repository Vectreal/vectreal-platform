import { cn } from '@shared/utils'
import { ViewerPoster } from '@vctrl/viewer/poster'
import { useState } from 'react'

import { useAppColorScheme } from '../../../hooks/use-app-color-scheme'
import { PUBLISHER_LAYER } from './shell-layout'

import type { ScenePresentationSettings } from '@vctrl/core'

interface PreviewPosterProps {
	/** The scene's saved thumbnail, the image visitors see. */
	thumbnailUrl?: string | null
	presentation: ScenePresentationSettings
	label?: string
}

/**
 * The poster a scene set to load on click shows visitors, drawn over the
 * Preview so the author sees the same first moment. The model is already
 * loaded underneath, so a click only takes the poster away.
 *
 * Mounted only while Preview shows such a scene, so leaving Preview and
 * entering it again shows the poster again.
 */
export const PreviewPoster = ({
	thumbnailUrl,
	presentation,
	label
}: PreviewPosterProps) => {
	const [dismissed, setDismissed] = useState(false)
	const theme = useAppColorScheme()
	if (dismissed) return null

	return (
		<div className={cn('absolute inset-0', PUBLISHER_LAYER.previewPoster)}>
			<ViewerPoster
				thumbnail={thumbnailUrl ?? undefined}
				label={label}
				locale={presentation.locale}
				theme={theme}
				onActivate={() => setDismissed(true)}
			/>
		</div>
	)
}
