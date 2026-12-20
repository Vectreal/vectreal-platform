/**
 * FeatureCompareGrid
 * The rows where the offered plans differ. What every plan has is one line
 * under the plan cells, so the table is a handful of rows a reader can take in
 * at once rather than a matrix of identical ticks.
 */

import { cn } from '@shared/utils'

import {
	OFFERED_PLANS,
	PLAN_COMPARISON_ROWS,
	PLAN_DISPLAY_NAMES,
	PLAN_HIGHLIGHTED
} from '../../constants/product-copy'

/*
  The label column's width while the table is narrower than its content, so a
  phone shows the labels and two plans at rest and the third a short scroll
  away. Plan columns are equal, so no plan reads as more important because its
  value is longer.
*/
const LABEL_COLUMN = 'w-36 md:w-auto'
const PLAN_COLUMN = 'w-32 md:w-1/5'

export function FeatureCompareGrid() {
	return (
		/*
		  tabIndex on the scroll container, because it holds no focusable
		  descendant of its own: without it the table scrolls by mouse only and
		  the columns past a phone's width are unreachable by keyboard.

		  `relative`, so it is the containing block of anything absolutely
		  positioned inside it, and nothing resolves against the page and widens
		  it.
		*/
		<div
			className="relative overflow-x-auto"
			tabIndex={0}
			role="region"
			aria-label="Plan comparison"
		>
			<table className="w-full min-w-[30rem] table-auto text-left">
				<caption className="sr-only">
					Where the plans differ. Each row is a limit or service level; each
					column is a plan.
				</caption>
				<thead>
					<tr>
						<th
							scope="col"
							className={cn(
								'bg-background sticky left-0 pr-4 pb-4 pl-3',
								LABEL_COLUMN
							)}
						>
							<span className="sr-only">Limit</span>
						</th>
						{OFFERED_PLANS.map((plan) => (
							<th
								scope="col"
								key={plan}
								className={cn(
									'text-body-sm text-muted-foreground px-3 pb-4 font-medium',
									PLAN_COLUMN,
									PLAN_HIGHLIGHTED[plan] && 'text-foreground'
								)}
							>
								{PLAN_DISPLAY_NAMES[plan]}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{PLAN_COMPARISON_ROWS.map(({ label, values }, index) => {
						/*
						  Rows alternate on a sunken fill rather than being ruled off:
						  the eye follows a band across the columns. The sticky label
						  cell carries the row's own fill, or the stripe would break
						  under it while the table scrolls.
						*/
						const fill = index % 2 === 1 ? 'ds-tint-sunken' : 'bg-background'
						return (
							<tr key={label} className={cn(index % 2 === 1 && fill)}>
								<th
									scope="row"
									className={cn(
										'text-body-sm sticky left-0 py-3 pr-4 pl-3 font-normal',
										fill,
										LABEL_COLUMN
									)}
								>
									{label}
								</th>
								{OFFERED_PLANS.map((plan) => (
									<td key={plan} className="text-body-sm px-3 py-3">
										{values[plan]}
									</td>
								))}
							</tr>
						)
					})}
				</tbody>
			</table>
		</div>
	)
}
