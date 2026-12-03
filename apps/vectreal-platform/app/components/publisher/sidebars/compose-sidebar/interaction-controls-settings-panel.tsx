import { Button } from '@shared/components/ui/button'
import { Toggle } from '@shared/components/ui/toggle'
import { useAtom } from 'jotai/react'
import { Eye, Focus, RotateCw } from 'lucide-react'
import { memo, useCallback, useState } from 'react'

import { shouldShowInteractionHint } from '../../../../lib/domain/scene/scene-presentation'
import {
	controlsAtom,
	presentationAtom
} from '../../../../lib/stores/scene-settings-store'
import { PREVIEW_TOGGLE_ID } from '../../shell/tool-bar'
import { usePreviewToggle } from '../../shell/use-preview-toggle'
import { DrillDown, DrillDownView } from '../drill-down'
import { SidebarSection } from '../sidebar-section'

const InteractionControlsSettingsPanel = memo(() => {
	const [controls, setControls] = useAtom(controlsAtom)
	const { enterPreview } = usePreviewToggle()
	const [presentation, setPresentation] = useAtom(presentationAtom)
	const [path, setPath] = useState<string[]>([])

	const setControl = useCallback(
		(key: string, value: boolean | number) => {
			setControls((prev) => ({ ...prev, [key]: value }))
		},
		[setControls]
	)

	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="Interaction">
			<DrillDownView
				id="root"
				caption="These settings apply to visitors and in Preview. The editor always moves freely. Feel, transitions and each camera's limits are in the Camera tool."
			>
				<SidebarSection title="Moving">
					<div className="grid grid-cols-2 gap-2">
						<Toggle
							layout="tile"
							label="Auto rotate"
							icon={<RotateCw />}
							checked={!!controls.autoRotate}
							onCheckedChange={(enabled) => setControl('autoRotate', enabled)}
						/>
						<Toggle
							layout="tile"
							label="Double-click focus"
							icon={<Focus />}
							checked={!!controls.focusOnDoubleClick}
							onCheckedChange={(enabled) =>
								setControl('focusOnDoubleClick', enabled)
							}
						/>
					</div>
				</SidebarSection>

				<SidebarSection title="Starting">
					<Toggle
						checked={shouldShowInteractionHint(presentation)}
						onCheckedChange={(showInteractionHint) =>
							setPresentation((previous) => ({
								...previous,
								showInteractionHint
							}))
						}
						label="Show how to interact"
						description="Tells visitors how to move the scene, briefly, when it first appears. Applies to embeds and preview links as soon as you save."
					/>
				</SidebarSection>

				<Button
					variant="secondary"
					className="w-full"
					onClick={async () => {
						await enterPreview()
						// Preview closes this panel with the button in it; focus goes to
						// the toggle that leaves preview again.
						requestAnimationFrame(() =>
							document.getElementById(PREVIEW_TOGGLE_ID)?.focus()
						)
					}}
				>
					<Eye className="size-4" />
					Try in Preview
				</Button>
			</DrillDownView>
		</DrillDown>
	)
})

InteractionControlsSettingsPanel.displayName =
	'InteractionControlsSettingsPanel'

export default InteractionControlsSettingsPanel
