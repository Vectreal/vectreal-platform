import { Accordion } from '@shared/components/ui/accordion'
import { Textarea } from '@shared/components/ui/textarea'
import { Toggle } from '@shared/components/ui/toggle'
import { motion } from 'framer-motion'
import { useAtom, useAtomValue } from 'jotai/react'
import { useCallback, useId, type FC } from 'react'

import {
	describeViewerPresentation,
	resolveInteractionStart,
	resolveSceneAltText,
	shouldShowFullscreenButton,
	shouldShowInfoPopover,
	shouldShowLoadingThumbnail,
	shouldUnloadWhenOffscreen
} from '../../../../../lib/domain/scene/scene-presentation'
import { sceneMetaAtom } from '../../../../../lib/stores/publisher-config-store'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { EmbedAccessSection } from '../../../../embed/embed-access-section'
import { EmbedCodeSection } from '../../../../embed/embed-code-section'
import { useEmbedApiKeys } from '../../../../embed/use-embed-api-keys'
import { InfoTooltip } from '../../../../info-tooltip'
import { DetailPanelSection, InlineNotice } from '../../../../layout-components'
import {
	LoadingThumbnailToggle,
	TAP_THUMBNAIL_REASON
} from '../../../../publishing/loading-thumbnail-toggle'
import { useCompressesTexturesForGpu } from '../../../optimization/use-publish-size-projection'
import { itemVariants } from '../../animation'
import { PanelCaption } from '../../sidebar-section'
import { GPU_TEXTURES_LABEL, GpuTexturesToggle } from '../gpu-textures-toggle'
import { LoadSceneSetting } from './load-scene-setting'
import { ViewerLanguageSetting } from './viewer-language-setting'

interface PublishOptionsProps {
	sceneId?: string
	projectId?: string
	/** Access and Embed code are about a live scene, so they wait for one. */
	isPublished: boolean
}

/**
 * The Publish view, opened from the footer island: what visitors get with the
 * scene, as accordion items closed to a one-line hint. Publishing itself is
 * `PublishAction`, in that island.
 *
 * Viewer first, most used first inside it: when the scene loads and what
 * shows before it does, then the buttons it draws, then the settings most
 * scenes leave as they are. Then Access and Embed code once the scene is
 * live, and Advanced last, for the one technical choice.
 *
 * The items are the headings a reader sees, directly under the back link, so
 * the levels read back link, items, labels. The view's own title, "Publish
 * settings", is there for screen readers and focus only, which is why the
 * items sit at `h4`.
 */
export const PublishOptions: FC<PublishOptionsProps> = ({
	sceneId,
	projectId,
	isPublished
}) => {
	const [presentation, setPresentation] = useAtom(presentationAtom)
	const compressesTexturesForGpu = useCompressesTexturesForGpu()
	const sceneMeta = useAtomValue(sceneMetaAtom)
	const altTextId = useId()

	const handleToggleInfoPopover = useCallback(
		(showInfoPopover: boolean) => {
			setPresentation((previous) => ({ ...previous, showInfoPopover }))
		},
		[setPresentation]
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

			<Accordion type="multiple" className="space-y-3">
				<DetailPanelSection
					title="Viewer"
					headingLevel="h4"
					collapsible={{
						value: 'viewer',
						hint: describeViewerPresentation(presentation)
					}}
					contentClassName="space-y-3"
				>
					<PanelCaption>
						These apply to embeds and preview links as soon as you save.
					</PanelCaption>

					<LoadSceneSetting />
					{/*
					  Under Loads on click, since that decides it: on click, the
					  thumbnail is the poster, so the switch reads on and fixed, and
					  its tooltip says why.
					*/}
					<LoadingThumbnailToggle
						checked={
							resolveInteractionStart(presentation) === 'tap' ||
							shouldShowLoadingThumbnail(presentation)
						}
						onCheckedChange={handleToggleLoadingThumbnail}
						unavailableReason={
							resolveInteractionStart(presentation) === 'tap'
								? TAP_THUMBNAIL_REASON
								: undefined
						}
					/>

					<Toggle
						checked={shouldShowInfoPopover(presentation)}
						onCheckedChange={handleToggleInfoPopover}
						label="Info button"
						info={
							<InfoTooltip
								label="About Info button"
								content="A button that opens the scene's name and description."
								className="size-3.5"
							/>
						}
					/>
					<Toggle
						checked={shouldShowFullscreenButton(presentation)}
						onCheckedChange={handleToggleFullscreenButton}
						label="Full screen"
						info={
							<InfoTooltip
								label="About Full screen"
								content="A button that fills the screen, where the visitor's browser allows it."
								className="size-3.5"
							/>
						}
					/>

					<div className="space-y-2">
						<div className="flex items-center gap-1.5">
							<label htmlFor={altTextId} className="text-sm font-medium">
								Alt text
							</label>
							<InfoTooltip
								label="About Alt text"
								content="What screen readers announce. Left empty, the scene's name and description."
								className="size-3.5"
							/>
						</div>
						<Textarea
							id={altTextId}
							value={presentation.altText ?? ''}
							onChange={(event) => handleAltTextChange(event.target.value)}
							placeholder={resolveSceneAltText(undefined, sceneMeta)}
							className="min-h-16 text-sm"
						/>
					</div>
					<ViewerLanguageSetting
						presentation={presentation}
						onChange={setPresentation}
					/>
					<Toggle
						checked={shouldUnloadWhenOffscreen(presentation)}
						onCheckedChange={handleToggleUnloadWhenOffscreen}
						label="Unload when off-screen"
						info={
							<InfoTooltip
								label="About Unload when off-screen"
								content="Frees graphics memory while scrolled out of view. Off only pauses it."
								className="size-3.5"
							/>
						}
					/>
				</DetailPanelSection>

				{isPublished && sceneId && projectId && (
					<EmbedItems sceneId={sceneId} projectId={projectId} />
				)}

				<DetailPanelSection
					title="Advanced"
					headingLevel="h4"
					collapsible={{
						value: 'advanced',
						hint: `${GPU_TEXTURES_LABEL} · ${compressesTexturesForGpu ? 'On' : 'Off'}`
					}}
				>
					<GpuTexturesToggle />
				</DetailPanelSection>
			</Accordion>
		</motion.div>
	)
}

/**
 * Access and Embed code over one read of the project's keys, so each closed
 * item's hint knows what is inside without opening it. Its own component so
 * the keys are read only once the scene is live.
 */
const EmbedItems: FC<{ sceneId: string; projectId: string }> = ({
	sceneId,
	projectId
}) => {
	const keysApi = useEmbedApiKeys({ projectId, enabled: true })

	return (
		<>
			<EmbedAccessSection
				projectId={projectId}
				keysApi={keysApi}
				collapsible={{ value: 'access' }}
			/>
			<EmbedCodeSection
				sceneId={sceneId}
				projectId={projectId}
				keysApi={keysApi}
				collapsible={{ value: 'embed-code' }}
			/>
		</>
	)
}
