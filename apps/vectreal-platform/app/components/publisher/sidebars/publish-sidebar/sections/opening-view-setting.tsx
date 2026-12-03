import { Button } from '@shared/components/ui/button'
import { Camera, Loader2 } from 'lucide-react'

import { useOpeningViewCapture } from '../../../shell/use-opening-view'

import type { FC } from 'react'

/**
 * Sets the frame the scene opens on, which is also its thumbnail: the
 * placeholder shown while the scene loads. The thumbnail itself is the
 * panel's header, the publish card, right above this.
 */
export const OpeningViewSetting: FC = () => {
	const { setOpeningView, isCapturing } = useOpeningViewCapture()

	return (
		<div className="space-y-3">
			<Button
				type="button"
				variant="secondary"
				size="sm"
				className="w-full"
				disabled={isCapturing}
				onClick={() => void setOpeningView()}
			>
				{isCapturing ? (
					<Loader2 className="h-3.5 w-3.5 animate-spin" />
				) : (
					<Camera className="h-3.5 w-3.5" />
				)}
				Set opening view to current camera
			</Button>

			<p className="text-muted-foreground text-xs leading-relaxed">
				Sets both the thumbnail and the camera the scene opens on, so the
				placeholder shown while loading matches the first frame viewers see.
			</p>
		</div>
	)
}
