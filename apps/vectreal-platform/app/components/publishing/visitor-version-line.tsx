import { formatShortDateTime } from '../../constants/limit-format'

import type { FC } from 'react'

/** When something was published, for a sentence or a status. */
export const PublishedAt: FC<{ value: string | null }> = ({ value }) =>
	value ? (
		// The server renders it in its own time zone, the browser in the reader's.
		<time dateTime={value} suppressHydrationWarning>
			{formatShortDateTime(value)}
		</time>
	) : (
		'the last publish'
	)

interface VisitorVersionLineProps {
	state: 'changed' | 'unsure'
	savesArePrivate: boolean
	visitorsVersionDate: string | null
}

/** What visitors see while the live scene is not, or may not be, the saved one. */
export const VisitorVersionLine: FC<VisitorVersionLineProps> = ({
	state,
	savesArePrivate,
	visitorsVersionDate
}) =>
	state === 'unsure' ? (
		"Saved again since. We can't tell if the model changed."
	) : (
		<>
			{/* While saves go live, only the model waits for a publish. */}
			Visitors still see the {savesArePrivate ? 'version' : 'model'} from{' '}
			<PublishedAt value={visitorsVersionDate} />.
		</>
	)
