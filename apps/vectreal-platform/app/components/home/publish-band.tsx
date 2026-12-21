import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { useState } from 'react'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import {
	FABRIC_STILLS,
	FABRICS,
	PageOutline,
	SceneStill,
	type Fabric
} from './product-page-sketch'

const COPY = HOME_PAGE_COPY.publish

/**
 * Change it once, every page follows: the scene, large, with the one control
 * that changes it, and beside it three pages of a sample store that embed it.
 * A change to the scene shows on every page at once, which is the point; the
 * control says so in its label, so no caption has to.
 *
 * Stills of the sample chair, not a live scene: what moves here is the
 * pages following, and the chair story below already shows the scene live.
 * On a phone the pages scroll sideways under the scene.
 */
export const PublishBand = () => {
	const [fabric, setFabric] = useState<Fabric>(FABRICS[0])

	return (
		<div className="flex flex-col gap-12">
			<div className="flex flex-col gap-6" data-reveal>
				<h2 id="publish-heading" className="text-headline">
					{COPY.heading}
				</h2>
				<p className="text-muted-foreground text-body-lg max-w-measure">
					{COPY.body}
				</p>
			</div>

			<div
				className="grid gap-8 lg:grid-cols-[3fr_2fr] lg:items-center"
				data-reveal
			>
				<div className="flex flex-col gap-4">
					<span className="text-eyebrow text-muted-foreground">
						{COPY.scene}
					</span>
					<div className="ds-raised relative aspect-4/3 overflow-hidden rounded-3xl">
						<SceneStill fabric={fabric} />
					</div>
					<div className="flex flex-col items-center gap-2">
						<span className="text-body-sm" id="publish-control">
							{COPY.control}
						</span>
						<ToggleGroup
							type="single"
							aria-labelledby="publish-control"
							className="w-fit"
							value={fabric}
							onValueChange={(next) => {
								if (next) setFabric(next as Fabric)
							}}
						>
							{FABRICS.map((one) => (
								<ToggleGroupItem key={one} value={one} className="gap-2">
									<span
										aria-hidden="true"
										className="ring-foreground/20 size-4 shrink-0 rounded-full bg-size-[1200%] bg-position-[55%_27%] ring-1"
										// The fabric itself, cropped from its still, rather than a color that would average the velvet away.
										style={{ backgroundImage: `url(${FABRIC_STILLS[one]})` }}
									/>
									{COPY.fabrics[one]}
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					</div>
				</div>

				<div className="flex min-w-0 flex-col gap-4">
					<span className="text-eyebrow text-muted-foreground">
						{COPY.embeddedIn}
					</span>
					<ul className="-mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
						{COPY.pages.map((address) => (
							<li
								key={address}
								className="w-[78%] shrink-0 snap-start sm:w-[45%] lg:w-auto"
							>
								<PageOutline address={address} fabric={fabric} />
							</li>
						))}
					</ul>
				</div>
			</div>

			{/* Says what the change did, for a reader who cannot see the pages follow. */}
			<p className="sr-only" aria-live="polite">
				{`${COPY.showing} ${COPY.fabrics[fabric]}.`}
			</p>
		</div>
	)
}
