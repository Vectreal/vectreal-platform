import {
	BAKED_LIGHTMAP_USER_DATA,
	bakedLightsSignature,
	describeAnimationClips,
	LIGHTING_SETUPS,
	lightDirection,
	litLights,
	resolveLighting,
	type LightingSettings,
	type LightingSetupId,
	type ResolvedLighting
} from '@vctrl/core'
import { fn } from 'storybook/test'
import {
	AnimationClip,
	BoxGeometry,
	Color,
	DataTexture,
	Group,
	Mesh,
	MeshStandardMaterial,
	NumberKeyframeTrack,
	SphereGeometry,
	VectorKeyframeTrack
} from 'three'

import {
	InfoPopover,
	InfoPopoverCloseButton,
	InfoPopoverContent,
	InfoPopoverText,
	InfoPopoverTrigger
} from './components'
import {
	defaultControlsOptions,
	defaultEnvOptions,
	defaultShadowsOptions
} from './components/scene'
import VectrealViewer from './vectreal-viewer'

import type { VectrealViewerProps } from './vectreal-viewer'
import type { Meta, StoryObj } from '@storybook/react-vite'
const meta = {
	title: 'Viewer/Vectreal Viewer',
	component: VectrealViewer,
	tags: ['autodocs'],
	parameters: {
		// These scope their own theme and mount a WebGL canvas; the shared
		// light/dark decorator would render each one twice.
		dualTheme: false,
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Render interactive 3D content with built-in controls, post-processing, and optional UI overlays.'
			}
		}
	},
	decorators: [
		(Story) => (
			<div style={{ height: '80vh' }}>
				<Story />
			</div>
		)
	],
	args: {
		onCommandExecutorReady: fn(),
		theme: 'system',
		controlsOptions: { ...defaultControlsOptions, autoRotate: false },
		envOptions: defaultEnvOptions
	},
	render: (args) => (
		<VectrealViewer {...args}>
			<ambientLight intensity={0.8} />
			<directionalLight position={[3, 4, 2]} intensity={1.4} />
			<mesh castShadow receiveShadow rotation={[0.2, 0.4, 0]}>
				<boxGeometry args={[1.2, 1.2, 1.2]} />
				<meshStandardMaterial color="#60a5fa" metalness={0.3} roughness={0.4} />
			</mesh>
		</VectrealViewer>
	)
} satisfies Meta<typeof VectrealViewer>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

/**
 * The default loader while the host is still loading the model: no model and
 * no children, so the viewer shows the host's `loadProgress`. Once a model
 * arrives the loader moves to the viewer's own "Preparing the scene".
 */
export const LoadingProgress: Story = {
	args: {
		loadProgress: {
			phase: 'fetching',
			bytes: { loaded: 4.2 * 1024 * 1024, total: 13 * 1024 * 1024 }
		}
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * Stacked blocks give ambient occlusion creases to darken and a footprint for
 * the ground bake, so both read at the opening view. One instance per story,
 * built at module scope: a stable identity for the same reason as the animated
 * model below, and never one object in two stories' scenes, since an Object3D
 * can only have one parent.
 */
const createOcclusionModel = () => {
	const model = new Group()
	model.name = 'OcclusionBlocks'
	const material = new MeshStandardMaterial({
		color: '#e4e4e7',
		roughness: 0.6
	})
	for (const { width, height, y, offset } of [
		{ width: 1.6, height: 0.4, y: 0.2, offset: 0 },
		{ width: 0.8, height: 0.8, y: 0.8, offset: 0 },
		{ width: 0.4, height: 0.4, y: 0.6, offset: 0.5 }
	]) {
		const block = new Mesh(new BoxGeometry(width, height, width), material)
		block.position.set(offset, y, offset)
		model.add(block)
	}
	return model
}

// The captured frame depends on how many frames the AO and the edge
// accumulation have run by the time Chromatic shoots, which is wall-clock
// time, so every build would diff. Same reason as the animated story below.
const timeDependentCapture = { chromatic: { disableSnapshot: true } }

/**
 * Shadows with N8AO on. At rest the AO noise settles as frames accumulate;
 * compare a still frame with one mid-orbit. Set `aoAtRest` in the shadow
 * options to skip AO while orbiting.
 */
export const AmbientOcclusion: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createOcclusionModel(),
		shadowsOptions: { ...defaultShadowsOptions, enabled: true, ao: true }
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * A stage behind the model: the environment still lights it, and the baked
 * shadow lands on a flat color the viewer paints behind its canvas, rather
 * than on whatever page the viewer sits on.
 */
export const StageBackdrop: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createOcclusionModel(),
		envOptions: {
			...defaultEnvOptions,
			background: false,
			backdrop: { type: 'color', color: '#f4f4f5' }
		},
		shadowsOptions: { ...defaultShadowsOptions, enabled: true }
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * A stage that shades from top to bottom, the gradient form of the same
 * backdrop.
 */
export const StageGradient: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createOcclusionModel(),
		envOptions: {
			...defaultEnvOptions,
			background: false,
			backdrop: { type: 'gradient', top: '#fafafa', bottom: '#d4d4d8' }
		},
		shadowsOptions: { ...defaultShadowsOptions, enabled: true }
	},
	render: (args) => <VectrealViewer {...args} />
}

