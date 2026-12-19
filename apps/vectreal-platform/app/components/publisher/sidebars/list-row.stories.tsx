import { Button } from '@shared/components/ui/button'
import { useDragControls } from 'framer-motion'
import { Camera, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { ReorderHandle } from './compose-sidebar/reorder-list/reorder-handle'
import { DrillDown, DrillDownView } from './drill-down'
import { ListRow, ListRows, useRowSelection } from './list-row'

import type { Meta, StoryObj } from '@storybook/react-vite'

const MATERIALS = [
	{ name: 'Paint', color: '#b3121b', summary: '2 edits' },
	{ name: 'Glass', color: '#9fb4c0', summary: '1 to check' },
	{ name: 'Chrome', color: '#d4d4d4', summary: undefined },
	{ name: 'Rubber', color: '#1c1c1c', summary: undefined }
]

function Swatch({ color }: { color: string }) {
	return (
		<span
			aria-hidden
			style={{ backgroundColor: color }}
			className="ring-foreground/30 block size-4 rounded-full ring-1"
		/>
	)
}

/**
 * A list rows can be selected in, as Materials is: the swatch is each row's
 * checkbox. Point at a swatch for its ring, tick one to show every ring,
 * shift-click another for the range, Escape to clear.
 */
function Selectable() {
	const names = MATERIALS.map(({ name }) => name)
	const { selected, toggle, clear } = useRowSelection(names)
	return (
		<ListRows selecting={selected.size > 0} onClearSelection={clear}>
			{MATERIALS.map(({ name, color, summary }) => (
				<ListRow
					key={name}
					to="item"
					focusKey={name}
					label={name}
					summary={summary}
					leading={<Swatch color={color} />}
					selection={{
						checked: selected.has(name),
						onToggle: (event) => toggle(name, event)
					}}
				/>
			))}
		</ListRows>
	)
}

/** The row's states, and a row with a handle and an action beside it. */
function States() {
	const dragControls = useDragControls()
	return (
		<ListRows>
			<ListRow
				to="item"
				focusKey="current"
				label="Front"
				description="The opening view"
				leading={<Camera />}
				current
			/>
			<ListRow to="item" focusKey="plain" label="Side" leading={<Camera />} />
			<ListRow
				to="item"
				focusKey="dimmed"
				label="Hidden marker"
				summary="Hidden"
				dimmed
			/>
			<ListRow to="item" focusKey="disabled" label="Unavailable" disabled />
			<ListRow
				to="item"
				focusKey="reorder"
				label="Door handle"
				description="0.42, 1.10, -0.35"
				reorderHandle={
					<ReorderHandle
						name="Door handle"
						hintId="reorder-hint"
						dragControls={dragControls}
						onMove={() => {}}
					/>
				}
				trailing={
					<Button
						variant="ghost"
						size="icon"
						aria-label="Delete Door handle"
						className="shell-focus text-muted-foreground hover:text-destructive size-7 shrink-0"
					>
						<Trash2 aria-hidden className="size-3.5" />
					</Button>
				}
			/>
			<p id="reorder-hint" className="sr-only">
				Use the arrow keys to move.
			</p>
		</ListRows>
	)
}

function View({ variant }: { variant: 'selectable' | 'states' }) {
	const [path, setPath] = useState<string[]>([])
	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="List">
			<DrillDownView id="root">
				{variant === 'selectable' ? <Selectable /> : <States />}
			</DrillDownView>
			<DrillDownView id="item" title="Item">
				<p className="text-muted-foreground text-sm">The row's own view.</p>
			</DrillDownView>
		</DrillDown>
	)
}

const meta = {
	title: 'Publisher/List row',
	component: View,
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<div className="shell-panel w-[21rem] p-4">
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof View>

export default meta
type Story = StoryObj<typeof meta>

export const SelectableRows: Story = { args: { variant: 'selectable' } }
export const RowStates: Story = { args: { variant: 'states' } }
