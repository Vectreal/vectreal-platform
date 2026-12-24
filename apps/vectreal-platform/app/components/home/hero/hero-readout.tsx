import { HOME_PAGE_COPY } from '../../../constants/product-copy'
import { HERO_MODEL } from '../../../lib/samples/sample-models'
import { inUnitOf } from '../in-unit-of'
import styles from './hero-sheet.module.css'
import { useHeroState, type HeroStore } from './hero-store'

const COPY = HOME_PAGE_COPY.stage

/*
  The file on the stage is always the hero model, so its name and original size
  are known on the server.
*/
const ORIGINAL = inUnitOf(HERO_MODEL.sourceBytes, HERO_MODEL.sourceBytes)

/**
 * The figure's caption: the file on the stage and what it weighs, in one
 * line, then what the stage is doing. The download counter and the status each
 * read only their own slice of the hero store, so a tick re-renders neither
 * the other nor the sheet.
 */
export function Readout({ store }: { store: HeroStore }) {
	return (
		<>
			<p>
				{HERO_MODEL.fileName}, {ORIGINAL.value} {ORIGINAL.unit} {COPY.downTo}{' '}
				<Size store={store} />
			</p>
			<Status store={store} />
		</>
	)
}

function Size({ store }: { store: HeroStore }) {
	const total = HERO_MODEL.bytes
	const shown = useHeroState(store, (s) => s.shownBytes)
	const got = inUnitOf(shown, total)
	const of = inUnitOf(total, total)
	return (
		<span className={styles.size} data-done={shown >= total ? '' : undefined}>
			{got.value}
			<span className={styles.of}>&nbsp;/&nbsp;{of.value}</span>
			&nbsp;{of.unit}
		</span>
	)
}

function Status({ store }: { store: HeroStore }) {
	const status = useHeroState(store, (s) => s.status)
	const busy = useHeroState(store, (s) => s.busy)
	return (
		<span
			className={styles.status}
			data-live={busy ? '' : undefined}
			role="status"
		>
			<i className={styles.dot} aria-hidden="true" />
			{COPY.status[status]}
		</span>
	)
}