/** Blocks for self-shadow, and a sphere whose highlights show each light. */
const createLightingModel = () => {
	const model = createOcclusionModel()
	const sphere = new Mesh(
		new SphereGeometry(0.3, 64, 32),
		new MeshStandardMaterial({ color: '#d4d4d8', roughness: 0.25 })
	)
	sphere.position.set(-0.45, 0.7, 0.45)
	model.add(sphere)
	return model
}

/**
 * Three studio lights. Every shadow comes from them: the key's direction and
 * size shape the ground shadow and the model's own, the fill lifts the shadow
 * side, and the rim draws an edge from behind.
 */
export const StudioLights: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createLightingModel(),
		envOptions: undefined,
		lighting: {
			environment: { map: 'studio-soft', intensity: 0.8 },
			lights: [
				{ role: 'key', azimuth: 40, elevation: 45, size: 15, intensity: 0.7 },
				{ role: 'fill', azimuth: -60, elevation: 25, size: 60, intensity: 0.2 },
				{ role: 'rim', azimuth: 170, elevation: 30, size: 10, intensity: 0.5 }
			],
			ground: { enabled: true },
			background: { type: 'color', color: '#f4f4f5' }
		}
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * No studio light: the environment alone lights the model, and the ground
 * shows only where the model hides the sky from it.
 */
export const EnvironmentOnly: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createLightingModel(),
		envOptions: undefined,
		lighting: {
			environment: { map: 'outdoor-overcast' },
			ground: { enabled: true },
			background: { type: 'color', color: '#f4f4f5' }
		}
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * A lighting reference, the way an HDR is read on set: a chrome ball shows the
 * environment and where its lights sit, a matte grey ball and block show each
 * light's direction, softness and shadow.
 */
const createReferenceModel = () => {
	const model = new Group()
	const chrome = new Mesh(
		new SphereGeometry(0.35, 96, 48),
		new MeshStandardMaterial({
			color: '#ffffff',
			metalness: 1,
			roughness: 0.04
		})
	)
	chrome.position.set(-0.45, 0.35, 0)
	const matte = new Mesh(
		new SphereGeometry(0.35, 96, 48),
		new MeshStandardMaterial({ color: '#9a9a9e', roughness: 0.9 })
	)
	matte.position.set(0.45, 0.35, 0)
	const block = new Mesh(
		new BoxGeometry(0.3, 0.7, 0.3),
		new MeshStandardMaterial({ color: '#b8b8bc', roughness: 0.7 })
	)
	block.position.set(0, 0.35, -0.55)
	for (const mesh of [chrome, matte, block]) {
		mesh.castShadow = true
		mesh.receiveShadow = true
	}
	model.add(chrome, matte, block)
	return model
}

/**
 * Every lighting setup on the reference model. A light's highlight on the
 * chrome ball should sit on the reflection of the map's own light it stands
 * on, and the shadows should fall away from it.
 */
