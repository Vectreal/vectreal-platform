import {
	type Camera,
	Color,
	HalfFloatType,
	type Light,
	type LightShadow,
	LinearFilter,
	type Material,
	type Mesh,
	MeshLambertMaterial,
	type Object3D,
	type Scene,
	ShaderMaterial,
	type Texture,
	WebGLRenderTarget,
	type WebGLRenderer
} from 'three'

/** A scene light, with the shadow the lights that cast one carry. */
type SilencedLight = Light & { shadow?: LightShadow }

/**
 * Accumulates the light reaching a plane into a texture, one jittered frame at a
 * time, by rendering the plane in its own UV space and averaging each frame into
 * the previous result.
 *
 * Ported from drei's `ProgressiveLightMap` (MIT, pmndrs/drei, itself based on
 * zalo's "Progressive Light Map Accumulator") so the viewer owns the bake's
 * lifecycle. Three departures: `texture` is always the buffer written last
 * (drei's plane always reads the second buffer, which holds the frame before
 * last when the frame count is even), it is filtered linearly rather than
 * nearest (see the constructor), and `dispose()` frees what the constructor
 * allocates.
 */
export class ProgressiveLightMap {
	private readonly buffers: [WebGLRenderTarget, WebGLRenderTarget]
	private writeIndex = 0
	private readonly discardMaterial = new ShaderMaterial({
		vertexShader: 'void main() { gl_Position = vec4(0.0); }',
		fragmentShader: 'void main() { discard; }'
	})
	private readonly targetMaterial = new MeshLambertMaterial({ fog: false })
	private readonly previousMap: { value: Texture }
	private readonly averagingWindow = { value: 100 }
	private lights: Array<{
		object: SilencedLight
		intensity: number
		shadowAutoUpdate: boolean | null
	}> = []
	private meshes: Array<{ object: Mesh; material: Material | Material[] }> = []
	private bakeLights: Object3D | null = null
	private readonly clearColor = new Color()

	constructor(
		private readonly renderer: WebGLRenderer,
		private readonly scene: Scene,
		resolution: number
	) {
		// Linear where drei uses nearest. The ground plane draws its shadow from
		// this texture, magnified: a close-up spreads one texel over tens of
		// screen pixels, which nearest draws as a hard square. Accumulating reads
		// each texel at its own center, where the two filters agree, so the bake
		// itself is unchanged.
		const options = {
			type: HalfFloatType,
			magFilter: LinearFilter,
			minFilter: LinearFilter
		}
		this.buffers = [
			new WebGLRenderTarget(resolution, resolution, options),
			new WebGLRenderTarget(resolution, resolution, options)
		]
		this.previousMap = { value: this.buffers[1].texture }

		const previousMap = this.previousMap
		const averagingWindow = this.averagingWindow
		this.targetMaterial.onBeforeCompile = (shader) => {
			// Draw the surface at its unwrapped UV position, so each texel of the
			// target is one point on the plane.
			shader.vertexShader =
				'varying vec2 vUv;\n' +
				shader.vertexShader.slice(0, -1) +
				'vUv = uv; gl_Position = vec4((uv - 0.5) * 2.0, 1.0, 1.0); }'
			// Blend this frame's lighting into the running average.
			const bodyStart = shader.fragmentShader.indexOf('void main() {')
			shader.fragmentShader =
				'varying vec2 vUv;\n' +
				shader.fragmentShader.slice(0, bodyStart) +
				'uniform sampler2D previousShadowMap;\nuniform float averagingWindow;\n' +
				shader.fragmentShader.slice(bodyStart - 1, -1) +
				`\nvec3 texelOld = texture2D(previousShadowMap, vUv).rgb;
				gl_FragColor.rgb = mix(texelOld, gl_FragColor.rgb, 1.0 / averagingWindow);
				}`
			shader.uniforms.previousShadowMap = previousMap
			shader.uniforms.averagingWindow = averagingWindow
		}
	}

	/** The accumulated light, as of the last frame. */
	get texture(): Texture {
		return this.buffers[1 - this.writeIndex].texture
	}

