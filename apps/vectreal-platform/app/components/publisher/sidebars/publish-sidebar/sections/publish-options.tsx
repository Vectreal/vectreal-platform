import { Textarea } from '@shared/components/ui/textarea'
import { Toggle } from '@shared/components/ui/toggle'
import { motion } from 'framer-motion'
import { useAtom, useAtomValue } from 'jotai/react'
import { useCallback, useId, type FC } from 'react'

import {
	resolveInteractionStart,
	resolveSceneAltText,
	shouldShowFullscreenButton,
	shouldShowInfoPopover,
	shouldShowLoadingThumbnail,
	shouldUnloadWhenOffscreen
} from '../../../../../lib/domain/scene/scene-presentation'
import { sceneMetaAtom } from '../../../../../lib/stores/publisher-config-store'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { InlineNotice } from '../../../../layout-components'
import {
	LoadingThumbnailToggle,
	TAP_THUMBNAIL_REASON
} from '../../../../publishing/loading-thumbnail-toggle'
import { itemVariants } from '../../animation'
import {
	PanelCaption,
	SettingGroup,
	SidebarSection,
	SidebarSectionContent
} from '../../sidebar-section'
import { LoadSceneSetting } from './load-scene-setting'
import { ViewerLanguageSetting } from './viewer-language-setting'

interface PublishOptionsProps {
	sceneId?: string
}

/**
 * The Publish view: what visitors get with the scene. Publishing itself is
 * `PublishAction`, pinned in the sidebar's footer.
 *
 * Most used first: when the scene loads and what shows before it does, then
 * the buttons it draws, then the settings most scenes leave as they are. One
 * line each, and the one thing true of all of them said once, above them.
 */
export const PublishOptions: FC<PublishOptionsProps> = ({ sceneId }) => {
	const [presentation, setPresentation] = useAtom(presentationAtom)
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

			<SidebarSection title="Viewer">
				<SidebarSectionContent>
					<PanelCaption>
						These apply to embeds and preview links as soon as you save.
					</PanelCaption>

					<LoadSceneSetting />
					{/*
					  Beside Load, since Load decides it: on click, the thumbnail is
					  the poster, so the switch reads on and fixed, and says why, as
					  it does on scene detail.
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
						description="Opens the scene's name and description."
					/>
					<Toggle
						checked={shouldShowFullscreenButton(presentation)}
						onCheckedChange={handleToggleFullscreenButton}
						label="Full screen"
						description="Where the visitor's browser allows it."
					/>

					<SettingGroup
						label="Alt text"
						htmlFor={altTextId}
						description="What screen readers announce. Left empty, the scene's name and description."
					>
						<Textarea
							id={altTextId}
							value={presentation.altText ?? ''}
							onChange={(event) => handleAltTextChange(event.target.value)}
							placeholder={resolveSceneAltText(undefined, sceneMeta)}
							className="min-h-16 text-sm"
						/>
					</SettingGroup>
					<ViewerLanguageSetting
						presentation={presentation}
						onChange={setPresentation}
					/>
					<Toggle
						checked={shouldUnloadWhenOffscreen(presentation)}
						onCheckedChange={handleToggleUnloadWhenOffscreen}
						label="Unload when off-screen"
						description="Frees graphics memory while scrolled out of view. Off only pauses it."
					/>
				</SidebarSectionContent>
			</SidebarSection>
		</motion.div>
	)
}
