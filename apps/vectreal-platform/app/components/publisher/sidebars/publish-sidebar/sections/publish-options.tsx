import { Button } from '@shared/components/ui/button'
import { Textarea } from '@shared/components/ui/textarea'
import { Toggle } from '@shared/components/ui/toggle'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { motion } from 'framer-motion'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { Sparkles } from 'lucide-react'
import { useCallback, useId, type FC } from 'react'

import { originalPreset } from '../../../../../constants/optimizations'
import { optimizationsMatch } from '../../../../../lib/domain/scene/client/optimization-inference'
import {
	resolveInteractionStart,
	resolveSceneAltText,
	shouldShowFullscreenButton,
	shouldShowInfoPopover,
	shouldUnloadWhenOffscreen,
	withCompressTexturesForGpu,
	shouldShowLoadingThumbnail
} from '../../../../../lib/domain/scene/scene-presentation'
import {
	processAtom,
	sceneMetaAtom
} from '../../../../../lib/stores/publisher-config-store'
import { documentOptimizationsAtom } from '../../../../../lib/stores/scene-optimization-store'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { InlineNotice } from '../../../../layout-components'
import {
	LoadingThumbnailToggle,
	TAP_THUMBNAIL_REASON
} from '../../../../publishing/loading-thumbnail-toggle'
import { useCompressesTexturesForGpu } from '../../../optimization/use-publish-size-projection'
import { itemVariants } from '../../animation'
import { usePublishExport } from '../../compose-sidebar/lighting-settings/use-bake-preview'
import {
	SettingGroup,
	SidebarSection,
	SidebarSectionContent
} from '../../sidebar-section'
import { ViewerLanguageSetting } from './viewer-language-setting'

interface PublishOptionsProps {
	sceneId?: string
}

/**
 * The Publish view: what visitors get with the scene. Publishing itself is
 * `PublishAction`, pinned in the sidebar's footer.
 */
export const PublishOptions: FC<PublishOptionsProps> = ({ sceneId }) => {
	const { optimizer } = useModelContext(true)
	// The settings the document was derived from decide the publish-time
	// Draco repack, not edits in the panel that were never applied.
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const setProcessState = useSetAtom(processAtom)
	const [presentation, setPresentation] = useAtom(presentationAtom)
	const sceneMeta = useAtomValue(sceneMetaAtom)
	const altTextId = useId()
	const publishExport = usePublishExport()
	const isOriginalPreset = optimizationsMatch(optimizations, originalPreset)
	const compressTextures = useCompressesTexturesForGpu()
	const canPublish = Boolean(optimizer?.isReady)

	const handleToggleInfoPopover = useCallback(
		(showInfoPopover: boolean) => {
			setPresentation((previous) => ({ ...previous, showInfoPopover }))
		},
		[setPresentation]
	)

	const handleToggleTextureCompression = useCallback(
		(compressTexturesForGpu: boolean) => {
			setPresentation((previous) =>
				withCompressTexturesForGpu(previous, compressTexturesForGpu, {
					isOriginalPreset
				})
			)
		},
		[setPresentation, isOriginalPreset]
	)

	const handleToggleFullscreenButton = useCallback(
		(showFullscreenButton: boolean) => {
			setPresentation((previous) => ({ ...previous, showFullscreenButton }))
		},
		[setPresentation]
	)

	const handleToggleUnloadWhenOffscreen = useCallback(
		(unloadWhenOffscreen: boolean) => {
			setPresentation((previous) => ({ ...previous, unloadWhenOffscreen }))
		},
		[setPresentation]
	)

	const handleAltTextChange = useCallback(
		(altText: string) => {
			// Cleared, the field goes, so emptying it leaves the scene as saved.
			setPresentation(({ altText: _previous, ...rest }) =>
				altText ? { ...rest, altText } : rest
			)
		},
		[setPresentation]
	)

	const handleToggleLoadingThumbnail = useCallback(
		(showLoadingThumbnail: boolean) => {
			setPresentation((previous) => ({ ...previous, showLoadingThumbnail }))
		},
		[setPresentation]
	)

	return (
		<motion.div variants={itemVariants} className="space-y-3 pb-4">
			{!sceneId && (
				<InlineNotice>
					First publish will save and assign a scene ID automatically.
				</InlineNotice>
			)}

			<SidebarSection title="Viewer">
				<SidebarSectionContent>
					<Toggle
						checked={shouldShowInfoPopover(presentation)}
						onCheckedChange={handleToggleInfoPopover}
						label="Show scene info"
						description="Adds an info button to the viewer, opening this scene's name and description. Applies to embeds and preview links as soon as you save."
					/>
					<ViewerLanguageSetting
						presentation={presentation}
						onChange={setPresentation}
					/>
					<Toggle
						checked={shouldShowFullscreenButton(presentation)}
						onCheckedChange={handleToggleFullscreenButton}
						label="Full screen button"
						description="Adds a button that shows the scene full screen, where the visitor's browser allows it. Applies to embeds and preview links as soon as you save."
					/>
					<Toggle
						checked={shouldUnloadWhenOffscreen(presentation)}
						onCheckedChange={handleToggleUnloadWhenOffscreen}
						label="Unload when off-screen"
						description="Frees the visitor's graphics memory while the scene is scrolled out of view. Off keeps it loaded and only pauses it, for a page that scrolls back to it often. Applies to embeds and preview links as soon as you save."
					/>
					<LoadingThumbnailToggle
						checked={
							// On, and fixed, on a scene that loads on click: its poster is it.
							resolveInteractionStart(presentation) === 'tap' ||
							shouldShowLoadingThumbnail(presentation)
						}
						onCheckedChange={handleToggleLoadingThumbnail}
						appliesOn="save"
						unavailableReason={
							resolveInteractionStart(presentation) === 'tap'
								? TAP_THUMBNAIL_REASON
								: undefined
						}
					/>
					<SettingGroup
						label="Alt text"
						htmlFor={altTextId}
						description="What a screen reader announces for the viewer. Left empty, it reads the scene's name and description. Applies to embeds and preview links as soon as you save."
					>
						<Textarea
							id={altTextId}
							value={presentation.altText ?? ''}
							onChange={(event) => handleAltTextChange(event.target.value)}
							placeholder={resolveSceneAltText(undefined, sceneMeta)}
							className="min-h-16 text-sm"
						/>
					</SettingGroup>
				</SidebarSectionContent>
			</SidebarSection>

			<SidebarSection title="Published file">
				<SidebarSectionContent>
					<Toggle
						checked={compressTextures}
						onCheckedChange={handleToggleTextureCompression}
						label="GPU-compressed textures"
						description="Keeps textures compressed on the GPU, so the scene appears sooner and uses less memory, most of all on phones. Publishing takes longer. Off by default on the Original preset."
					/>
					{/* Its payoff shows only once it is on, so it is offered where publishing is decided. */}
					{canPublish && !publishExport.asksAnything && (
						<div className="space-y-2">
							<p className="text-muted-foreground text-xs">
								A studio finish draws soft shadows and depth into the model, so
								every view shows them at no cost.
							</p>
							<Button
								variant="outline"
								size="sm"
								onClick={() =>
									setProcessState((prev) => ({
										...prev,
										mode: 'compose',
										activeComposeTool: 'lighting',
										showSidebar: true,
										showPublishPanel: false
									}))
								}
							>
								<Sparkles aria-hidden />
								Add studio finish
							</Button>
						</div>
					)}
				</SidebarSectionContent>
			</SidebarSection>
		</motion.div>
	)
}
