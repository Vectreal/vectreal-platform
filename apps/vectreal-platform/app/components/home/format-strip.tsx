import { cn } from '@shared/utils'
import { IMPORTABLE_FORMAT_IDS, modelFormat } from '@vctrl/core/model-formats'
import { Link } from 'react-router'

import {
	CONVERT_INDEX_PATH,
	CONVERT_PAIRS,
	convertPairPath
} from '../../lib/convert/convert-pairs'
import { ArrowLink } from './arrow-link'
import styles from './format-strip.module.css'

const COPY = {
	heading: 'Convert 3D files online for free',
	lead: "They run in your browser, so your file is never uploaded, and you don't need an account.",
	all: 'All converters'
} as const

/*
  Every format the loader reads, from the format table, so the strip cannot
  name one it does not read or leave one out. Each links to the first converter
  that reads it, which gives the row a job beyond listing.
*/
const FORMATS = IMPORTABLE_FORMAT_IDS.map((id) => {
	const pair = CONVERT_PAIRS.find((one) => one.from === id)
	return {
		id,
		label: modelFormat(id).label,
		to: pair ? convertPairPath(pair) : CONVERT_INDEX_PATH
	}
})

/**
 * The converters, under the library band that names the formats: a product
 * of their own, free and with no account, and the answer to whether the
 * reader's files will work. The formats are the
 * section's last row, large type in cells ruled into the sheet frame from
 * rule to rule, one row however many formats the table lists, a phone's
 * included, where the type steps down to fit (`format-strip.module.css`).
 * The band ends on the sheet's rule, so the cells' rules are the frame's own
 * lines rather than a box around the type.
 *
 * Not a carousel: the names fit across the measure, and a loop would only
 * move them out of reach. The brand is the hover, the one thing the row asks
 * the reader to do.
 */
export const FormatStrip = () => (
	<div className="flex flex-col gap-12">
		<div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
			<div className="flex flex-col gap-4">
				<h2 id="converter-heading" className="text-h2" data-reveal>
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg" data-reveal>
					{COPY.lead}
				</p>
			</div>
			<ArrowLink
				to={CONVERT_INDEX_PATH}
				viewTransition
				className="text-foreground"
			>
				{COPY.all}
			</ArrowLink>
		</div>
		<ul
			className="border-foreground/10 -mx-(--frame-pad) grid auto-cols-fr grid-flow-col border-t"
			data-reveal
		>
			{FORMATS.map((format) => (
				<li key={format.id} className="border-foreground/10 not-first:border-l">
					<Link
						to={format.to}
						className={cn(
							'text-headline hover:text-orange-ink focus-visible:text-orange-ink hover:bg-foreground/3 block py-7 text-center transition-colors duration-(--duration-base) sm:py-12',
							styles.format
						)}
					>
						.{format.label}
					</Link>
				</li>
			))}
		</ul>
	</div>
)
