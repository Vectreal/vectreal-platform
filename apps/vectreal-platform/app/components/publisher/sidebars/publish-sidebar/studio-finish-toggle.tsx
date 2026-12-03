import { Toggle } from '@shared/components/ui/toggle'
import { useAtom } from 'jotai/react'

import { lightingAtom } from '../../../../lib/stores/scene-settings-store'
import { InfoTooltip } from '../../../info-tooltip'
import {
	finishAddition,
	withFinish,
	withoutFinish
} from '../compose-sidebar/lighting-settings/lighting-edits'
import {
	useCurrentPreview,
	usePublishExport
} from '../compose-sidebar/lighting-settings/use-bake-preview'
import { useStudioFinishPlan } from '../compose-sidebar/lighting-settings/use-studio-finish-plan'

/**
 * What the studio finish costs, said where it is chosen: in seconds on this
 * device once a preview has drawn it, as a range before.
 */
export function studioFinishCost(drawnInMs: number | undefined): string {
	const time =
		drawnInMs === undefined
			? 'Adds a few seconds to publishing, longer on phones,'
			: `Adds about ${Math.max(1, Math.round(drawnInMs / 1000))} s to publishing on this device,`
	return `${time} and about 10% to the download.`
}

/**
 * Whether publishing draws the studio finish into the model, in the Publish
 * view's Viewer settings, so the choice and its cost sit where publishing
 * happens. It writes the lighting the Lighting tool's "Add studio finish"
 * writes, so the two always agree; that tool keeps the finish's parts, its
 * preview and its report.
 */
export function StudioFinishToggle() {
	const [lighting, setLighting] = useAtom(lightingAtom)
	const plan = useStudioFinishPlan()
	// What publish will bake, not what the lighting asks for: a part the model
	// cannot take is never drawn, so it must not read as on.
	const { bakesAnything } = usePublishExport()
	const preview = useCurrentPreview()
	const addition = finishAddition(lighting, plan)
	// Off, with nothing in the model a bake could take, the switch would do
	// nothing: it says so instead.
	const unavailable = !bakesAnything && !addition.depth && !addition.lights

	return (
		<Toggle
			checked={bakesAnything}
			disabled={unavailable}
			onCheckedChange={(on) =>
				setLighting((previous) =>
					on
						? withFinish(previous, finishAddition(previous, plan))
						: withoutFinish(previous)
				)
			}
			label="Studio finish"
			info={
				<InfoTooltip
					label="About Studio finish"
					content="Soft shadows and depth drawn into the model when you publish. Lighting › Studio finish previews it and sets its parts."
					className="size-3.5"
				/>
			}
			description={
				unavailable
					? 'Nothing in this model can take it.'
					: studioFinishCost(preview?.durationMs)
			}
		/>
	)
}
