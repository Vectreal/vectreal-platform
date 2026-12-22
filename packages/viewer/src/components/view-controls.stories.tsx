import { useState } from 'react'

import { CHROME_PLACEMENT } from './chrome-classes'
import FullscreenControl from './fullscreen-control'
import ViewControls from './view-controls'

import type { ViewControlsProps } from './view-controls'
import type { Meta, StoryObj } from '@storybook/react-vite'

/** The corner stack as the viewer draws it, at a phone's width. */
const Stage = ({
	keys,
	theme,
	height
}: {
	keys: ViewControlsProps['keys']
	theme: 'light' | 'dark'
	height: number
}) => {
	const [stage, setStage] = useState<HTMLDivElement | null>(null)
	return (
		<div
			ref={setStage}
			style={{ height }}
			className={
				theme === 'dark'
					? 'viewer dark relative w-[375px] bg-zinc-900'
					: 'viewer light relative w-[375px] bg-zinc-100'
			}
		>
			<div className={CHROME_PLACEMENT.cornerStack}>
				<ViewControls keys={keys} onPress={() => undefined} stage={stage} />
				<FullscreenControl target={document.body} />
			</div>
		</div>
	)
}

const meta = {
	title: 'Viewer/View Controls',
	component: Stage,
	tags: ['autodocs'],
	parameters: {
		dualTheme: false,
		layout: 'centered',
		docs: {
			description: {
				component:
					'Zoom, turn and reset buttons at the right edge, for visitors who cannot drag, pinch or scroll. Each press moves the view as far as the matching key; a group the camera does not allow is left out.'
			}
		}
	},
	args: {
		keys: { zoom: true, rotate: true, home: true },
		theme: 'light',
		height: 480
	}
} satisfies Meta<typeof Stage>

export default meta

type Story = StoryObj<typeof meta>

export const AllButtons: Story = {}

export const DarkMode: Story = { args: { theme: 'dark' } }

export const ZoomOff: Story = {
	args: { keys: { zoom: false, rotate: true, home: true } }
}

/** A 16:9 embed on a phone: two columns. */
export const ShortStage: Story = { args: { height: 211 } }
