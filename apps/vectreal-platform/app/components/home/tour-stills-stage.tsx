import { cn } from '@shared/utils'

import tour0MangoUrl from '../../assets/home/tour/tour-0-mango-velvet.webp?url'
import tour0PeacockUrl from '../../assets/home/tour/tour-0-peacock-velvet.webp?url'
import tour1MangoUrl from '../../assets/home/tour/tour-1-mango-velvet.webp?url'
import tour1PeacockUrl from '../../assets/home/tour/tour-1-peacock-velvet.webp?url'
import tour2MangoUrl from '../../assets/home/tour/tour-2-mango-velvet.webp?url'
import tour2PeacockUrl from '../../assets/home/tour/tour-2-peacock-velvet.webp?url'
import { TOUR_STILL_FABRICS, type TourFabric } from './tour-stills'

/** Each station's stills, by fabric, imported so each URL carries a hash of its content. */
export const TOUR_STILLS: readonly Record<TourFabric, string>[] = [
	{ 'Mango Velvet': tour0MangoUrl, 'Peacock Velvet': tour0PeacockUrl },
	{ 'Mango Velvet': tour1MangoUrl, 'Peacock Velvet': tour1PeacockUrl },
	{ 'Mango Velvet': tour2MangoUrl, 'Peacock Velvet': tour2PeacockUrl }
]

/**
 * The chair story's stage on a phone: the tour scene as stills, the one for
 * the station the scroll has reached in the chosen fabric, the others faded
 * out under it. Nothing loads but pictures, so the story scrolls as freely
 * as the page around it.
 */
export const TourStillsStage = ({
	station,
	fabric,
	label
}: {
	station: number
	fabric: TourFabric
	/** Names the pictures for assistive tech, as the scene they stand for. */
	label: string
}) => (
	<div
		role="img"
		aria-label={label}
		className="ds-raised grid aspect-4/3 w-full grid-cols-1 grid-rows-1 overflow-hidden rounded-2xl"
	>
		{TOUR_STILLS.flatMap((stills, index) =>
			TOUR_STILL_FABRICS.map((one) => (
				<img
					key={stills[one]}
					src={stills[one]}
					alt=""
					loading="lazy"
					// Off the main thread: a still that arrives mid-scroll must not cost the scroll a frame.
					decoding="async"
					className={cn(
						'size-full object-cover transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
						index === station && one === fabric ? 'opacity-100' : 'opacity-0'
					)}
				/>
			))
		)}
	</div>
)
