import { cn } from '@shared/utils'

import chairMangoUrl from '../../assets/home/shop/chair-mango-velvet.webp?url'
import chairPeacockUrl from '../../assets/home/shop/chair-peacock-velvet.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'

/** The tag every page outline carries, so none is taken for a real page. */
const DEMO_TAG = 'Demo'

export type Fabric = keyof typeof HOME_PAGE_COPY.publish.fabrics

/** The kinds of page the outlines draw, each laid out its own way. */
type PageKind = keyof typeof HOME_PAGE_COPY.publish.pages

export const PAGE_KINDS = Object.keys(
	HOME_PAGE_COPY.publish.pages
) as PageKind[]

/**
 * The chair in each fabric, rendered by the viewer from the example scene the
 * home page shows live (`scripts/capture-home-shop-stills.ts`), on its own
 * backdrop.
 */
export const FABRIC_STILLS: Record<Fabric, string> = {
	mango: chairMangoUrl,
	peacock: chairPeacockUrl
}

export const FABRICS = Object.keys(FABRIC_STILLS) as Fabric[]

/** The scene as a still: both fabrics share a cell and cross-fade. */
export const SceneStill = ({
	fabric,
	className
}: {
	fabric: Fabric
	/** For the pictures, such as where a wide crop of them sits. */
	className?: string
}) => (
	// The one row is the frame's height; an auto row would be the picture's, and a wide frame would cut its foot instead of cropping it.
	<div className="absolute inset-0 grid grid-cols-1 grid-rows-1">
		{FABRICS.map((one) => (
			<img
				key={one}
				src={FABRIC_STILLS[one]}
				alt=""
				loading="lazy"
				className={cn(
					'size-full object-cover transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
					one === fabric ? 'opacity-100' : 'opacity-0',
					className
				)}
			/>
		))}
	</div>
)

/**
 * Where a real page has words (its menu, its title, its links), the outline
 * has a bar: words there would read as links on this page, which the
 * outline's are not.
 */
const Bar = ({ className }: { className: string }) => (
	<span className={cn('bg-foreground/10 block h-2 rounded-full', className)} />
)

/**
 * How each kind of page places the scene: beside its details on a product
 * page, across the top of a campaign, and after the words on a storefront.
 */
const LAYOUT: Record<
	PageKind,
	{ page: string; scene: string; still?: string; bars: string }
> = {
	product: {
		page: 'grid-cols-2',
		scene: 'aspect-16/10',
		bars: 'flex-col'
	},
	campaign: {
		page: 'grid-cols-1',
		// As wide as the still can be cropped with the whole chair in it, legs and backrest.
		scene: 'aspect-9/4',
		still: 'object-[50%_64%]',
		bars: 'flex-row *:last:hidden'
	},
	storefront: {
		page: 'grid-cols-[3fr_2fr]',
		scene: 'order-last aspect-16/10',
		bars: 'flex-col'
	}
}

/**
 * A page of a sample store that embeds the scene, drawn as an outline: its
 * address, a Demo tag, the scene and bars for the rest. It holds no words of
 * its own, so it reads as a demo of a page, never as part of this one.
 */
export const PageOutline = ({
	kind,
	fabric
}: {
	kind: PageKind
	/** The fabric the scene shows. */
	fabric: Fabric
}) => (
	<div className="ds-raised bg-background flex flex-col gap-3 rounded-2xl p-3">
		<div className="flex items-center gap-2">
			<span className="ds-field text-muted-foreground text-label-xs min-w-0 truncate rounded-full px-3 py-1">
				{HOME_PAGE_COPY.publish.pages[kind]}
			</span>
			<span className="text-label-xs text-muted-foreground ml-auto shrink-0">
				{DEMO_TAG}
			</span>
		</div>
		<div className={cn('grid items-center gap-3', LAYOUT[kind].page)}>
			<div
				className={cn(
					'ds-sunken relative overflow-hidden rounded-lg',
					LAYOUT[kind].scene
				)}
			>
				<SceneStill fabric={fabric} className={LAYOUT[kind].still} />
			</div>
			<div aria-hidden="true" className={cn('flex gap-2', LAYOUT[kind].bars)}>
				<Bar className="w-3/4" />
				<Bar className="w-full" />
				<Bar className="w-1/2" />
			</div>
		</div>
	</div>
)