export const LightingSetups: StoryObj<
	VectrealViewerProps & { setup: LightingSetupId }
> = {
	parameters: timeDependentCapture,
	argTypes: {
		setup: {
			control: 'select',
			options: LIGHTING_SETUPS.map((setup) => setup.id)
		}
	},
	args: {
		model: createReferenceModel(),
		envOptions: undefined,
		setup: 'soft-studio',
		// Close and slightly above, as a reference shot is framed.
		cameraOptions: {
			activeCameraId: 'reference',
			cameras: [
				{
					cameraId: 'reference',
					name: 'Reference',
					position: [0, 0.55, 1.6],
					target: [0, 0.12, 0]
				}
			]
		}
	},
	render: ({ setup, ...args }) => {
		const { lighting } = LIGHTING_SETUPS.find(({ id }) => id === setup)!
		return (
			<VectrealViewer
				{...args}
				lighting={{
					...lighting,
					background: { type: 'environment', intensity: 1, blur: 0.6 }
				}}
			/>
		)
	}
}

const BAKED_LIGHTING: LightingSettings = {
	environment: { map: 'studio-soft', intensity: 0.8 },
	lights: [
		{ role: 'key', azimuth: 60, elevation: 25, size: 10, intensity: 1.5 },
		{ role: 'fill', azimuth: -70, elevation: 15, size: 40, intensity: 0.3 }
	],
	background: { type: 'color', color: '#f4f4f5' }
}

/*
  The light map the publish bake writes for a sphere, worked out here instead
  of raytraced: a sphere cannot shadow itself, so each texel's light is the
  lights' strength by the cosine to its normal, in SphereGeometry's own UVs.
*/
function sphereLightmap(lighting: ResolvedLighting, size = 128) {
	const lights = litLights(lighting)
	const scale = lights.reduce((sum, light) => {
		const { r, g, b } = new Color(light.color)
		return sum + light.intensity * Math.max(r, g, b)
	}, 0)
	const data = new Uint8Array(size * size * 4)
	for (let row = 0; row < size; row++) {
		for (let column = 0; column < size; column++) {
			const phi = ((column + 0.5) / size) * 2 * Math.PI
			const theta = (1 - (row + 0.5) / size) * Math.PI
			const normal = [
				-Math.cos(phi) * Math.sin(theta),
				Math.cos(theta),
				Math.sin(phi) * Math.sin(theta)
			]
			const light = [0, 0, 0]
			for (const entry of lights) {
				const [x, y, z] = lightDirection(entry, lighting.environment.rotation)
				const facing = Math.max(
					normal[0] * x + normal[1] * y + normal[2] * z,
					0
				)
				const { r, g, b } = new Color(entry.color)
				;[r, g, b].forEach((channel, c) => {
					light[c] += entry.intensity * channel * facing
				})
			}
			const i = (row * size + column) * 4
			light.forEach((value, c) => {
				data[i + c] = Math.round(Math.sqrt(value / scale) * 255)
			})
			data[i + 3] = 255
		}
	}
	const texture = new DataTexture(data, size, size)
	texture.needsUpdate = true
	return { texture, scale }
}

const createBakedLightsSphere = (baked: boolean) => {
	const lighting = resolveLighting({ lighting: BAKED_LIGHTING })
	const material = new MeshStandardMaterial({
		color: '#b8b8bc',
		roughness: 0.9
	})
	if (baked) {
		const { texture, scale } = sphereLightmap(lighting)
		material.lightMap = texture
		material.lightMapIntensity = 0
		material.userData[BAKED_LIGHTMAP_USER_DATA] = {
			scale,
			signature: bakedLightsSignature(lighting)
		}
	}
	return new Group().add(new Mesh(new SphereGeometry(0.5, 96, 48), material))
}

/**
 * Baked lights against live ones: the right sphere carries the light map
 * publishing bakes, the left is lit live. They should read the same, the
 * baked one without live shadow maps and with its highlights still live.
 */
