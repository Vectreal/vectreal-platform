import { Button } from '@shared/components/ui/button'
import { CloudOff, RotateCw } from 'lucide-react'
import { useRef } from 'react'

import { DetailPanelSection } from '../../../../layout-components'
import { useFocusAfter } from '../../../../publishing/use-focus-after'
import { PanelCaption } from '../../sidebar-section'

import type { ScenePublishRights } from '../../../../../lib/domain/dashboard/scene-detail-capabilities'
import type { Unpublish } from '../../../../publishing/use-unpublish'
import type { FC } from 'react'

export interface PublicationSectionProps {
	rights: ScenePublishRights
	/** Builds the model file again and publishes it. */
	onPublishAgain: () => Promise<void>
	/** Changes wait or are unsaved, and it publishes them with the file. */
	hasChanges: boolean
	/** Why publishing cannot start right now. */
	disabledReason?: string
	/** A publish runs, so another may not start. */
	isPublishing: boolean
	unpublish: Unpublish
}

/**
 * The two things rarely done to a live scene, last in Publish settings: build
 * its file again on purpose, and take it off the web.
 */
export const PublicationSection: FC<PublicationSectionProps> = ({
	rights: { canPublish, canUnpublish },
	onPublishAgain,
	hasChanges,
	disabledReason,
	isPublishing,
	unpublish
}) => {
	const buttonRef = useRef<HTMLButtonElement>(null)
	const focusAgain = useFocusAfter(() => buttonRef.current)
	return (
		<DetailPanelSection
			title="Publication"
			headingLevel="h4"
			collapsible={{
				value: 'publication',
				hint: [canPublish && 'Publish again', canUnpublish && 'Unpublish']
					.filter(Boolean)
					.join(', ')
			}}
			contentClassName="space-y-4"
		>
			{canPublish && (
				<div className="space-y-2">
					<Button
						type="button"
						variant="outline"
						className="w-full"
						disabled={isPublishing || Boolean(disabledReason)}
						ref={buttonRef}
						onClick={() => void onPublishAgain().then(focusAgain)}
					>
						<RotateCw />
						Publish again
					</Button>
					<PanelCaption>
						{disabledReason ??
							(hasChanges
								? 'Rebuilds the file visitors load, and publishes your latest changes with it.'
								: "Rebuilds the file visitors load, for example when a studio finish didn't draw.")}
					</PanelCaption>
				</div>
			)}
			{canUnpublish && (
				<div className="space-y-2">
					<Button
						type="button"
						variant="outline"
						className="w-full"
						disabled={unpublish.isDisabled}
						onClick={unpublish.ask}
					>
						<CloudOff />
						Unpublish
					</Button>
					<PanelCaption>
						Takes the scene off every site. The scene and its settings stay.
					</PanelCaption>
				</div>
			)}
		</DetailPanelSection>
	)
}
