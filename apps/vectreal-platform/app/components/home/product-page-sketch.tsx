import { cn } from '@shared/utils'

import chairMangoUrl from '../../assets/home/shop/chair-mango-velvet.webp?url'
import chairPeacockUrl from '../../assets/home/shop/chair-peacock-velvet.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'

/** The tag every page outline carries, so none is taken for a real page. */
const DEMO_TAG = 'Demo'

export type Fabric = keyof typeof HOME_PAGE_COPY.publish.fabrics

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
export const SceneStill = ({ fabric }: { fabric: Fabric }) => (
	<div className="absolute inset-0 grid">
		{FABRICS.map((one) => (
			<img
				key={one}
				src={FABRIC_STILLS[one]}
				alt=""
				loading="lazy"
				className={cn(
					'size-full object-cover transition-opacity duration-(--duration-slow) ease-(--ease-out) [grid-area:1/1] motion-reduce:transition-none',
					one === fabric ? 'opacity-100' : 'opacity-0'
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
 * A page of a sample store that embeds the scene, drawn as an outline: its
 * address, a Demo tag, the scene and bars for the rest. It holds no words of
 * its own, so it reads as a demo of a page, never as part of this one.
 */
export const PageOutline = ({
	address,
	fabric
}: {
	address: string
	/** The fabric the scene shows. */
	fabric: Fabric
}) => (
	<div className="ds-raised bg-background flex flex-col gap-3 rounded-2xl p-3">
		<div className="flex items-center gap-2">
			<span className="ds-field text-muted-foreground text-label-xs min-w-0 truncate rounded-full px-3 py-1">
				{address}
			</span>
			<span className="text-eyebrow text-muted-foreground border-border ml-auto shrink-0 rounded-full border px-2 py-0.5">
				{DEMO_TAG}
			</span>
		</div>
		<div className="grid grid-cols-2 items-center gap-3">
			<div className="ds-sunken relative aspect-16/10 overflow-hidden rounded-lg">
				<SceneStill fabric={fabric} />
			</div>
			<div aria-hidden="true" className="flex flex-col gap-2">
				<Bar className="w-3/4" />
				<Bar className="w-full" />
				<Bar className="w-1/2" />
			</div>
		</div>
	</div>
)
