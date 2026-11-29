import { Button } from '@shared/components/ui/button'
import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router'

import {
	describeViewerPresentation,
	resolveInteractionStart
} from '../../../lib/domain/scene/scene-presentation'
import { DetailPanelSection } from '../../layout-components'

import type { ScenePresentationSettings } from '@vctrl/core'
import type { FC } from 'react'

interface SceneViewerSummaryProps {
	/** Null when the scene's settings could not be read. */
	presentation: ScenePresentationSettings | null
	/** The scene's saved thumbnail, the poster of a scene that loads on click. */
	thumbnailUrl: string | null
	publisherPath: string
}

/**
 * How the published viewer behaves, read here and changed in the Publisher.
 *
 * Scene detail had one of the Viewer settings, the loading thumbnail, as a
 * switch of its own, while the Publisher had all of them: a second editor
 * for a seventh of the same thing. The Publisher sets how the scene looks
 * and ships; this page says what visitors get, and links there to change it.
 */
export const SceneViewerSummary: FC<SceneViewerSummaryProps> = ({
	presentation,
	thumbnailUrl,
	publisherPath
}) => {
	const loadsOnClick = resolveInteractionStart(presentation) === 'tap'

	return (
		<DetailPanelSection
			title="Viewer"
			action={
				<Button
					variant="ghost"
					size="sm"
					asChild
					className="text-muted-foreground hover:text-foreground text-xs"
				>
					<Link viewTransition to={publisherPath}>
						Edit in Publisher
						<ExternalLink />
					</Link>
				</Button>
			}
		>
			<p className="text-muted-foreground text-sm">
				{presentation === null
					? "The viewer's settings couldn't be loaded."
					: describeViewerPresentation(
							// Without a saved thumbnail there is none to show while loading.
							thumbnailUrl
								? presentation
								: { ...presentation, showLoadingThumbnail: false }
						)}
			</p>

			{/*
			  The poster is the one thing a visitor sees of a scene that loads on
			  click until they ask for it, so it is shown, not described.
			*/}
			{presentation !== null && loadsOnClick && thumbnailUrl && (
				<figure className="space-y-2">
					<ProgressiveImage
						src={thumbnailUrl}
						alt="The scene's thumbnail, shown as its poster"
						fit="contain"
						className="shell-nested aspect-video w-full rounded-xl"
					/>
					<figcaption className="text-muted-foreground text-xs">
						Visitors see this until they click.
					</figcaption>
				</figure>
			)}
		</DetailPanelSection>
	)
}
