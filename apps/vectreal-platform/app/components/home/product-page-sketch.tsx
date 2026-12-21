import { cn } from '@shared/utils'

import chairMangoUrl from '../../assets/home/shop/chair-mango-velvet.webp?url'
import chairPeacockUrl from '../../assets/home/shop/chair-peacock-velvet.webp?url'
import { HOME_PAGE_COPY } from '../../constants/product-copy'

const COPY = HOME_PAGE_COPY.publish

/*
  The pages' words. Kept here rather than in the product copy because none of
  them is a claim about Vectreal: they are props on a drawing of a store that
  does not exist, labeled as a sample on both pages. The product is the Sheen
  Chair sample the page shows live, so the drawing sells nothing real.
*/
const SHOP = {
	store: 'Sample Store',
	marker: 'Demo',
	product: 'Sheen Lounge Chair',
	price: '€649',
	lead: 'Button-tufted velvet on a solid wood frame.',
	fabric: 'Fabric',
	addToBag: 'Add to bag',
	note: 'A sample store. Nothing here is for sale.',
	campaign: {
		eyebrow: 'The autumn edit',
		title: 'Sit low, stay long.'
	}
} as const

export type Fabric = keyof typeof COPY.fabrics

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

/** The scene in a page's gallery: both stills share a cell and cross-fade. */
const Gallery = ({ fabric }: { fabric: Fabric }) => (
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

/** The address bar and the demo tag every page of the store carries. */
const Chrome = ({ address }: { address: string }) => (
	<div className="flex items-center gap-2">
		<span className="ds-field text-muted-foreground text-label-xs w-fit max-w-full truncate rounded-full px-3 py-1">
			{address}
		</span>
		<span className="text-eyebrow text-muted-foreground border-border ml-auto shrink-0 rounded-full border px-2 py-0.5">
			{SHOP.marker}
		</span>
	</div>
)

/**
 * Where a real page has a link (its menu, its bag, its breadcrumb), the
 * drawing has a bar: words there would read as links on this page, which
 * the drawing's are not.
 */
const Bar = ({ className }: { className: string }) => (
	<span className={cn('bg-foreground/10 block h-2 rounded-full', className)} />
)

/** A drawn button: not focusable and with no hover, because it does nothing. */
const DrawnButton = ({ children }: { children: string }) => (
	<span
		aria-hidden="true"
		className="bg-foreground text-background text-label-xs flex h-9 items-center justify-center rounded-lg"
	>
		{children}
	</span>
)

/**
 * The sample store's product page with the scene in its gallery: where a
 * Vectreal embed ends up. Its swatches are the store's own control, and the
 * one live thing on the page: they switch the fabric the embed shows here.
 *
 * Labeled as a demo twice (the tag in the address bar and the note under
 * the price), the store is called what it is, and nothing on it reads as a
 * link: its menu, bag and breadcrumb are bars.
 */
export const ProductPageSketch = ({
	fabric,
	onFabric
}: {
	/** The fabric the gallery shows. */
	fabric: Fabric
	onFabric: (fabric: Fabric) => void
}) => (
	<div className="bg-background flex flex-col gap-4 p-4 sm:p-6">
		<Chrome address={COPY.pages.product} />

		<div
			aria-hidden="true"
			className="text-muted-foreground text-label-xs flex items-center gap-4"
		>
			<span className="text-foreground text-eyebrow">{SHOP.store}</span>
			{['w-10', 'w-8', 'w-12'].map((width) => (
				<Bar key={width} className={cn('hidden md:block', width)} />
			))}
			<Bar className="ml-auto w-8" />
		</div>

		<div className="grid gap-6 sm:grid-cols-[3fr_2fr]">
			<div className="ds-sunken relative aspect-4/3 overflow-hidden rounded-lg">
				<Gallery fabric={fabric} />
			</div>

			<div className="flex flex-col justify-center gap-4">
				<div aria-hidden="true" className="flex flex-col gap-2">
					<Bar className="w-24" />
					<span className="text-h4">{SHOP.product}</span>
					<span className="text-body tabular-nums">{SHOP.price}</span>
					<span className="text-muted-foreground text-body-sm">
						{SHOP.lead}
					</span>
				</div>

				<div className="flex flex-col gap-2">
					<span className="text-label-xs" id="sample-fabric-label">
						{SHOP.fabric}: {COPY.fabrics[fabric]}
					</span>
					<div
						role="radiogroup"
						aria-labelledby="sample-fabric-label"
						className="flex gap-2"
					>
						{FABRICS.map((one) => (
							<button
								key={one}
								type="button"
								role="radio"
								aria-checked={one === fabric}
								aria-label={COPY.fabrics[one]}
								onClick={() => onFabric(one)}
								className={cn(
									'tap-target relative size-8 rounded-full bg-size-[1200%] bg-position-[55%_27%] transition-shadow duration-(--duration-base)',
									'ring-offset-background ring-offset-2',
									one === fabric
										? 'ring-foreground ring-2'
										: 'ring-foreground/20 hover:ring-foreground/50 ring-1'
								)}
								// The fabric itself, cropped from its still, rather than a color that would average the velvet away.
								style={{ backgroundImage: `url(${FABRIC_STILLS[one]})` }}
							/>
						))}
					</div>
				</div>

				<DrawnButton>{SHOP.addToBag}</DrawnButton>
				<p className="text-muted-foreground text-label-xs">{SHOP.note}</p>
			</div>
		</div>
	</div>
)

/**
 * The same store's campaign page, drawn smaller: a headline beside the same
 * scene, which shows whatever the scene was last published with.
 */
export const CampaignPageSketch = ({ fabric }: { fabric: Fabric }) => (
	<div className="bg-background flex h-full flex-col gap-4 p-4 sm:p-6">
		<Chrome address={COPY.pages.campaign} />
		<div className="ds-sunken relative aspect-4/3 overflow-hidden rounded-lg">
			<Gallery fabric={fabric} />
		</div>
		<div aria-hidden="true" className="flex flex-col gap-2">
			<span className="text-eyebrow text-muted-foreground">
				{SHOP.campaign.eyebrow}
			</span>
			<span className="text-h4">{SHOP.campaign.title}</span>
			<Bar className="w-28" />
		</div>
	</div>
)
