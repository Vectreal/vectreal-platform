import { ENVIRONMENT_KEYS, LIGHTING_SETUPS } from '@vctrl/core'
import { useState } from 'react'

import { MATERIAL_PRESETS } from '../../../lib/domain/scene/material-edit'
import { materialPresetThumbnail } from '../../../lib/domain/scene/material-preset-thumbnails'
import {
	environmentThumbnail,
	lightingSetupThumbnail
} from '../../../lib/lighting/lighting-thumbnails'
import { ThumbnailGrid } from './thumbnail-grid'

import type { Meta, StoryObj } from '@storybook/react-vite'

/**
 * The choice between looks the Lighting and Materials tools share: at rest
 * with none chosen, with one chosen (its label filled), with each tool's own
 * pictures, and in a narrow panel. A press chooses another.
 */
const CONTENT = {
	'Lighting setups': LIGHTING_SETUPS.map((setup) => ({
		value: setup.id as string,
		label: setup.label,
		src: lightingSetupThumbnail(setup.id)
	})),
	'Studio environments': ENVIRONMENT_KEYS.filter((key) =>
		key.startsWith('studio-')
	).map((key) => ({
		value: key as string,
		label: key.split('-').slice(1).join(' '),
		src: environmentThumbnail(key)
	})),
	'Material presets': MATERIAL_PRESETS.map(({ id, label }) => ({
		value: id as string,
		label,
		src: materialPresetThumbnail(id)
	}))
}

function Grid({
	content,
	initial,
	width = 336
}: {
	content: keyof typeof CONTENT
	initial?: string
	width?: number
}) {
	const [value, setValue] = useState(initial)
	return (
		<div className="shell-panel p-4" style={{ width }}>
			<ThumbnailGrid
				label={content}
				options={CONTENT[content]}
				value={value}
				onSelect={setValue}
			/>
		</div>
	)
}

const meta = {
	title: 'Publisher/Thumbnail grid',
	component: Grid,
	parameters: { layout: 'padded' }
} satisfies Meta<typeof Grid>

export default meta
type Story = StoryObj<typeof meta>

export const Rest: Story = { args: { content: 'Lighting setups' } }

export const Chosen: Story = {
	args: { content: 'Lighting setups', initial: LIGHTING_SETUPS[1].id }
}

export const Environments: Story = {
	args: { content: 'Studio environments', initial: 'studio-soft' }
}

export const MaterialPresets: Story = {
	args: { content: 'Material presets', initial: 'car-paint' }
}

/** At 240 px, where the labels truncate. */
export const Narrow: Story = {
	args: { content: 'Material presets', initial: 'polished-metal', width: 240 }
}