export const BakedLights: Story = {
	parameters: timeDependentCapture,
	render: (args) => (
		<div style={{ display: 'flex', height: '100%' }}>
			{[false, true].map((baked) => (
				<div key={String(baked)} style={{ flex: 1 }}>
					<VectrealViewer
						{...args}
						model={createBakedLightsSphere(baked)}
						envOptions={undefined}
						lighting={BAKED_LIGHTING}
					/>
				</div>
			))}
		</div>
	)
}

const LOCAL_LIGHTING: LightingSettings = {
	...BAKED_LIGHTING,
	environment: { map: 'studio-soft', intensity: 0.3 },
	bake: { lights: true },
	localLights: [
		{
			id: 'warm-glow',
			type: 'glow',
			position: [-0.75, 0.7, 0.45],
			color: '#ffb36b',
			intensity: 2,
			reach: 1.6
		},
		{
			id: 'blue-spot',
			type: 'spot',
			position: [0.4, 1.8, 0.7],
			target: [0, 0.5, 0],
			color: '#7fb2ff',
			intensity: 3,
			reach: 3,
			beam: 30,
			softness: 0.4
		}
	]
}

/**
 * Local lights over live and baked studio lights: a warm Glow to the left and
 * a narrow blue Spot from above. The light map stands in for the studio lights
 * only, so both spheres should show the two local lights alike, and neither
 * casts a shadow.
 */
export const LocalLights: Story = {
	parameters: timeDependentCapture,
	render: (args) => (
		<div style={{ display: 'flex', height: '100%' }}>
			{[false, true].map((baked) => (
				<div key={String(baked)} style={{ flex: 1 }}>
					<VectrealViewer
						{...args}
						model={createBakedLightsSphere(baked)}
						envOptions={undefined}
						lighting={LOCAL_LIGHTING}
					/>
				</div>
			))}
		</div>
	)
}

/**
 * A scene saved before `lighting`, with the publisher's angled "Studio" shadow.
 * Its shadow's light becomes the key and now lights the model from the side
 * its shadow falls away from.
 */
export const LegacyAngledShadow: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createLightingModel(),
		envOptions: {
			...defaultEnvOptions,
			backdrop: { type: 'color', color: '#f4f4f5' }
		},
		shadowsOptions: {
			...defaultShadowsOptions,
			enabled: true,
			opacity: 0.9,
			light: { ambient: 0.3, radius: 0.8, position: [2, 3, 2] }
		}
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * The same scene with AO held for rest: orbiting costs nothing extra, and the
 * occlusion drops out while moving and settles back in once the view stops.
 */
export const AmbientOcclusionAtRest: Story = {
	parameters: timeDependentCapture,
	args: {
		model: createOcclusionModel(),
		shadowsOptions: {
			...defaultShadowsOptions,
			enabled: true,
			ao: true,
			aoAtRest: true
		}
	},
	render: (args) => <VectrealViewer {...args} />
}

/**
 * Built in code rather than loaded from a fixture: there is no animated model
 * anywhere in `packages/`, and committing a binary to drive one story is a poor
 * trade. Module scope keeps the identity stable, which matters because the
 * runtime rebuilds its mixer whenever the model changes.
 */
const animatedModel = new Mesh(
	new BoxGeometry(1.2, 1.2, 1.2),
	new MeshStandardMaterial({ color: '#60a5fa', metalness: 0.3, roughness: 0.4 })
)
animatedModel.name = 'AnimatedCube'

const animatedClips = [
	new AnimationClip('Spin', 4, [
		new NumberKeyframeTrack('.rotation[y]', [0, 4], [0, Math.PI * 2])
	]),
	new AnimationClip('Hover', 2, [
		new VectorKeyframeTrack(
			'.position',
			[0, 1, 2],
			[0, 0, 0, 0, 0.6, 0, 0, 0, 0]
		)
	])
]

// Ids are derived, never hand-written: they carry a digest of the clip name, so
// a literal here would silently fail to match and the scene would sit still.
const animatedClipConfigs = describeAnimationClips(animatedClips).map(
	(descriptor, order) => ({
		clipId: descriptor.clipId,
		sourceName: descriptor.name,
		sourceIndex: descriptor.index,
		enabled: true,
		order,
		loop: order === 1 ? ('ping_pong' as const) : ('repeat' as const),
		timeScale: 1,
		startOffset: 0
	})
)

