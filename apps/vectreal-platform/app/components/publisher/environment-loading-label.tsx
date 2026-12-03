import { useDelayedVisible } from '@shared/components/ui/load-progress'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'

/**
 * Says the stage is still lit by the earlier environment map while the one
 * just picked downloads. The scene stays on screen meanwhile, so this is all
 * that tells the author the new map is on its way. Shown after the same short
 * delay as every loader, so a map already loaded swaps in without a flash.
 */
export function EnvironmentLoadingLabel() {
	const visible = useDelayedVisible()
	if (!visible) return null
	return (
		<p
			role="status"
			className="ds-overlay flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
		>
			<span aria-hidden>
				<LoadingSpinner className="size-3" />
			</span>
			Loading environment
		</p>
	)
}
