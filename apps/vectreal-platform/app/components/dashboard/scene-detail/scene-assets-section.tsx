import { formatFileSize } from '@shared/utils'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronDown, Package } from 'lucide-react'
import { useMemo, useState } from 'react'

import { DetailPanelSection, EmptyState } from '../../layout-components'
import {
	buildAssetListItemProps,
	SceneAssetListItem
} from '../scene-asset-list-item'

import type { TextureThumbnailUrls } from '../../../lib/domain/dashboard/scene-texture-thumbnails'
import type {
	SceneFileGroup,
	SceneFileGroupKey
} from '../../../types/dashboard'

/** Rows shown before the list asks to be expanded. */
const COLLAPSED_LIMIT = 6

const GROUP_LABELS: Record<SceneFileGroupKey, string> = {
	live: 'Live',
	draft: 'Saved version',
	original: 'Original',
	finish: 'Studio finish'
}

interface SceneAssetsSectionProps {
	/** Every stored file, grouped by `groupSceneFiles`. */
	groups: SceneFileGroup[]
	/** The hosted environment map a visitor also loads, when its size is known. */
	environmentBytes: number | null
	/** A thumbnail URL per image asset. Never the bytes - see `buildTextureThumbnailUrls`. */
	textureUrls?: TextureThumbnailUrls
	/** `h2` in the aside, `h3` under the details sheet's own title. */
	headingLevel?: 'h2' | 'h3'
	className?: string
}

/**
 * Every file the scene stores, under what it is for: Live (what a visitor
 * loads), the saved version as it is edited, the kept original and the studio
 * finish.
 *
 * Each group heads with its own size, so the list adds up: Live's files and
 * the hosted environment map are the download size the publishing card
 * shows, and every group together is the Stored figure in Scene Metrics.
 *
 * The one list. The aside used to render the first four with an "…and N more"
 * row that opened a drawer holding the same list again.
 */
export function SceneAssetsSection({
	groups,
	environmentBytes,
	textureUrls,
	headingLevel = 'h2',
	className
}: SceneAssetsSectionProps) {
	const [expanded, setExpanded] = useState(false)
	const reduceMotion = useReducedMotion()

	const fileCount = groups.reduce(
		(count, group) => count + group.files.length,
		0
	)
	const hasMore = fileCount > COLLAPSED_LIMIT

	/*
	  Collapsed, the first rows in group order. Every group keeps its heading
	  and full size even with none of its rows left, so the list still adds up
	  to Stored before it is expanded.
	*/
	const visibleGroups = useMemo(() => {
		if (expanded || !hasMore) return groups
		let budget = COLLAPSED_LIMIT
		return groups.map((group) => {
			const files = group.files.slice(0, Math.max(budget, 0))
			budget -= files.length
			return { ...group, files }
		})
	}, [expanded, groups, hasMore])
	const GroupHeading = headingLevel === 'h2' ? 'h3' : 'h4'

	return (
		<DetailPanelSection
			title="Assets"
			headingLevel={headingLevel}
			className={className}
		>
			{fileCount === 0 ? (
				<EmptyState size="inline" icon={Package} title="No linked assets" />
			) : (
				<div className="space-y-4">
					{visibleGroups.map((group) => {
						const isLive = group.key === 'live'
						// Live heads with what a visitor downloads: its files and the map.
						const headBytes =
							isLive && environmentBytes !== null
								? group.bytes + environmentBytes
								: group.bytes
						return (
							<div key={group.key} className="space-y-2">
								<div className="text-muted-foreground text-label-xs flex items-baseline justify-between gap-2">
									<GroupHeading className="text-foreground text-sm font-medium tracking-normal">
										{GROUP_LABELS[group.key]}
									</GroupHeading>
									<span className="tabular-nums">
										{isLive && environmentBytes !== null
											? `${formatFileSize(headBytes)} download`
											: formatFileSize(headBytes)}
									</span>
								</div>
								{group.files.map((asset) => (
									<SceneAssetListItem
										key={asset.id}
										className="ds-tint-raised"
										{...buildAssetListItemProps(asset, textureUrls)}
									/>
								))}
								{isLive && environmentBytes !== null && (
									<p className="text-muted-foreground text-label-xs px-3">
										+ environment map, hosted ·{' '}
										<span className="tabular-nums">
											{formatFileSize(environmentBytes)}
										</span>
									</p>
								)}
							</div>
						)
					})}

					{hasMore && (
						<button
							type="button"
							onClick={() => setExpanded((previous) => !previous)}
							aria-expanded={expanded}
							className="text-muted-foreground hover:text-foreground flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs transition-colors duration-200"
						>
							<motion.span
								animate={{ rotate: expanded ? 180 : 0 }}
								transition={{ duration: reduceMotion ? 0 : 0.25 }}
								className="inline-flex"
							>
								<ChevronDown className="h-3.5 w-3.5" />
							</motion.span>
							{expanded
								? 'Show fewer'
								: `Show ${fileCount - COLLAPSED_LIMIT} more`}
						</button>
					)}
				</div>
			)}
		</DetailPanelSection>
	)
}
