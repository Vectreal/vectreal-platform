import { Lock } from 'lucide-react'

/** Says that a project is open only to the people chosen for it. */
export function PrivateMark() {
	return (
		<span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
			<Lock aria-hidden className="size-3" />
			Private
		</span>
	)
}
