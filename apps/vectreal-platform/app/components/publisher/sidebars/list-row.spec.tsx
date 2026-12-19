// @vitest-environment jsdom
/**
 * The publisher's list row: its states, the swatch that is its checkbox, the
 * selection rules (range, Escape), focus coming back after Back, and the
 * arrow keys yielding to a reorder handle.
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState, type KeyboardEvent } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { DrillDown, DrillDownView } from './drill-down'
import { ListRow, ListRows, useRowSelection } from './list-row'

const NAMES = ['Paint', 'Glass', 'Chrome', 'Rubber'] as const

function Harness({
	locked = [],
	onOuterKeyDown,
	withHandle = false
}: {
	/** Rows that cannot be selected. */
	locked?: readonly string[]
	onOuterKeyDown?: (event: KeyboardEvent) => void
	/** Gives the first row a handle that takes the arrows, as `ReorderHandle` does. */
	withHandle?: boolean
}) {
	const [path, setPath] = useState<string[]>([])
	const canSelect = (name: string) => !locked.includes(name)
	const { selected, toggle, clear } = useRowSelection(NAMES, canSelect)
	return (
		<div onKeyDown={onOuterKeyDown}>
			<DrillDown path={path} onPathChange={setPath} rootTitle="Materials">
				<DrillDownView id="root">
					<ListRows selecting={selected.size > 0} onClearSelection={clear}>
						{NAMES.map((name, at) => (
							<ListRow
								key={name}
								to="material"
								focusKey={`material:${name}`}
								label={name}
								summary={at === 0 ? '2 edits' : undefined}
								leading={<span className="size-4 rounded-full" />}
								selection={{
									checked: selected.has(name),
									disabled: !canSelect(name),
									onToggle: (event) => toggle(name, event)
								}}
								reorderHandle={
									withHandle && at === 0 ? (
										<button
											type="button"
											aria-label={`Reorder ${name}`}
											onKeyDown={(event) => {
												if (event.key.startsWith('Arrow'))
													event.preventDefault()
											}}
										/>
									) : undefined
								}
							/>
						))}
					</ListRows>
				</DrillDownView>
				<DrillDownView id="material" title="Material">
					<p>editor</p>
				</DrillDownView>
			</DrillDown>
		</div>
	)
}

const swatch = (name: string) =>
	screen.getByRole('checkbox', { name: `Select ${name}` })
const row = (name: string) =>
	screen.getByRole('button', { name: new RegExp(`^${name}`) })
const list = () =>
	document.querySelector<HTMLElement>('.group\\/list') as HTMLElement

