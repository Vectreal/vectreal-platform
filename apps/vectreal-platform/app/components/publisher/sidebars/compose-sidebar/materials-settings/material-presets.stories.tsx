import { VectrealViewer, type ViewerInteractionEvent } from '@vctrl/viewer'
import { useCallback, useEffect, useState } from 'react'
import {
	CanvasTexture,
	CircleGeometry,
	Group,
	Mesh,
	MeshPhysicalMaterial,
	MeshStandardMaterial,
	NearestFilter,
	SphereGeometry,
	SRGBColorSpace
} from 'three'

import { MATERIAL_PRESETS } from '../../../../../lib/domain/scene/material-edit'
import { previewMaterialPatch } from '../../../../../lib/domain/scene/material-preview'

import type { Meta, StoryObj } from '@storybook/react-vite'

/**
 * The preset spheres the Materials tool shows as thumbnails, rendered through
 * the viewer itself so they match what it draws.
 * `scripts/render-lighting-thumbnails.ts materials` screenshots this story
 * once per preset.
 *
 * Each sphere takes its preset through `previewMaterialPatch`, the one place
 * a patch becomes three's values. Grey for the surfaces whose color is the
 * model's own, a mid red for car paint, and glass in front of a checker, so
 * its see-through reads.
 */
const meta = {
	title: 'Viewer/Material presets',
	parameters: {
		layout: 'fullscreen',
		// One frame, captured as it is: no theme pair around it.
		dualTheme: false,
		chromatic: { disableSnapshot: true }
	}
} satisfies Meta

export default meta

type PresetId = (typeof MATERIAL_PRESETS)[number]['id']

const BASE_COLORS: Partial<Record<PresetId, string>> = {
	'car-paint': '#a3201c'
}

/**
 * A small checker for glass to be seen through, on a disc behind the sphere
 * that its outline hides, so the pattern shows only through the glass.
 */
function checker() {
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = 8
	const context = canvas.getContext('2d')
	if (context) {
		for (let y = 0; y < 8; y++) {
			for (let x = 0; x < 8; x++) {
				context.fillStyle = (x + y) % 2 ? '#c4c4c9' : '#7a7a80'
				context.fillRect(x, y, 1, 1)
			}
		}
	}
	const texture = new CanvasTexture(canvas)
	texture.magFilter = NearestFilter
	texture.colorSpace = SRGBColorSpace
	return texture
}

function presetModel(id: PresetId) {
	const preset = MATERIAL_PRESETS.find((each) => each.id === id)!
	const material = new MeshPhysicalMaterial({
		color: BASE_COLORS[id] ?? '#9a9aa0'
	})
	previewMaterialPatch([material], preset.patch)
	material.transparent = preset.patch.alphaMode === 'BLEND'
	const sphere = new Mesh(new SphereGeometry(0.5, 128, 64), material)
	sphere.position.set(0, 0.5, 0)
	const model = new Group()
	model.add(sphere)
	if (material.transparent) {
		const backdrop = new Mesh(
			new CircleGeometry(0.45, 64),
			new MeshStandardMaterial({ map: checker(), roughness: 1 })
		)
		backdrop.position.set(0, 0.5, -0.55)
		model.add(backdrop)
	}
	return model
}

/**
 * Marks the page `data-reference-ready` once the viewer has framed the
 * sphere, which the capture script waits for. As the lighting reference does
 * for a frame with no ground to bake.
 */
function Sphere({ id }: { id: PresetId }) {
	const [model] = useState(() => presetModel(id))
	const [framed, setFramed] = useState(false)

	// A new frame is not ready until it says so.
	useEffect(() => {
		delete document.body.dataset.referenceReady
	}, [])
	useEffect(() => {
		if (framed) document.body.dataset.referenceReady = 'true'
	}, [framed])

	// Stable, so the viewer keeps one registration for the frame's life.
	const onInteractionEvent = useCallback((event: ViewerInteractionEvent) => {
		if (event.type === 'viewer_ready') setFramed(true)
	}, [])

	return (
		<div style={{ width: 320, height: 320 }}>
			<VectrealViewer
				model={model}
				lighting={{
					environment: { map: 'studio-soft' },
					background: { type: 'none' }
				}}
				cameraOptions={{
					activeCameraId: 'reference',
					cameras: [
						{
							cameraId: 'reference',
							name: 'Reference',
							// Close enough that one sphere fills about half the frame.
							position: [0, 0.5, 0.8],
							target: [0, 0.5, 0]
						}
					]
				}}
				controlsOptions={{ enabled: false }}
				onInteractionEvent={onInteractionEvent}
			/>
		</div>
	)
}

export const Preset: StoryObj<{ preset: PresetId }> = {
	argTypes: {
		preset: {
			control: 'select',
			options: MATERIAL_PRESETS.map(({ id }) => id)
		}
	},
	args: { preset: 'rubber' },
	render: ({ preset }) => <Sphere key={preset} id={preset} />
}
