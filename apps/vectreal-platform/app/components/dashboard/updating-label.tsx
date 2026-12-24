import { LoadingSpinner } from '@shared/components/ui/loading-spinner'

/** Marks the row or card a running change belongs to. */
export const UpdatingLabel = () => (
	<span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
		<LoadingSpinner className="size-3" />
		Updating
	</span>
)
