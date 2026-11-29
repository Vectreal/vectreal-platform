import { formatFileSize, pluralize } from '@shared/utils'

import { SceneAssetsSection } from './scene-assets-section'
import { SceneMetricsSection } from './scene-metrics-section'
import { SceneSurfaceDrawer } from './scene-surface-drawer'

import type { TextureThumbnailUrls } from '../../../lib/domain/dashboard/scene-texture-thumbnails'
import type { SceneDetailsSummary } from '../../../types/dashboard'

interface SceneDetailsSheetProps {
	details: SceneDetailsSummary
	/** The hosted environment map a visitor also loads, when its size is known. */
	environmentBytes: number | null
	textureUrls?: TextureThumbnailUrls
	className?: string
}

/** What the door says before it is opened. */
function describeContents(details: SceneDetailsSummary): string {
	if (details.assetCount === 0) {
		return 'No linked assets'
	}

	return `${pluralize(details.assetCount, 'asset')} · ${formatFileSize(details.storedBytes)} stored`
}

/**
 * What the scene *is*, for viewports with no room for an aside.
 *
 * The same two sections the aside renders - not copies of them. That is a
 * second host for one definition, which is what `EmbedOptionsPanel` already
 * has; two definitions with labels that drift apart is what the surface split
 * removed and what must not return.
 *
 * `headingLevel="h3"` because `DrawerTitle` is the `h2` above them here, where
 * in the aside they are the top of the page's outline.
 */
export function SceneDetailsSheet({
	details,
	environmentBytes,
	textureUrls,
	className
}: SceneDetailsSheetProps) {
	return (
		<SceneSurfaceDrawer
			label="Scene details"
			summary={describeContents(details)}
			description="What this scene weighs, and what it is made of."
			triggerClassName={className}
		>
			<SceneMetricsSection details={details} headingLevel="h3" />
			<SceneAssetsSection
				groups={details.fileGroups}
				environmentBytes={environmentBytes}
				textureUrls={textureUrls}
				headingLevel="h3"
			/>
		</SceneSurfaceDrawer>
	)
}