describe('ListRow', () => {
	it('marks the current row, and passes disabled to its button', () => {
		render(
			<DrillDown path={[]} onPathChange={() => {}} rootTitle="Cameras">
				<DrillDownView id="root">
					<ListRows>
						<ListRow to="camera" focusKey="a" label="Front" current />
						<ListRow to="camera" focusKey="b" label="Side" disabled />
						<ListRow to="camera" focusKey="c" label="Top" dimmed />
					</ListRows>
				</DrillDownView>
			</DrillDown>
		)
		const front = screen.getByRole('button', { name: 'Front' })
		expect(front).toHaveAttribute('aria-current', 'true')
		expect(front.closest('[data-list-row]')).toHaveAttribute('data-current')
		expect(screen.getByRole('button', { name: 'Side' })).toBeDisabled()
		const top = screen.getByRole('button', { name: 'Top' })
		expect(top).not.toHaveAttribute('aria-current')
		expect(within(top).getByText('Top').parentElement).toHaveClass('opacity-60')
	})

	it('names the summary after the label, and keeps no swatch out of the row', () => {
		render(<Harness />)
		expect(row('Paint')).toHaveAccessibleName('Paint, 2 edits')
		// The swatch is in the filled row, beside its button, never inside it.
		const paint = row('Paint').closest('[data-list-row]')
		expect(paint).toContainElement(swatch('Paint'))
		expect(row('Paint')).not.toContainElement(swatch('Paint'))
	})

	it('toggles with the swatch without opening the row', () => {
		render(<Harness />)
		fireEvent.click(swatch('Glass'))
		expect(swatch('Glass')).toHaveAttribute('aria-checked', 'true')
		expect(screen.queryByRole('heading', { name: 'Material' })).toBeNull()
		fireEvent.click(swatch('Glass'))
		expect(swatch('Glass')).toHaveAttribute('aria-checked', 'false')
	})

	it('shows every ring once anything is selected, until the selection clears', () => {
		render(<Harness />)
		expect(list()).not.toHaveAttribute('data-selecting')
		fireEvent.click(swatch('Paint'))
		expect(list()).toHaveAttribute('data-selecting')
		fireEvent.click(swatch('Paint'))
		expect(list()).not.toHaveAttribute('data-selecting')
	})

	it('selects the range from the last swatch clicked without shift', () => {
		render(<Harness locked={['Chrome']} />)
		fireEvent.click(swatch('Paint'))
		fireEvent.click(swatch('Rubber'), { shiftKey: true })
		expect(swatch('Paint')).toHaveAttribute('aria-checked', 'true')
		expect(swatch('Glass')).toHaveAttribute('aria-checked', 'true')
		expect(swatch('Rubber')).toHaveAttribute('aria-checked', 'true')
		// A row that cannot be selected stays out of a range through it.
		expect(swatch('Chrome')).toHaveAttribute('aria-checked', 'false')
	})

	it('gives a range the state its anchor was left in', () => {
		render(<Harness />)
		fireEvent.click(swatch('Paint'))
		fireEvent.click(swatch('Chrome'), { shiftKey: true })
		fireEvent.click(swatch('Paint'))
		fireEvent.click(swatch('Glass'), { shiftKey: true })
		expect(swatch('Paint')).toHaveAttribute('aria-checked', 'false')
		expect(swatch('Glass')).toHaveAttribute('aria-checked', 'false')
		expect(swatch('Chrome')).toHaveAttribute('aria-checked', 'true')
	})

	it('shows no ring on a swatch that cannot be ticked', () => {
		render(<Harness locked={['Chrome']} />)
		fireEvent.click(swatch('Paint'))
		expect(swatch('Chrome')).toBeDisabled()
		expect(swatch('Chrome').querySelector('[data-swatch-ring]')).toBeNull()
		expect(swatch('Glass').querySelector('[data-swatch-ring]')).not.toBeNull()
	})

	it('treats a shift-click with no earlier click as a plain toggle', () => {
		render(<Harness />)
		fireEvent.click(swatch('Glass'), { shiftKey: true })
		expect(swatch('Glass')).toHaveAttribute('aria-checked', 'true')
		expect(swatch('Paint')).toHaveAttribute('aria-checked', 'false')
	})

	it('clears a selection with Escape, and only then takes the key', () => {
		const outer = vi.fn()
		render(<Harness onOuterKeyDown={outer} />)

		fireEvent.keyDown(row('Paint'), { key: 'Escape' })
		expect(outer).toHaveBeenCalledTimes(1)

		fireEvent.click(swatch('Paint'))
		fireEvent.click(swatch('Glass'))
		fireEvent.keyDown(swatch('Glass'), { key: 'Escape' })
		expect(outer).toHaveBeenCalledTimes(1)
		expect(swatch('Paint')).toHaveAttribute('aria-checked', 'false')
		expect(swatch('Glass')).toHaveAttribute('aria-checked', 'false')
		expect(list()).not.toHaveAttribute('data-selecting')
	})

	it('focuses the row it was opened from after Back', async () => {
		render(<Harness />)
		fireEvent.click(row('Chrome'))
		await screen.findByRole('heading', { name: 'Material' })
		fireEvent.click(screen.getByRole('button', { name: 'Back to Materials' }))
		const chrome = await screen.findByRole('button', { name: /^Chrome/ })
		expect(document.activeElement).toBe(chrome)
	})

	it('moves between rows with the arrows, from a swatch too', () => {
		render(<Harness />)
		row('Paint').focus()
		fireEvent.keyDown(row('Paint'), { key: 'ArrowDown' })
		expect(document.activeElement).toBe(row('Glass'))
		fireEvent.keyDown(swatch('Glass'), { key: 'ArrowDown' })
		expect(document.activeElement).toBe(row('Chrome'))
		fireEvent.keyDown(row('Chrome'), { key: 'ArrowUp' })
		expect(document.activeElement).toBe(row('Glass'))
	})

	it('passes over a disabled row with the arrows', () => {
		render(
			<DrillDown path={[]} onPathChange={() => {}} rootTitle="Cameras">
				<DrillDownView id="root">
					<ListRows>
						<ListRow to="camera" focusKey="a" label="Front" />
						<ListRow to="camera" focusKey="b" label="Side" disabled />
						<ListRow to="camera" focusKey="c" label="Top" />
					</ListRows>
				</DrillDownView>
			</DrillDown>
		)
		const front = screen.getByRole('button', { name: 'Front' })
		const top = screen.getByRole('button', { name: 'Top' })
		front.focus()
		fireEvent.keyDown(front, { key: 'ArrowDown' })
		expect(document.activeElement).toBe(top)
		fireEvent.keyDown(top, { key: 'ArrowUp' })
		expect(document.activeElement).toBe(front)
	})

	it('leaves the arrows to a reorder handle that takes them', () => {
		render(<Harness withHandle />)
		const handle = screen.getByRole('button', { name: 'Reorder Paint' })
		handle.focus()
		fireEvent.keyDown(handle, { key: 'ArrowDown' })
		expect(document.activeElement).toBe(handle)
		// Without the handle in the way, the same key moves on.
		row('Paint').focus()
		fireEvent.keyDown(row('Paint'), { key: 'ArrowDown' })
		expect(document.activeElement).toBe(row('Glass'))
	})
})
