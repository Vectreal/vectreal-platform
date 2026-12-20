import { Button } from '@shared/components/ui/button'
import { Camera, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { DrillDown, DrillDownView } from './drill-down'
import { List, ListItem, useListSelection } from './list-item'

import type { Meta, StoryObj } from '@storybook/react-vite'

/*
  Every capability of the Publisher's list item against every state, in both
  themes (`references/controls.md`, Stories): one story per capability, each a
  column of every state. Hover, focus and dragging are
  held with the data attributes the styles also read, so each is captured
  still. A capability a state does not apply to (selected without selection,
  dragging without a handle) leaves its cell empty.
*/

function Swatch({ color }: { color: string }) {
	return (
		<span
			aria-hidden
			style={{ backgroundColor: color }}
			className="ring-foreground/30 block size-4 rounded-full ring-1"
		/>
	)
}

function Delete({ name }: { name: string }) {
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={`Delete ${name}`}
			className="shell-focus text-muted-foreground hover:text-destructive group-data-[current]/item:text-background/70 size-7 shrink-0 pointer-coarse:size-11"
		>
			<Trash2 aria-hidden className="size-3.5" />
		</Button>
	)
}

interface Capability {
	selection?: boolean
	reorder?: boolean
	sequence?: boolean
	toggle?: boolean
	action?: boolean
	leading?: ReactNode
	description?: string
	summary?: string
}

const CAPABILITIES: Record<string, Capability> = {
	Plain: { leading: <Camera />, summary: 'Opening view' },
	Selectable: {
		selection: true,
		leading: <Swatch color="#b3121b" />,
		summary: '2 edits'
	},
	Reorder: { reorder: true, leading: <Camera />, description: 'Front' },
	Sequence: { sequence: true, description: '0.42, 1.10, -0.35' },
	Toggle: {
		toggle: true,
		leading: <Swatch color="#ffd9a0" />,
		description: '45° right · 35° up'
	},
	Action: { action: true, description: '0.42, 1.10, -0.35' },
	Everything: {
		selection: true,
		reorder: true,
		sequence: true,
		toggle: true,
		action: true,
		leading: <Swatch color="#9fb4c0" />,
		description: 'A long second line that truncates in a narrow panel',
		summary: '1 to check'
	}
}

interface State {
	attributes?: Record<string, true>
	selected?: boolean
	current?: boolean
	disabled?: boolean
	dimmed?: string
	/** Applies only to items with this capability. */
	needs?: keyof Capability
}

const STATES: Record<string, State> = {
	Rest: {},
	Hover: { attributes: { 'data-hover': true } },
	Focus: { attributes: { 'data-focus': true } },
	Selected: { selected: true, needs: 'selection' },
	Current: { current: true },
	'Selected + current': { selected: true, current: true, needs: 'selection' },
	Dragging: { attributes: { 'data-dragging': true }, needs: 'reorder' },
	Disabled: { disabled: true },
	Dimmed: { dimmed: 'hidden' }
}

function Item({
	name,
	capability,
	state
}: {
	name: string
	capability: Capability
	state: State
}) {
	const [on, setOn] = useState(true)
	const item = (
		<ListItem
			id={name}
			open={{ to: 'item', focusKey: name }}
			label={name}
			description={capability.description}
			summary={capability.summary}
			leading={capability.leading}
			selection={
				capability.selection
					? { selected: state.selected ?? false, onToggle: () => {} }
					: undefined
			}
			sequence={capability.sequence ? 2 : undefined}
			toggle={
				capability.toggle
					? { checked: on, onCheckedChange: setOn, label: `${name} on` }
					: undefined
			}
			action={capability.action ? <Delete name={name} /> : undefined}
			current={state.current}
			disabled={state.disabled}
			dimmed={state.dimmed}
			{...state.attributes}
		/>
	)
	return capability.reorder ? (
		<List reorder={{ onReorder: () => null, announce: () => {} }}>{item}</List>
	) : (
		<List>{item}</List>
	)
}