export const Animated: Story = {
	parameters: {
		// Chromatic pauses CSS and SMIL animation, but not requestAnimationFrame,
		// which is what r3f's loop and the mixer run on. The captured frame would
		// depend on wall-clock time between mount and capture, so every build would
		// diff. Behavior is covered by the playback unit tests and viewer-e2e.
		chromatic: { disableSnapshot: true }
	},
	args: {
		model: animatedModel,
		animations: animatedClips,
		animationOptions: {
			enabled: true,
			mode: 'simultaneous',
			autoplay: true,
			loopSequence: false,
			showControls: true,
			clips: animatedClipConfigs
		}
	},
	render: (args) => (
		<VectrealViewer {...args}>
			<ambientLight intensity={0.8} />
			<directionalLight position={[3, 4, 2]} intensity={1.4} />
		</VectrealViewer>
	)
}

/**
 * A cube gives occlusion something to hide behind: markers on the far face sit
 * behind a full model depth from the opening view, so the fade is visible
 * without touching the controls.
 */
const createHotspotModel = (name: string) => {
	const mesh = new Mesh(
		new BoxGeometry(1.2, 1.2, 1.2),
		new MeshStandardMaterial({
			color: '#60a5fa',
			metalness: 0.3,
			roughness: 0.4
		})
	)
	mesh.name = name
	return mesh
}

const hotspotModel = createHotspotModel('HotspotCube')

/**
 * A data URI keeps the story self-contained: the `image` and `svg` presets take
 * a `payloadUrl`, and a story that reached for a hosted file would render an
 * empty frame the day that file moved.
 */
const markSvg = `data:image/svg+xml;utf8,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#fc6c18"><path d="M12 2 15 9l7 .6-5.3 4.6L18.3 21 12 17.3 5.7 21l1.6-6.8L2 9.6 9 9z"/></svg>'
)}`

type StoryHotspot = NonNullable<VectrealViewerProps['hotspots']>[number]

const base = (
	id: string,
	name: string,
	worldPosition: [number, number, number]
): StoryHotspot => ({
	id,
	name,
	worldPosition,
	visible: true,
	internalOnly: false,
	stylePreset: 'dot'
})

/**
 * Every preset and every filter rule, laid out in one row in front of the
 * geometry. Nine stored, seven drawn: the hidden one and the internal-only one
 * never reach a public viewer.
 */
const styleHotspots: StoryHotspot[] = [
	{ ...base('step-1', 'First stop', [-0.75, 0.15, 0.7]), sequenceIndex: 0 },
	{
		// A deliberate gap: stored indices only have to be unique, so this marker
		// still has to read "step 2".
		...base('step-2', 'Second stop', [-0.4, 0.15, 0.7]),
		sequenceIndex: 4
	},
	base('plain', 'No sequence', [-0.05, 0.15, 0.7]),
	{
		...base('image-preset', 'Image preset', [0.3, 0.15, 0.7]),
		stylePreset: 'image',
		payloadUrl: markSvg
	},
	{
		...base('svg-preset', 'SVG preset', [0.65, 0.15, 0.7]),
		stylePreset: 'svg',
		payloadUrl: markSvg
	},
	{
		...base('badged', 'Sequenced artwork', [1.0, 0.15, 0.7]),
		stylePreset: 'svg',
		payloadUrl: markSvg,
		sequenceIndex: 7
	},
	{
		...base('no-payload', 'Image preset, no artwork yet', [-1.1, 0.15, 0.7]),
		stylePreset: 'image'
	},
	{
		// Sequenced *and* hidden, which is what makes the numbering rule visible:
		// an editing surface draws it between steps 1 and 2, and it still takes no
		// number, so the steps either side of it read the same as they do for a
		// visitor.
		...base('hidden', 'Hidden by the author', [0, 0.6, 0.7]),
		visible: false,
		sequenceIndex: 2
	},
	{ ...base('internal', 'Internal only', [0, -0.35, 0.7]), internalOnly: true }
]

