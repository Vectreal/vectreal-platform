import { Document, WebIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import {
	BAKED_LIGHTMAP_USER_DATA,
	bakedLightsSignature,
	resolveLighting,
	type BakedLightmapInfo,
	type LightingSettings
} from '@vctrl/core'
import {
	bakeLightsIntoDocument,
	VectrealLightmap,
	type LightBakeReport,
	type Lightmap
} from '@vctrl/core/light-bake'
import { ModelExporter } from '@vctrl/core/model-exporter'
import { ModelLoader } from '@vctrl/core/model-loader'
import {
	bakeOcclusionIntoDocument,
	type OcclusionBakeReport
} from '@vctrl/core/occlusion-bake'
import { VectrealViewer } from '@vctrl/viewer'
import { useEffect, useState } from 'react'
import {
	WebGLRenderer,
	type Mesh,
	type MeshStandardMaterial,
	type Object3D
} from 'three'

const SIZE = 64

// Twelve triangles of an axis-aligned box, by corner index.
const BOX_TRIANGLES = [
	0, 1, 2, 0, 2, 3, 5, 4, 7, 5, 7, 6, 4, 0, 3, 4, 3, 7, 1, 5, 6, 1, 6, 2, 3, 2,
	6, 3, 6, 7, 4, 5, 1, 4, 1, 0
]

const boxCorners = (
	[x0, x1]: number[],
	[y0, y1]: number[],
	[z0, z1]: number[]
) =>
	[
		[x0, y0, z0],
		[x1, y0, z0],
		[x1, y1, z0],
		[x0, y1, z0],
		[x0, y0, z1],
		[x1, y0, z1],
		[x1, y1, z1],
		[x0, y1, z1]
	].flat()

/*
  A unit floor, UVs (x, z), under:
  - a box standing on it off-center, in v as well as u, so a bake read back
    upside down puts the darkness in the wrong half;
  - a thin canopy floating over another spot, covering about the cone within
    45 degrees of straight up. Only the steep half of the rays reaches it, so
    its shadow is as dark as the bake is faithful to every sample.
  Neither casting part has UVs, so they only cast. Under the box, a scrap of
  floor shares the UVs of an open patch near the floor's corner, too small to
  count as overlapping: the patch's light is the average of the two. The
  floor carries no
  normals and the whole scene is mirrored, so the normals the baker computes
  have to survive the reversed winding.
  A decal lies 2.5 mm over a fourth spot, parallel to the floor: a second
  shell, as a modeled sticker or a doubled panel is, that a ray leaving the
  floor meets before anything else. It hides nothing from the sky, so the
  floor under it must bake as open as the floor beside it. At this scene's
  size that is about three ray biases, far enough that a grazing ray travels
  past the shell window before it meets the decal unless the window is
  measured as height.
  With `mask`, a leaf card hangs over a third spot, alpha-masked by that
  image, so only its opaque texels may shade the floor.
  Two parts carry the Materials tool's shadow choices, as
  `applyMaterialOverrides` writes them. A ghost box stands on an open spot
  but casts no shadow, so the floor under it bakes open. A shy patch hangs
  under the canopy, neither casting nor receiving, so it bakes open and
  fully lit there and leaves the floor under it as it was.
*/
function floorScene(mask?: Uint8Array) {
	const document = new Document()
	document.createBuffer()
	const accessor = (type: 'VEC2' | 'VEC3' | 'SCALAR', values: number[]) =>
		document
			.createAccessor()
			.setType(type)
			.setArray(
				type === 'SCALAR' ? new Uint16Array(values) : new Float32Array(values)
			)
	const caster = (name: string, corners: number[]) =>
		document
			.createPrimitive()
			.setAttribute('POSITION', accessor('VEC3', corners))
			.setIndices(accessor('SCALAR', BOX_TRIANGLES))
			.setMaterial(document.createMaterial(name))
	const ghost = caster('ghost', boxCorners([0.85, 0.95], [0, 0.1], [0.6, 0.7]))
	ghost.getMaterial()!.setExtras({ vectreal: { castShadow: false } })
	const shy = document
		.createPrimitive()
		.setAttribute(
			'POSITION',
			accessor(
				'VEC3',
				[0.2, 0.05, 0.45, 0.3, 0.05, 0.45, 0.3, 0.05, 0.55, 0.2, 0.05, 0.55]
			)
		)
		.setAttribute('TEXCOORD_0', accessor('VEC2', [0, 0, 1, 0, 1, 1, 0, 1]))
		.setIndices(accessor('SCALAR', [0, 2, 1, 0, 3, 2]))
		.setMaterial(
			document
				.createMaterial('shy')
				.setExtras({ vectreal: { castShadow: false, receiveShadow: false } })
		)

	const floor = document
		.createPrimitive()
		.setAttribute(
			'POSITION',
			accessor(
				'VEC3',
				[
					[0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
					[0.65, 0, 0.15, 0.75, 0, 0.15, 0.75, 0, 0.25, 0.65, 0, 0.25]
				].flat()
			)
		)
		.setAttribute(
			'TEXCOORD_0',
			accessor(
				'VEC2',
				[
					[0, 0, 1, 0, 1, 1, 0, 1],
					[0.9, 0.05, 0.93, 0.05, 0.93, 0.08, 0.9, 0.08]
				].flat()
			)
		)
		.setIndices(accessor('SCALAR', [0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]))
		.setMaterial(document.createMaterial('floor'))

	document.createScene().addChild(
		document
			.createNode()
			.setScale([-1, 1, 1])
			.setMesh(
				document
					.createMesh()
					.addPrimitive(floor)
					.addPrimitive(
						caster('box', boxCorners([0.6, 0.8], [0, 0.2], [0.1, 0.3]))
					)
					.addPrimitive(
						caster('canopy', boxCorners([0.15, 0.35], [0.1, 0.11], [0.4, 0.6]))
					)
					.addPrimitive(
						caster(
							'decal',
							boxCorners([0.4, 0.5], [0.0025, 0.0027], [0.75, 0.85])
						)
					)
					.addPrimitive(ghost)
					.addPrimitive(shy)
			)
	)
	if (mask) {
		const leaf = document
			.createPrimitive()
			.setAttribute(
				'POSITION',
				accessor(
					'VEC3',
					[0.1, 0.15, 0.05, 0.3, 0.15, 0.05, 0.3, 0.15, 0.25, 0.1, 0.15, 0.25]
				)
			)
			.setAttribute('TEXCOORD_0', accessor('VEC2', [0, 0, 1, 0, 1, 1, 0, 1]))
			.setIndices(accessor('SCALAR', [0, 1, 2, 0, 2, 3]))
			.setMaterial(
				document
					.createMaterial('leaf')
					.setAlphaMode('MASK')
					.setBaseColorTexture(
						document.createTexture().setImage(mask).setMimeType('image/png')
					)
			)
		document.getRoot().listMeshes()[0].addPrimitive(leaf)
	}
	return document
}

/*
  Four texels as a PNG, row 0 at UV v = 0: opaque only where u > 0.5 and
  v < 0.5, so a mask read upside down or mirrored shades the wrong spot.
*/
async function quadrantPng(): Promise<Uint8Array> {
	const clear = [255, 255, 255, 0]
	const opaque = [255, 255, 255, 255]
	const canvas = new OffscreenCanvas(2, 2)
	canvas
		.getContext('2d')!
		.putImageData(
			new ImageData(
				new Uint8ClampedArray([...clear, ...opaque, ...clear, ...clear]),
				2,
				2
			),
			0,
			0
		)
	const blob = await canvas.convertToBlob({ type: 'image/png' })
	return new Uint8Array(await blob.arrayBuffer())
}

/** One small light straight overhead: the canopy and the box each block it. */
const OVERHEAD_LIGHTING: LightingSettings = {
	lights: [{ role: 'key', azimuth: 0, elevation: 90, size: 2, intensity: 1 }],
	bake: { lights: true }
}
const OVERHEAD = resolveLighting({ lighting: OVERHEAD_LIGHTING })

/** The published model as three loaded it, for the viewer to draw. */
let publishedModel: Object3D | undefined

/** The floor's occlusion at a UV, 0 dark to 255 open. */
const texelAt = (pixels: ArrayLike<number>, u: number, v: number) =>
	pixels[(Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)) * 4]

/** A PNG's red channel, row 0 at the top as glTF reads it. */
async function decodePng(png: Uint8Array) {
	const bitmap = await createImageBitmap(
		new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' })
	)
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
	const context = canvas.getContext('2d')!
	context.drawImage(bitmap, 0, 0)
	return context.getImageData(0, 0, bitmap.width, bitmap.height).data
}

/*
  The publish path end to end: the scene as a GLB, through the same export the
  publisher's worker runs with occlusion baked in, then the occlusion map read
  back out of the published file.
*/
async function bake() {
	const glb = await new WebIO().writeBinary(floorScene(await quadrantPng()))
	const renderer = new WebGLRenderer()
	// Counts the bake's GPU slices by their fences, and the draws issued while
	// the last fence had not yet been seen to signal: each slice should wait
	// out the one before it is drawn.
	const gl = renderer.getContext() as WebGL2RenderingContext
	const slices = { fences: 0, early: 0 }
	let waiting = false
	const fenceSync = gl.fenceSync.bind(gl)
	const clientWaitSync = gl.clientWaitSync.bind(gl)
	const drawElements = gl.drawElements.bind(gl)
	const drawArrays = gl.drawArrays.bind(gl)
	gl.drawElements = (mode, count, type, offset) => {
		if (waiting) slices.early++
		drawElements(mode, count, type, offset)
	}
	gl.drawArrays = (mode, first, count) => {
		if (waiting) slices.early++
		drawArrays(mode, first, count)
	}
	gl.fenceSync = (condition, flags) => {
		slices.fences++
		waiting = true
		return fenceSync(condition, flags)
	}
	gl.clientWaitSync = (sync, flags, timeout) => {
		const status = clientWaitSync(sync, flags, timeout)
		if (status !== gl.TIMEOUT_EXPIRED) waiting = false
		return status
	}
	try {
		let report: OcclusionBakeReport | undefined
		let lightsReport: LightBakeReport | undefined
		// In the worker's order, on one renderer: the light bake bakes past
		// the occlusion it finds.
		const published = await new ModelExporter().exportGlbForPublish(glb, {
			bake: async (document) => {
				report = await bakeOcclusionIntoDocument(document, () => renderer, {
					resolution: SIZE,
					samples: 64,
					distance: 0.25
				})
				lightsReport = await bakeLightsIntoDocument(
					document,
					OVERHEAD,
					() => renderer,
					{ resolution: SIZE, samples: 32 }
				)
			}
		})
		const publishedMaterials = (
			await new WebIO()
				.registerExtensions([...ALL_EXTENSIONS, VectrealLightmap])
				.readBinary(published.data)
		)
			.getRoot()
			.listMaterials()
		const materialNamed = (name: string) =>
			publishedMaterials.find((material) => material.getName() === name)
		const floor = materialNamed('floor')
		const texture = floor?.getOcclusionTexture()
		const image = texture?.getImage()
		if (!report || !image) throw new Error('No occlusion map was published')
		const pixels = await decodePng(image)
		const lightmap = floor?.getExtension<Lightmap>(
			VectrealLightmap.EXTENSION_NAME
		)
		const lightImage = lightmap?.getTexture()?.getImage()
		if (!lightsReport || !lightmap || !lightImage) {
			throw new Error('No light map was published')
		}
		const light = await decodePng(lightImage)
		const shy = materialNamed('shy')
		const shyOcclusion = shy?.getOcclusionTexture()?.getImage()
		const shyLight = shy
			?.getExtension<Lightmap>(VectrealLightmap.EXTENSION_NAME)
			?.getTexture()
			?.getImage()
		if (!shyOcclusion || !shyLight) {
			throw new Error('The shy patch was not baked')
		}

		// Read the way a published scene is: three's loader, with the plugin.
		const { scene } = await new ModelLoader().parseGLBToThreeJS(published.data)
		publishedModel = scene
		let loaded: MeshStandardMaterial | undefined
		scene.traverse((object) => {
			const material = (object as Mesh).material as MeshStandardMaterial
			if (material?.name === 'floor') loaded = material
		})
		const loadedInfo = loaded?.userData[BAKED_LIGHTMAP_USER_DATA] as
			BakedLightmapInfo | undefined

		return {
			status: 'baked' as const,
			baked: report.baked,
			skipped: report.skipped.map(
				({ material, reason }) => `${material}:${reason}`
			),
			under: texelAt(pixels, 0.7, 0.2),
			beside: texelAt(pixels, 0.7, 0.33),
			far: texelAt(pixels, 0.95, 0.95),
			mirrored: texelAt(pixels, 0.7, 0.8),
			canopy: texelAt(pixels, 0.25, 0.5),
			decal: texelAt(pixels, 0.45, 0.8),
			ghost: texelAt(pixels, 0.9, 0.65),
			shy: texelAt(await decodePng(shyOcclusion), 0.5, 0.5),
			storedPng:
				texture?.getMimeType() === 'image/png' &&
				floor?.getOcclusionTextureInfo()?.getTexCoord() === 0,
			lights: {
				baked: lightsReport.baked,
				scale: lightmap.getScale(),
				under: texelAt(light, 0.7, 0.2),
				far: texelAt(light, 0.95, 0.95),
				mirrored: texelAt(light, 0.7, 0.8),
				canopy: texelAt(light, 0.25, 0.5),
				decal: texelAt(light, 0.45, 0.8),
				ghost: texelAt(light, 0.9, 0.65),
				shy: texelAt(await decodePng(shyLight), 0.5, 0.5),
				leafSolid: texelAt(light, 0.25, 0.1),
				leafClearU: texelAt(light, 0.15, 0.1),
				leafClearV: texelAt(light, 0.25, 0.2),
				shared: texelAt(light, 0.915, 0.065),
				loaded: Boolean(
					loaded?.lightMap &&
					loaded.lightMapIntensity === 0 &&
					loadedInfo?.signature === bakedLightsSignature(OVERHEAD)
				)
			},
			slices
		}
	} finally {
		renderer.dispose()
	}
}

/*
  The GPU resetting mid-bake: the context is lost after the first pass and
  three asks for it back. The bake has to fail, not ship whatever it read.
*/
async function bakeThroughContextLoss(): Promise<string> {
	const renderer = new WebGLRenderer()
	const lose = renderer.getContext().getExtension('WEBGL_lose_context')
	try {
		const baking = bakeOcclusionIntoDocument(floorScene(), () => renderer, {
			resolution: SIZE,
			samples: 64,
			distance: 0.25
		})
		setTimeout(() => {
			lose?.loseContext()
			setTimeout(() => lose?.restoreContext())
		})
		await baking
		return 'baked'
	} catch (error) {
		return String(error)
	} finally {
		renderer.dispose()
	}
}

/*
  Then the published model is drawn by the viewer for the lighting it was
  baked from, so the light map's shader patch compiles on a real GPU: a
  compile error is logged, and the test fails on any console error.
*/
export function OcclusionBakeCase() {
	const [baked, setBaked] = useState<
		NonNullable<Window['__BAKE_E2E__']> | undefined
	>()
	useEffect(() => {
		Promise.all([bake(), bakeThroughContextLoss()]).then(
			([result, contextLoss]) => setBaked({ ...result, contextLoss }),
			(error) =>
				(window.__BAKE_E2E__ = { status: 'error', error: String(error) })
		)
	}, [])
	if (!baked || !publishedModel) {
		return <div data-testid="occlusion-bake">baking</div>
	}
	return (
		<div style={{ width: 400, height: 300 }}>
			<VectrealViewer
				model={publishedModel}
				lighting={OVERHEAD_LIGHTING}
				onInteractionEvent={(event) => {
					// A few frames past framing, so every program has compiled.
					if (event.type === 'viewer_ready') {
						setTimeout(() => (window.__BAKE_E2E__ = baked), 500)
					}
				}}
			/>
		</div>
	)
}