/** One capability in every state, each state named beside it. */
function Column({ capability, width }: { capability: string; width: number }) {
	return (
		<div
			className="grid items-center gap-x-4 gap-y-2"
			style={{ gridTemplateColumns: `7rem ${width}px` }}
		>
			{Object.entries(STATES).map(([name, state]) => {
				const applies =
					state.needs === undefined || CAPABILITIES[capability][state.needs]
				return (
					<div key={name} className="contents">
						<span className="text-label-xs text-muted-foreground">{name}</span>
						<div>
							{applies ? (
								<Item
									name={capability}
									capability={CAPABILITIES[capability]}
									state={state}
								/>
							) : (
								<span className="text-label-xs text-muted-foreground">
									Not applicable
								</span>
							)}
						</div>
					</div>
				)
			})}
		</div>
	)
}

const MATERIALS = [
	{ name: 'Paint', color: '#b3121b', summary: '2 edits' },
	{ name: 'Glass', color: '#9fb4c0', summary: '1 to check' },
	{ name: 'Chrome', color: '#d4d4d4' },
	{ name: 'Rubber', color: '#1c1c1c' },
	{ name: 'Fabric', color: '#6c6c6c' }
]

/**
 * Selection, as Materials uses it: tick a swatch, shift-press another for the
 * range, Cmd or Ctrl and a press anywhere on an item, Escape to clear.
 */
function Selecting() {
	const names = MATERIALS.map(({ name }) => name)
	const { selected, toggle, clear } = useListSelection(names)
	return (
		<List selection={{ selecting: selected.size > 0, onClear: clear }}>
			{MATERIALS.map(({ name, color, summary }) => (
				<ListItem
					key={name}
					open={{ to: 'item', focusKey: name }}
					label={name}
					summary={summary}
					leading={<Swatch color={color} />}
					selection={{
						selected: selected.has(name),
						onToggle: (event) => toggle(name, event)
					}}
				/>
			))}
		</List>
	)
}

/**
 * Reorder: drag a handle, or focus it and use the arrows, Home and End, or
 * Space for the moves as a menu.
 */
function Reordering() {
	const [order, setOrder] = useState(['Front', 'Side', 'Top', 'Detail'])
	const [said, setSaid] = useState('')
	return (
		<>
			<List
				reorder={{
					onReorder: (next, moved) => {
						if (next.join() === order.join()) return null
						setOrder(next)
						return { position: next.indexOf(moved) + 1, total: next.length }
					},
					announce: setSaid
				}}
			>
				{order.map((name, at) => (
					<ListItem
						key={name}
						id={name}
						open={{ to: 'item', focusKey: name }}
						label={name}
						sequence={at + 1}
						leading={<Camera />}
					/>
				))}
			</List>
			<p role="status" className="text-muted-foreground mt-3 text-xs">
				{said}
			</p>
		</>
	)
}

function View({ children }: { children: ReactNode }) {
	const [path, setPath] = useState<string[]>([])
	return (
		<DrillDown path={path} onPathChange={setPath} rootTitle="List">
			<DrillDownView id="root">{children}</DrillDownView>
			<DrillDownView id="item" title="Item">
				<p className="text-muted-foreground text-sm">The item's own view.</p>
			</DrillDownView>
		</DrillDown>
	)
}

const meta = {
	title: 'Publisher/List item',
	parameters: { layout: 'padded' }
} satisfies Meta

export default meta

const panel = (children: ReactNode) => (
	<div className="shell-panel w-max p-4">
		<View>{children}</View>
	</div>
)

/** Every state of one capability, at the Publisher panel's width. */
const column = (capability: string, width = 300): StoryObj => ({
	render: () => panel(<Column capability={capability} width={width} />)
})

export const Plain = column('Plain')
export const Selectable = column('Selectable')
export const Reorders = column('Reorder')
export const Sequence = column('Sequence')
export const Toggle = column('Toggle')
export const Action = column('Action')
export const Everything = column('Everything')
/** Every capability at once at 240 px, where the summary gives way first. */
export const Narrow = column('Everything', 240)

export const Selection: StoryObj = {
	render: () => (
		<div className="shell-panel w-[21rem] p-4">
			<View>
				<Selecting />
			</View>
		</div>
	)
}

export const Reorder: StoryObj = {
	render: () => (
		<div className="shell-panel w-[21rem] p-4">
			<View>
				<Reordering />
			</View>
		</div>
	)
}