/**
 * Occlusion only. Positions hug the cube faces, which `Center top` lifts to span
 * y 0 to 1.2 with its faces at z ±0.6.
 */
const occlusionHotspots: StoryHotspot[] = [
	{
		...base('front-1', 'Front panel', [-0.35, 0.95, 0.62]),
		sequenceIndex: 0,
		// The only hotspot in these stories with somewhere to go, so the button
		// branch - focus ring, tab stop, aria-disabled while occluded - is the one
		// actually rendered rather than the label-only fallback.
		linkedCameraId: 'opening'
	},
	{ ...base('front-2', 'Lower edge', [0.35, 0.35, 0.62]), sequenceIndex: 1 },
	base('rear', 'Rear panel', [0, 0.85, -0.62]),
	// Exactly on the front face, not floating in front of it. This is what the
	// authoring surface actually stores - it raycasts the model and keeps the
	// intersection - and a depth test without a tolerance reports it as occluded
	// by the very triangle it sits on.
	base('on-surface', 'Placed on the surface', [-0.2, 0.6, 0.6]),
	{
		...base('rear-always', 'Rear panel, always shown', [0, 0.35, -0.62]),
		occlusionEnabled: false
	}
]

/**
 * Content, and the three shapes it comes in. Click a marker to open its card.
 *
 * The last two are the rules worth looking at rather than decoration: a marker
 * near the top of the frame flips its card below instead of drawing it off the
 * canvas, and a marker whose only content is a link the renderer refuses stays
 * inert rather than becoming a button that opens an empty card.
 */
const contentHotspots: StoryHotspot[] = [
	{
		...base('body-only', 'Body only', [-0.75, 0.15, 0.7]),
		body: 'Cast in one piece, then machined flat so the two halves meet without a shim.'
	},
	{
		...base('link-only', 'Link only', [-0.2, 0.15, 0.7]),
		linkUrl: 'https://vectreal.com/docs/packages/viewer'
	},
	{
		...base('both', 'Body and link', [0.35, 0.15, 0.7]),
		sequenceIndex: 0,
		body: 'The same joint, seen from the other side.',
		linkUrl: 'https://vectreal.com/docs/packages/viewer'
	},
	{
		// High enough that the card cannot fit above it.
		...base('near-top', 'Near the top edge', [0.9, 0.95, 0.7]),
		body: 'Its card flips below, because there is no room for it above.'
	},
	{
		// Refused by `resolveHotspotLink`, so this marker reveals nothing and
		// stays a plain label.
		...base('unsafe-link', 'Link the renderer refuses', [-1.2, 0.15, 0.7]),
		linkUrl: 'javascript:alert(1)'
	}
]

const hotspotRender: Story['render'] = (args) => (
	<VectrealViewer {...args}>
		<ambientLight intensity={0.8} />
		<directionalLight position={[3, 4, 2]} intensity={1.4} />
		<mesh rotation={[0.2, 0.4, 0]}>
			<boxGeometry args={[1.2, 1.2, 1.2]} />
			<meshStandardMaterial color="#60a5fa" metalness={0.3} roughness={0.4} />
		</mesh>
	</VectrealViewer>
)

/**
 * The cube is a child rather than the `model` prop, which leaves the viewer with
 * no occlusion target at all. That is the point: without it the markers would
 * fade on whichever frame the bounds pass happened to settle, and a snapshot of
 * marker chrome is worth more than one of the fade.
 */
export const HotspotStyles: Story = {
	args: { hotspots: styleHotspots },
	render: hotspotRender
}

/**
 * Colour is opt-in. The default marker is neutral so it does not compete with
 * the product; a caller that wants the hotspots to carry a brand passes one.
 *
 * One marker is also drawn as selected, because this is the story that proves
 * selection had to be a ring rather than a colour: `hotspotColor` writes the
 * fill as an inline style on the marker root, and an inline declaration beats
 * any stylesheet rule for the same property on the same element, so a
 * colour-based selection would simply not exist on a branded viewer.
 */
