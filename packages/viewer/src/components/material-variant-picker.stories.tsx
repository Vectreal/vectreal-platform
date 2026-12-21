import { useState } from 'react'

import CameraControls from './camera-controls'
import { CHROME_PLACEMENT } from './chrome-classes'
import MaterialVariantPicker from './material-variant-picker'

import type { Meta, StoryObj } from '@storybook/react-vite'

const CHAIR = ['Mango Velvet', 'Peacock Velvet']
const THREE = ['Oak', 'Walnut', 'Black ash']
const LONG = [
	'Mystere Mango Velvet, stain-resistant',
	'Mystere Peacock Velvet, stain-resistant'
]
const FIVE = ['Oak', 'Walnut', 'Black ash', 'White oak', 'Smoked oak']

/** Holds the variant the way the viewer would, from its own events. */
const Stage = ({
	variants,
	theme,
	initial,
	width,
	withCameras
}: {
	variants: string[]
	theme: 'light' | 'dark'
	/** Null for the model's own materials. */
	initial: null | string
	/** The viewer's width, which decides whether the track fits. */
	width: number
	/** Stacks the camera switcher below, as a scene with both shows them. */
	withCameras?: boolean
}) => {
	const [shown, setShown] = useState(initial)
	const [cameraId, setCameraId] = useState('hero')
	return (
		<div
			className={
				theme === 'dark'
					? 'viewer dark relative h-[360px] bg-zinc-900'
					: 'viewer light relative h-[360px] bg-zinc-100'
			}
			style={{ width }}
		>
			<div className={CHROME_PLACEMENT.bottomCenter}>
				<MaterialVariantPicker
					variants={variants}
					shown={shown}
					onSelect={setShown}
				/>
				{withCameras ? (
					<CameraControls
						className={CHROME_PLACEMENT.cameraControls}
						cameras={[
							{ cameraId: 'hero', name: 'Hero' },
							{ cameraId: 'detail', name: 'Detail' }
						]}
						activeCameraId={cameraId}
						onSelect={setCameraId}
					/>
				) : null}
			</div>
		</div>
	)
}

const meta = {
	title: 'Viewer/Material Variant Picker',
	component: Stage,
	tags: ['autodocs'],
	parameters: {
		// Each story scopes its own viewer theme; the shared light/dark
		// decorator would render it twice.
		dualTheme: false,
		layout: 'centered',
		docs: {
			description: {
				component:
					'The viewer’s picker between a model’s material variants, drawn when the author turns it on and the model has two or more. A track with the chosen segment filled while the variants fit; the camera switcher’s stepper for more than three, or names wider than the row.'
			}
		}
	},
	args: { variants: CHAIR, theme: 'light', initial: 'Mango Velvet', width: 480 }
} satisfies Meta<typeof Stage>

export default meta

type Story = StoryObj<typeof meta>

export const TwoVariants: Story = {}

export const TwoVariantsDark: Story = { args: { theme: 'dark' } }

export const ThreeVariants: Story = {
	args: { variants: THREE, initial: 'Walnut' }
}

export const ThreeVariantsDark: Story = {
	args: { variants: THREE, initial: 'Walnut', theme: 'dark' }
}

export const OwnMaterials: Story = { args: { initial: null } }

export const NamesTooLongForTheRow: Story = {
	args: { variants: LONG, initial: LONG[0] }
}

export const NamesTooLongDark: Story = {
	args: { variants: LONG, initial: LONG[0], theme: 'dark' }
}

export const OnAPhone: Story = { args: { width: 300 } }

export const FiveVariants: Story = {
	args: { variants: FIVE, initial: 'Black ash' }
}

export const FiveVariantsDark: Story = {
	args: { variants: FIVE, initial: 'Black ash', theme: 'dark' }
}

export const AboveTheCameraSwitcher: Story = { args: { withCameras: true } }

export const AboveTheCameraSwitcherDark: Story = {
	args: { withCameras: true, theme: 'dark' }
}
