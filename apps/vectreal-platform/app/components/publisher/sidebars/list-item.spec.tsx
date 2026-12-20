// @vitest-environment jsdom
/**
 * The Publisher's list item and list: one main button for the whole plate
 * with every other control beside it, never inside; state on the plate;
 * Cmd, Ctrl and Shift selecting from anywhere on an item; the arrows and
 * Escape on the list; and reorder by the handle's keys and its menu.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { DrillDown, DrillDownView } from './drill-down'
import { List, ListItem, useListSelection } from './list-item'

const NAMES = ['Paint', 'Glass', 'Chrome', 'Rubber'] as const

const mainButton = (name: string) =>
	screen.getByRole('button', { name: new RegExp(`^${name}`) })

function Selecting({ locked = [] }: { locked?: readonly string[] }) {
	const [path, setPath] = useState<string[]>([])
	const canSelect = (name: string) => !locked.includes(name)
	const { selected, toggle, clear } = useListSelection(NAMES, canSelect)
	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="Materials">
			<DrillDownView id="root">
				<List selection={{ selecting: selected.size > 0, onClear: clear }}>
					{NAMES.map((name) => (
						<ListItem
							key={name}
							open={{ to: 'material', focusKey: name }}
							label={name}
							leading={<span className="size-4 rounded-full" />}
							selection={{
								selected: selected.has(name),
								disabled: !canSelect(name),
								onToggle: (event) => toggle(name, event)
							}}
						/>
					))}
				</List>
			</DrillDownView>
			<DrillDownView id="material" title="Material">
				<p>editor</p>
			</DrillDownView>
		</DrillDown>
	)
}

function Reordering({ announce }: { announce: (message: string) => void }) {
	const [order, setOrder] = useState(['Front', 'Side', 'Top'])
	return (
		<DrillDown path={[]} onPathChange={() => {}} rootTitle="Cameras">
			<DrillDownView id="root">
				<List
					reorder={{
						onReorder: (next, moved) => {
							setOrder(next)
							return { position: next.indexOf(moved) + 1, total: next.length }
						},
						announce
					}}
				>
					{order.map((name) => (
						<ListItem
							key={name}
							id={name}
							open={{ to: 'camera', focusKey: name }}
							label={name}
						/>
					))}
				</List>
			</DrillDownView>
		</DrillDown>
	)
}

const order = () =>
	screen
		.getAllByRole('button', { name: /^Reorder / })
		.map((handle) => handle.getAttribute('aria-label')?.replace('Reorder ', ''))

describe('ListItem', () => {
	function Everything({ current = false }: { current?: boolean }) {
		return (
			<DrillDown path={[]} onPathChange={() => {}} rootTitle="List">
				<DrillDownView id="root">
					<List reorder={{ onReorder: () => null, announce: () => {} }}>
						<ListItem
							id="marker"
							open={{ to: 'marker' }}
							label="Marker 1"
							summary="Shown"
							leading={<span />}
							selection={{ selected: true, onToggle: () => {} }}
							sequence={2}
							toggle={{
								checked: true,
								onCheckedChange: () => {},
								label: 'Marker 1 on'
							}}
							action={<button type="button" aria-label="Delete Marker 1" />}
							current={current}
							dimmed="hidden"
						/>
					</List>
				</DrillDownView>
			</DrillDown>
		)
	}

	it('keeps every other control beside the main button, never inside it', () => {
		render(<Everything />)
		const main = mainButton('Marker 1')
		for (const control of [
			screen.getByRole('button', { name: 'Reorder Marker 1' }),
			screen.getByRole('checkbox', { name: 'Select Marker 1' }),
			screen.getByRole('switch', { name: 'Marker 1 on' }),
			screen.getByRole('button', { name: 'Delete Marker 1' })
		]) {
			expect(main.contains(control)).toBe(false)
			// On the plate, over the stretched main button.
			expect(main.closest('[data-list-item]')?.contains(control)).toBe(true)
		}
	})

	it('dims its swatch with its label when it is dimmed', () => {
		render(<Everything />)
		const swatch = screen.getByRole('checkbox', { name: 'Select Marker 1' })
		expect(swatch.querySelector('.opacity-60')).not.toBeNull()
	})

	it('names its step, selection and why it is dimmed', () => {
		render(<Everything />)
		expect(mainButton('Marker 1')).toHaveAccessibleName(
			'Marker 1, step 2, selected, hidden, Shown'
		)
	})

	it('shows selected on the plate, and current over it', () => {
		const { rerender } = render(<Everything />)
		const plate = mainButton('Marker 1').closest('[data-list-item]')
		expect(plate).toHaveAttribute('data-selected')
		expect(plate).not.toHaveAttribute('data-current')
		rerender(<Everything current />)
		expect(plate).toHaveAttribute('data-current')
		expect(plate).not.toHaveAttribute('data-selected')
		expect(mainButton('Marker 1')).toHaveAttribute('aria-current', 'true')
	})
})

describe('selection', () => {
	it('opens on a plain press', async () => {
		render(<Selecting />)
		fireEvent.click(mainButton('Glass'))
		await screen.findByRole('heading', { name: 'Material' })
	})

	it.each([['metaKey'], ['ctrlKey']])(
		'toggles on a press with %s, without opening',
		(key) => {
			render(<Selecting />)
			fireEvent.click(mainButton('Glass'), { [key]: true })
			expect(
				screen.getByRole('checkbox', { name: 'Select Glass' })
			).toBeChecked()
			expect(screen.queryByRole('heading', { name: 'Material' })).toBeNull()
			fireEvent.click(mainButton('Glass'), { [key]: true })
			expect(
				screen.getByRole('checkbox', { name: 'Select Glass' })
			).not.toBeChecked()
		}
	)

	it('selects the range on a press with Shift, leaving out what cannot be', () => {
		render(<Selecting locked={['Chrome']} />)
		fireEvent.click(mainButton('Paint'), { metaKey: true })
		fireEvent.click(mainButton('Rubber'), { shiftKey: true })
		const checked = screen
			.getAllByRole('checkbox')
			.filter((box) => box.getAttribute('aria-checked') === 'true')
			.map((box) => box.getAttribute('aria-label'))
		expect(checked).toEqual(['Select Paint', 'Select Glass', 'Select Rubber'])
	})

	it('neither opens nor ticks an item that cannot be selected on Cmd', () => {
		render(<Selecting locked={['Chrome']} />)
		fireEvent.click(mainButton('Chrome'), { metaKey: true })
		fireEvent.click(mainButton('Chrome'), { shiftKey: true })
		expect(screen.queryByRole('heading', { name: 'Material' })).toBeNull()
		expect(
			screen.getByRole('checkbox', { name: 'Select Chrome' })
		).not.toBeChecked()
	})

	it('selects the range up to an item that cannot itself be selected', () => {
		render(<Selecting locked={['Rubber']} />)
		fireEvent.click(mainButton('Glass'), { metaKey: true })
		fireEvent.click(mainButton('Rubber'), { shiftKey: true })
		const checked = screen
			.getAllByRole('checkbox')
			.filter((box) => box.getAttribute('aria-checked') === 'true')
			.map((box) => box.getAttribute('aria-label'))
		expect(checked).toEqual(['Select Glass', 'Select Chrome'])
	})

	it('opens an item that cannot be selected on a plain press', async () => {
		render(<Selecting locked={['Chrome']} />)
		fireEvent.click(mainButton('Chrome'))
		await screen.findByRole('heading', { name: 'Material' })
	})

	it('clears on Escape, and passes Escape on with nothing selected', () => {
		const outer = vi.fn()
		render(
			<div onKeyDown={outer}>
				<Selecting />
			</div>
		)
		fireEvent.keyDown(mainButton('Paint'), { key: 'Escape' })
		expect(outer).toHaveBeenCalledTimes(1)
		fireEvent.click(mainButton('Paint'), { metaKey: true })
		fireEvent.keyDown(mainButton('Paint'), { key: 'Escape' })
		expect(outer).toHaveBeenCalledTimes(1)
		expect(
			screen.getByRole('checkbox', { name: 'Select Paint' })
		).not.toBeChecked()
	})

	it('moves between items with the arrows', () => {
		render(<Selecting />)
		act(() => mainButton('Paint').focus())
		act(() => {
			fireEvent.keyDown(mainButton('Paint'), { key: 'ArrowDown' })
		})
		expect(mainButton('Glass')).toHaveFocus()
		act(() => {
			fireEvent.keyDown(mainButton('Glass'), { key: 'ArrowUp' })
		})
		expect(mainButton('Paint')).toHaveFocus()
	})
})

describe('a list beside one that reorders', () => {
	it("keeps a handle's room on each item, so the labels line up", () => {
		render(
			<DrillDown path={[]} onPathChange={() => {}} rootTitle="List">
				<DrillDownView id="root">
					<List handleSpace>
						<ListItem open={{ to: 'a' }} label="Alpha" />
					</List>
					<List>
						<ListItem open={{ to: 'b' }} label="Beta" />
					</List>
				</DrillDownView>
			</DrillDown>
		)
		const plate = (name: string) => mainButton(name).closest('[data-list-item]')
		expect(plate('Alpha')?.querySelector('[data-handle-space]')).not.toBeNull()
		expect(plate('Beta')?.querySelector('[data-handle-space]')).toBeNull()
	})
})

describe('a disabled item', () => {
	it('turns off every control it holds, and the arrows pass over it', () => {
		render(
			<DrillDown path={[]} onPathChange={() => {}} rootTitle="List">
				<DrillDownView id="root">
					<List reorder={{ onReorder: () => null, announce: () => {} }}>
						<ListItem id="a" open={{ to: 'a' }} label="Alpha" />
						<ListItem
							id="b"
							open={{ to: 'b' }}
							label="Beta"
							leading={<span />}
							selection={{ selected: false, onToggle: () => {} }}
							toggle={{
								checked: true,
								onCheckedChange: () => {},
								label: 'Beta on'
							}}
							action={<button type="button" aria-label="Delete Beta" />}
							disabled
						/>
						<ListItem id="c" open={{ to: 'c' }} label="Gamma" />
					</List>
				</DrillDownView>
			</DrillDown>
		)
		for (const control of [
			mainButton('Beta'),
			screen.getByRole('button', { name: 'Reorder Beta' }),
			screen.getByRole('checkbox', { name: 'Select Beta' }),
			screen.getByRole('switch', { name: 'Beta on' })
		]) {
			expect(control).toBeDisabled()
		}
		// The caller's action is turned off with the item, focus included.
		expect(
			screen.getByRole('button', { name: 'Delete Beta' }).closest('[inert]')
		).not.toBeNull()
		act(() => mainButton('Alpha').focus())
		act(() => {
			fireEvent.keyDown(mainButton('Alpha'), { key: 'ArrowDown' })
		})
		expect(mainButton('Gamma')).toHaveFocus()
	})
})

describe('reorder', () => {
	it('moves with the handle and says where the item landed', () => {
		const announce = vi.fn()
		render(<Reordering announce={announce} />)
		act(() => {
			fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Front' }), {
				key: 'ArrowDown'
			})
		})
		expect(order()).toEqual(['Side', 'Front', 'Top'])
		expect(announce).toHaveBeenLastCalledWith('Front moved to position 2 of 3.')
		act(() => {
			fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Front' }), {
				key: 'End'
			})
		})
		expect(order()).toEqual(['Side', 'Top', 'Front'])
	})

	it('keeps the arrows on the handle, not the list', () => {
		render(<Reordering announce={() => {}} />)
		const handle = screen.getByRole('button', { name: 'Reorder Side' })
		act(() => handle.focus())
		act(() => {
			fireEvent.keyDown(handle, { key: 'ArrowDown' })
		})
		expect(handle).toHaveFocus()
	})

	it('offers the moves as a menu, those at an end turned off', async () => {
		render(<Reordering announce={() => {}} />)
		const handle = screen.getByRole('button', { name: 'Reorder Front' })
		// A press starts a drag, not the menu.
		fireEvent.pointerDown(handle, { button: 0, pointerType: 'mouse' })
		expect(screen.queryByRole('menu')).toBeNull()
		fireEvent.keyDown(handle, { key: ' ' })
		const menu = await screen.findByRole('menu')
		expect(
			within(menu).getByRole('menuitem', { name: 'Move up' })
		).toHaveAttribute('aria-disabled', 'true')
		fireEvent.click(
			within(menu).getByRole('menuitem', { name: 'Move to bottom' })
		)
		expect(order()).toEqual(['Side', 'Top', 'Front'])
	})
})