export const HotspotColor: Story = {
	args: {
		hotspots: styleHotspots,
		hotspotColor: '#fc6c18',
		// `selectedHotspotId` alone, deliberately: passing a select handler as well
		// would make every marker here a button, and this story is the published
		// product view.
		selectedHotspotId: 'step-2'
	},
	render: hotspotRender
}

/**
 * The publisher's view of the same scene, with the props it actually passes.
 *
 * Two extra markers appear: the internal-only one, and the hidden one - greyed,
 * with its ring dashed and still, because nobody browsing the published scene
 * will ever touch it. Neither takes a step number. The hidden marker sits
 * between steps 1 and 2 in the sequence and the numerals either side of it are
 * unchanged, which is the whole rule: an author composes against the numbers a
 * visitor gets.
 */
export const HotspotsOnAnEditingSurface: Story = {
	args: {
		hotspots: styleHotspots,
		showInternalHotspots: true,
		showHiddenHotspots: true
	},
	render: hotspotRender
}

/**
 * One marker picked out, as the publisher draws it while its hotspot tool is
 * armed.
 *
 * A ring rather than a colour, and neutral rather than brand. Both are
 * deliberate: `hotspotColor` writes the fill as an inline style, so a
 * colour-based selection would vanish on a branded viewer, and a saturated
 * marker sitting on somebody's product competes with the thing the scene exists
 * to show. Compare with `HotspotColor` - the ring survives there too.
 */
export const HotspotSelection: Story = {
	args: {
		hotspots: styleHotspots,
		showInternalHotspots: true,
		showHiddenHotspots: true,
		selectedHotspotId: 'step-2',
		onHotspotSelect: () => {}
	},
	render: hotspotRender
}

/**
 * A marker with something to say opens a card anchored to it.
 *
 * Non-modal on purpose: the card does not trap focus and does not stop the
 * orbit, so a visitor can keep turning the model while reading it and tab
 * straight on to the next marker. Escape closes it and puts focus back on the
 * marker it came from.
 *
 * A marker carrying content *and* a linked camera does both on one click. None
 * of these names a camera, so what is on show here is the card alone.
 */
export const HotspotContent: Story = {
	args: {
		hotspots: contentHotspots
	},
	render: hotspotRender
}

/**
 * Markers on the far side of the model fade; the one with `occlusionEnabled:
 * false` does not. Orbit to watch it reverse.
 */
export const HotspotOcclusion: Story = {
	args: {
		model: hotspotModel,
		hotspots: occlusionHotspots,
		// An explicit camera rather than the bounds framing pass. Occlusion is a
		// function of where the camera is, so a story that let the framing settle
		// on its own would snapshot whichever frame the capture happened to catch.
		// A stored position also switches bounds framing off (see `boundsEnabled`),
		// which is what makes the opening view repeatable.
		cameraOptions: {
			activeCameraId: 'opening',
			cameras: [
				{
					cameraId: 'opening',
					name: 'Opening view',
					position: [0.9, 1.5, 3.2],
					target: [0, 0.6, 0]
				}
			]
		}
	},
	render: (args) => (
		<VectrealViewer {...args}>
			<ambientLight intensity={0.8} />
			<directionalLight position={[3, 4, 2]} intensity={1.4} />
		</VectrealViewer>
	)
}

/**
 * The rear marker fades behind the model but stays clickable: hover brings it
 * to full strength, and a click flies to its camera round the back. The
 * rear marker beside it fades the default way and takes nothing until the
 * model is turned.
 */
