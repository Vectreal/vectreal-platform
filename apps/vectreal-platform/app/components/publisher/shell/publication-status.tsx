import { cn } from '@shared/utils'

import { PUBLICATION_LABELS } from '../../../lib/domain/scene/publication-status'
import { SCENE_STATUS_DOT } from '../../dashboard/scene-status'
import { usePublicationState } from '../optimization/use-publication-state'

import type { FC } from 'react'

interface PublicationStatusProps {
	isPublished: boolean
	className?: string
}

/**
 * The open scene's publication, in one word pair for every place in the shell
 * that says it. The dot answers whether visitors can see the scene, so it
 * stays the live one while changes wait: they still see the last version.
 *
 * Only a change the server or this tab can name is called one; a publish it
 * cannot match stays "Live". The publish panel says the same three words.
 */
export const PublicationStatus: FC<PublicationStatusProps> = ({
	isPublished,
	className
}) => {
	const publication = usePublicationState()
	const label =
		PUBLICATION_LABELS[
			!isPublished ? 'draft' : publication === 'changed' ? 'changed' : 'live'
		]

	return (
		<span
			className={cn(
				'text-muted-foreground flex items-center gap-1.5',
				className
			)}
		>
			<span
				aria-hidden
				className={cn(
					'size-1.5 shrink-0 rounded-full',
					SCENE_STATUS_DOT[isPublished ? 'published' : 'draft']
				)}
			/>
			{label}
		</span>
	)
}