	/**
	 * Empties both buffers. Call again to bake a changed scene. `bakeLights`
	 * holds the lights doing the baking, which must stay lit.
	 */
	clear(bakeLights: Object3D) {
		const { renderer } = this
		renderer.getClearColor(this.clearColor)
		const clearAlpha = renderer.getClearAlpha()
		const previousTarget = renderer.getRenderTarget()
		renderer.setClearColor('black', 1)
		for (const buffer of this.buffers) {
			renderer.setRenderTarget(buffer)
			renderer.clear()
		}
		renderer.setRenderTarget(previousTarget)
		renderer.setClearColor(this.clearColor, clearAlpha)
		this.bakeLights = bakeLights
	}

	/**
	 * Runs `draw`, which accumulates frames with {@link update}, with the scene
	 * silenced and the bake's own lights shown, and always puts both back, so
	 * a frame that throws cannot leave the model hidden or the scene unlit.
	 */
	silenced(draw: () => void) {
		const bakeLights = this.bakeLights
		this.prepare()
		if (bakeLights) bakeLights.visible = true
		try {
			draw()
		} finally {
			if (bakeLights) bakeLights.visible = false
			this.finish()
		}
	}

	/**
	 * Silences the scene so only the bake's own lights reach the plane. Reads
	 * the scene here, every frame, rather than once at {@link clear}: lights
	 * and meshes can be added or changed while a bake runs without restarting
	 * it, and each one must be silenced, and put back by {@link finish} as it
	 * was that frame.
	 *
	 * A silenced light's shadow map is not drawn either: at intensity 0 it
	 * reaches nothing, and three would otherwise render the whole model into
	 * it again for every sample, on top of the frame's own pass. A light with
	 * no map yet (mounted while the bake runs) still gets its first: without
	 * one its shadow sampler has nothing to read and WebGL rejects the pass's
	 * draw, which leaves the light map black.
	 */
	private prepare() {
		this.lights = []
		this.meshes = []
		this.scene.traverse((object) => {
			if ((object as Mesh).geometry) {
				const mesh = object as Mesh
				this.meshes.push({ object: mesh, material: mesh.material })
				mesh.material = this.discardMaterial
			} else if (
				(object as Light).isLight &&
				object.parent !== this.bakeLights
			) {
				const light = object as SilencedLight
				this.lights.push({
					object: light,
					intensity: light.intensity,
					shadowAutoUpdate: light.shadow ? light.shadow.autoUpdate : null
				})
				light.intensity = 0
				if (light.shadow?.map) light.shadow.autoUpdate = false
			}
		})
	}

	/** Restores what {@link prepare} silenced. */
	private finish() {
		for (const light of this.lights) {
			light.object.intensity = light.intensity
			if (light.object.shadow && light.shadowAutoUpdate !== null) {
				light.object.shadow.autoUpdate = light.shadowAutoUpdate
			}
		}
		for (const mesh of this.meshes) mesh.object.material = mesh.material
	}

	/** Accumulates one frame into the plane's light map. */
	update(plane: Mesh, camera: Camera, blend: number) {
		const { renderer, scene } = this
		this.averagingWindow.value = blend
		plane.material = this.targetMaterial
		const write = this.buffers[this.writeIndex]
		this.previousMap.value = this.buffers[1 - this.writeIndex].texture
		this.writeIndex = 1 - this.writeIndex

		// The bake's hemisphere samples stand in for the environment, so the
		// environment itself must not light the plane too: three lights a
		// Lambert material with `scene.environment`, which would add a floor no
		// shadow reaches.
		const { background, environment } = scene
		const previousTarget = renderer.getRenderTarget()
		scene.background = null
		scene.environment = null
		try {
			renderer.setRenderTarget(write)
			renderer.render(scene, camera)
		} finally {
			renderer.setRenderTarget(previousTarget)
			scene.background = background
			scene.environment = environment
		}
	}

	dispose() {
		for (const buffer of this.buffers) buffer.dispose()
		this.discardMaterial.dispose()
		this.targetMaterial.dispose()
	}
}