export const HotspotClickableBehindModel: Story = {
	parameters: { chromatic: { disableSnapshot: true } },
	args: {
		model: hotspotModel,
		hotspots: [
			{
				...base('rear-clickable', 'Rear, clickable', [0.2, 0.85, -0.62]),
				body: 'Reached from the front: the camera flew round.',
				clickableWhenOccluded: true,
				linkedCameraId: 'rear-camera'
			},
			base('rear-inert', 'Rear, inert', [-0.2, 0.85, -0.62])
		],
		cameraOptions: {
			activeCameraId: 'opening',
			cameras: [
				{
					cameraId: 'opening',
					name: 'Opening view',
					position: [0.9, 1.5, 3.2],
					target: [0, 0.6, 0]
				},
				{
					cameraId: 'rear-camera',
					name: 'Rear',
					kind: 'hotspot',
					position: [0.6, 1.2, -2.6],
					target: [0, 0.7, -0.6]
				}
			]
		}
	},
	render: (args) => (
		<VectrealViewer {...args}>
			<ambientLight intensity={0.8} />
			<directionalLight position={[3, 4, 2]} intensity={1.4} />
		</VectrealViewer>
	)
}

/**
 * Click either marker: the view flies to that hotspot's camera, and "Back to
 * scene view" appears at the top. It returns to the scene camera you clicked
 * from, however many markers you hopped through, and Escape inside the viewer
 * does the same once any open card is closed.
 */
export const HotspotCameraReturn: Story = {
	args: {
		hotspots: [
			{
				...base('front-face', 'Front face', [0, 0.15, 0.7]),
				body: 'The camera moves in close; the way back is at the top.',
				linkedCameraId: 'front-face-camera'
			},
			{
				...base('top-face', 'Top face', [0, 0.7, 0]),
				linkedCameraId: 'top-face-camera'
			}
		],
		cameraOptions: {
			cameras: [
				{
					cameraId: 'scene',
					name: 'Scene',
					initial: true,
					position: [2.4, 1.6, 3.6],
					target: [0, 0, 0]
				},
				{
					cameraId: 'front-face-camera',
					name: 'Front face',
					kind: 'hotspot',
					position: [0, 0.2, 2.2]
				},
				{
					cameraId: 'top-face-camera',
					name: 'Top face',
					kind: 'hotspot',
					position: [0.1, 2.4, 0.4]
				}
			]
		}
	},
	render: hotspotRender
}

/**
 * Hotspots that each play a clip once and hold its last frame, with the
 * scene's own animation program switched off: the clips play because a marker
 * links them, not because the scene autoplays. The second marker interrupts
 * the first. Under reduced motion each click poses the clip's last frame.
 */
const hotspotClipModel = createHotspotModel('HotspotClipCube')
// Each ends away from where it starts, so holding the last frame is visible.
// The markers float in front of the cube so neither is hidden by the turn.
const hotspotClips = [
	new AnimationClip('Turn', 1.5, [
		new NumberKeyframeTrack('.rotation[y]', [0, 1.5], [0, Math.PI / 4])
	]),
	new AnimationClip('Lift', 1, [
		new VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 0, 0.4, 0])
	])
]
const [turnClipId, liftClipId] = describeAnimationClips(hotspotClips).map(
	(descriptor) => descriptor.clipId
)

export const HotspotClips: Story = {
	parameters: { chromatic: { disableSnapshot: true } },
	args: {
		model: hotspotClipModel,
		animations: hotspotClips,
		animationOptions: {
			enabled: false,
			mode: 'simultaneous',
			autoplay: true,
			loopSequence: false,
			showControls: false,
			clips: []
		},
		hotspots: [
			{
				...base('turn', 'Turn once', [-0.35, -0.35, 0.9]),
				linkedAnimationClipId: turnClipId
			},
			{
				...base('lift', 'Lift once', [0.35, -0.35, 0.9]),
				linkedAnimationClipId: liftClipId
			}
		]
	},
	render: (args) => (
		<VectrealViewer {...args}>
			<ambientLight intensity={0.8} />
			<directionalLight position={[3, 4, 2]} intensity={1.4} />
		</VectrealViewer>
	)
}

export const WithPopover: Story = {
	args: {
		popover: (
			<InfoPopover>
				<InfoPopoverTrigger />
				<InfoPopoverContent>
					<InfoPopoverCloseButton />
					<InfoPopoverText>
						<p>
							This is a customizable overlay slot for contextual viewer help.
						</p>
					</InfoPopoverText>
				</InfoPopoverContent>
			</InfoPopover>
		)
	}
}
