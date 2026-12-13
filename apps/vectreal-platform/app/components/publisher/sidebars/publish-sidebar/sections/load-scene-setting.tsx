import { Toggle } from '@shared/components/ui/toggle'
import { useAtom } from 'jotai/react'

import { resolveInteractionStart } from '../../../../../lib/domain/scene/scene-presentation'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { InfoTooltip } from '../../../../info-tooltip'

/** What "Loads on click" does, in its tooltip. */
export const LOADS_ON_CLICK_INFO =
	'Visitors see the thumbnail as a poster with View in 3D, and the scene downloads only once they click.'

/**
 * When a published scene loads: as the page does, or only once a visitor
 * clicks its poster (stored as `interactionStart: 'tap'`).
 *
 * In the Publish view, not the Interaction tool where it started as "Start
 * moving": it decides what a page downloads and when, which is a delivery
 * choice, not a way of moving the scene. One switch, like the rows below it:
 * off is the default, loading with the page.
 */
export const LoadSceneSetting = () => {
	const [presentation, setPresentation] = useAtom(presentationAtom)

	return (
		<Toggle
			label="Loads on click"
			info={
				<InfoTooltip
					label="About Loads on click"
					content={LOADS_ON_CLICK_INFO}
					className="size-3.5"
				/>
			}
			checked={resolveInteractionStart(presentation) === 'tap'}
			/*
			  Off is written as 'immediate', not removed. A presentation holding
			  only 'tap' would empty out, an empty presentation saves as no
			  change to the stored column, and the scene would go on loading on
			  click.
			*/
			onCheckedChange={(onClick) =>
				setPresentation((previous) => ({
					...previous,
					interactionStart: onClick ? 'tap' : 'immediate'
				}))
			}
		/>
	)
}
