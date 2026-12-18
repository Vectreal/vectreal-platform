# @vctrl/core

Isomorphic 3D model processing for Node.js and the browser. This package provides the shared loading, optimization, and export pipeline used by other Vectreal packages.

---

## Installation

```bash
npm install @vctrl/core
# or
pnpm add @vctrl/core
```

**Peer dependency:** `three`, so your app and core share one copy (two copies
fail each other's `instanceof` checks). npm and pnpm install it automatically.
If your package manager doesn't install peer dependencies automatically (e.g.
Yarn), add `three` to your own dependencies.

**Module format:** ES modules only. Import it from any bundler, browser or Node.js. `require()` also loads it on Node.js 20.19, 22.12 and later, but three.js and glTF-Transform then load as ES modules too, separately from a `require('three')` of your own, so their objects fail each other's `instanceof` checks. Use `import` when you pass those objects in.

> **Texture compression is encoder-injectable.** In Node.js, [Sharp](https://sharp.pixelplumbing.com) is used by default. In browser environments, pass your own `TextureCompressOptions.encoder` (anything matching the part of the sharp constructor API glTF-Transform calls: `(buffer) => instance`, whose `toFormat` and `resize` return the instance and whose `toBuffer` resolves to the encoded bytes) so sharp is never imported. `@vctrl/hooks` ships an `OffscreenCanvas`-based encoder as `createBrowserTextureEncoder()`, injects it for you inside `useOptimizeModel`, and exports it for direct use.

---

## Module overview

| Module              | Import path                   | Description                                                                                       |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `ModelLoader`       | `@vctrl/core/model-loader`    | Load model files into glTF-Transform `Document` or Three.js scenes                                |
| `ModelOptimizer`    | `@vctrl/core/model-optimizer` | Run optimization passes and export optimized output                                               |
| `ModelExporter`     | `@vctrl/core/model-exporter`  | Export `Document` or Three.js objects to GLB or GLTF                                              |
| Model formats       | `@vctrl/core/model-formats`   | The accepted format set, and every question about it: `MODEL_FORMATS`, `modelFormatForFileName`, `isImportableFileName`, `modelAcceptPattern` |
| Dropped selections  | `@vctrl/core/model-loader`    | What a reference inside a model means: `selectionKey`, `referenceIn`, `referenceKeyIn`            |
| Remote models       | `@vctrl/core/model-loader`    | A model at a URL, as the files a drop would give: `fetchModelFiles`, `ModelFetchError`            |
| Scene asset helpers | `@vctrl/core`                 | Free functions for asset URI, MIME type and base64 handling, plus the shared server payload types |
| Scene cameras       | `@vctrl/core/scene-camera`    | Which camera a scene opens on, what a stored camera resolves to, and the flight between two: `resolveCameraPose`, `sampleCameraFlight`, `isSceneCamera` |
| Material overrides  | `@vctrl/core/material-overrides` | An author's edits to a model's own materials, applied to a glTF-Transform `Document`: `matchMaterialOverrides`, `applyMaterialOverrides`, `materialFingerprint`. A material's shadow choices travel in its glTF `extras.vectreal` (`castShadow`, `receiveShadow`, absent means yes), which `@vctrl/viewer` honors |

---

## `ModelLoader`

```ts
import { ModelLoader } from '@vctrl/core/model-loader'
import { readFile } from 'node:fs/promises'

const loader = new ModelLoader()

const result = await loader.loadFromFile('model.glb')

const buffer = await readFile('model.glb')
const resultFromBuffer = await loader.loadFromBuffer(
	new Uint8Array(buffer),
	'model.glb'
)

const sceneResult = await loader.loadToThreeJS('model.glb')
```

### `ModelLoader` methods

| Method                                                    | Description                                           |
| --------------------------------------------------------- | ----------------------------------------------------- |
| `loadFromFile(input, assetFiles?)`                        | Load from a file path in Node or a browser `File`. `assetFiles` are the files that arrived beside it, so a dropped OBJ finds its `.mtl` and textures instead of rendering grey |
| `loadFromBuffer(buffer, fileName, siblings?)`             | Load from `Uint8Array` data                           |
| `loadGLTFWithAssets(...)` / `loadGLTFWithFileAssets(...)` | Load GLTF with external resources                     |
| `documentToThreeJS(document, modelResult)`                | Convert glTF-Transform `Document` to a Three.js scene |
| `parseGLTFJsonToThreeJS(json, assets)`                    | Parse glTF JSON straight to Three.js, for a saved scene |
| `loadToThreeJS(input, assetFiles?)`                       | Load and convert to Three.js scene                    |
| `loadGLTFWithAssetsToThreeJS(...)`                        | GLTF plus assets directly to Three.js                 |

Asking which formats are accepted is `@vctrl/core/model-formats`, not the
loader. `isSupportedFormat` and `getSupportedExtensions` were removed for that
reason: they were a second statement of the set, and they disagreed with the
first one on casing, so `MODEL.GLB` was rejected by the guard in front of a
loader that would have read it. Use `isImportableFileName(fileName)` or
`modelFormatForFileName(fileName)`.

### Fetching a model from a URL

```typescript
import { fetchModelFiles, ModelLoader } from '@vctrl/core/model-loader'

const [model, ...siblings] = await fetchModelFiles('https://cdn.example.com/chair.gltf')
const loader = new ModelLoader()
const result = model.name.toLowerCase().endsWith('.gltf')
  ? await loader.loadGLTFWithAssetsToThreeJS(model, siblings)
  : await loader.loadToThreeJS(model, siblings)
```

`fetchModelFiles(url, { init?, onProgress? })` returns the files a drop of the
same model would give, model first, so they load through the path a dropped
file takes. A `.gltf` brings the buffers and images it references on its own
origin; a reference on another host is skipped and the loader reports it
missing. A URL with no file extension is read as a GLB when its bytes are one.
`init` goes with every request, and an abort through its `signal` rejects with the signal's reason. `onProgress` reports the model file's download from 0 to 1 when the host sends a `Content-Length`; a `.gltf`'s other files download after it without reporting. A failure is a
`ModelFetchError` with `kind` `unreachable`, `http` (and `status`), `unrecognized` or `invalid` (not a URL, or relative with no page to resolve it against); its message and `host` name the host only, never the address, which can be a signed link. The host has to allow cross-origin reads.

`documentToThreeJS` requires both the `Document` and the original `ModelLoadResult` metadata object:

```ts
const loaded = await loader.loadFromFile('model.glb')
const threeResult = await loader.documentToThreeJS(loaded.data, loaded)
```

---

## `ModelOptimizer`

```ts
import { ModelOptimizer } from '@vctrl/core/model-optimizer'

const optimizer = new ModelOptimizer()

await optimizer.loadFromBuffer(modelBuffer)
await optimizer.simplify({ ratio: 0.5 })
await optimizer.deduplicate()
await optimizer.quantize({ quantizePosition: 14 })
await optimizer.compressTextures({ quality: 80 })

const optimizedBuffer = await optimizer.export()
```

### Loading

| Method                                      | Description                                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `loadFromThreeJS(model)`                    | Load a Three.js `Object3D`                                                                                |
| `loadFromBuffer(buffer)`                    | Load GLB binary data                                                                                      |
| `loadFromFile(path)`                        | Load a GLB from a file path (Node)                                                                        |
| `loadFromJSON(json)`                        | Load a glTF `JSONDocument` with its resources                                                             |
| `loadFromGLTFWithAssets(gltfBytes, assets)` | Load `.gltf` bytes plus a URI-to-bytes asset map, bypassing Three.js so the original texture URIs survive |

### Optimization passes

| Method                   | Options                  | Description                                                                                                |
| ------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `place(opts)` | `PlacementOptions` | Center the model on the ground at the origin, optionally at a real-world size |
| `simplify(opts)`         | `SimplifyOptions`        | Mesh simplification                                                                                        |
| `deduplicate(opts)`      | `DedupOptions`           | Remove duplicate accessors, meshes, textures and materials                                                 |
| `mergeMeshes()`          | none                     | Merge meshes that share a material, to cut draw calls                                                      |
| `quantize(opts)`         | `QuantizeOptions`        | Reduce vertex attribute precision                                                                          |
| `optimizeNormals(opts)`  | `NormalsOptions`         | Recompute or normalize normal data                                                                         |
| `compressTextures(opts)` | `TextureCompressOptions` | Texture compression via injected encoder (Sharp in Node.js, OffscreenCanvas in browser via `@vctrl/hooks`) |
| `compressGeometry(opts)` | `DracoOptions`           | Replace the loaded document with a Draco-compressed copy                                                   |
| `optimizeAll(opts)`      | see below                | Run every pass above except placement, mesh merging and Draco, in a fixed order                                                        |

### Draco measurement

| Method                          | Description                                                                                                 |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `measureDracoCompression(opts)` | Draco-encode a throwaway clone and return a `DracoCompressionReport`, leaving the loaded document untouched |
| `setDracoReport(report)`        | Adopt a measurement produced elsewhere, for example inside the geometry Web Worker. `null` clears it        |

`compressGeometry` skips the swap and warns when the measurement's `isWorthApplying` is
false, which happens on small or texture-dominated models where Draco produces a larger
GLB than leaving the geometry uncompressed.

### Textures

| Method                                                     | Description                                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `listTextureDescriptors()`                                 | `TextureDescriptor[]`: index, canonical file name, name, MIME type, byte length              |
| `getTexturePayload(index)`                                 | `TextureBinaryPayload`: the descriptor plus the image bytes                                  |
| `replaceTexturePayload(index, image, mimeType, fileName?)` | Swap one texture's bytes and re-sync its URI and name                                        |
| `normalizeAllTextureURIs(doc?)`                            | Canonicalize every texture URI and name. Passing a document also adopts it as the loaded one |

### Report and state

| Method                                                                                          | Description                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getReport()`                                                                                   | Before and after optimization metrics                                                                                                                                       |
| `getBaseline()` / `setBaseline(baseline)`                                                       | Read or restore the load-time baseline the report is measured against. Restoring matters after a worker hands back optimized bytes, so the baseline is not re-taken on them |
| `getAppliedOptimizations()` / `addAppliedOptimization(name)` / `setAppliedOptimizations(names)` | The list of applied steps carried in the report                                                                                                                             |
| `export()` / `exportJSON()`                                                                     | Export the optimized GLB or glTF JSON document                                                                                                                              |
| `hasModel()` / `reset()`                                                                        | Model state utilities                                                                                                                                                       |
| `document`                                                                                      | The loaded glTF-Transform `Document`. Throws if nothing is loaded                                                                                                           |
| `onProgress(callback)`                                                                          | Receive `OperationProgress` updates from every pass                                                                                                                         |

### Optimization options reference

#### `place(options?: PlacementOptions)`

Centers the model on X and Z and stands its lowest point on y = 0, which is where AR viewers put the floor. The scene's contents move under one new parent node, so meshes, their own transforms and animations are untouched. Unlike the size-reducing passes, it is kept even though that node makes the file slightly larger.

| Option | Type | Default | Notes |
|---|---|---|---|
| `longestEdgeMeters` | `number` | none | Scales uniformly so the longest bounding-box edge has this real-world length. Omitted, the model keeps its size. |

#### `simplify(options?: SimplifyOptions)`

| Option  | Type     | Default | Notes                                                          |
| ------- | -------- | ------- | -------------------------------------------------------------- |
| `ratio` | `number` | `0.5`   | Target simplification ratio. Lower values are more aggressive. |
| `error` | `number` | `0.001` | Allowed geometric error threshold for simplification.          |

#### `deduplicate(options?: DedupOptions)`

Removes duplicate accessors, meshes, textures and materials via glTF-Transform `dedup()`.

#### `mergeMeshes()`

Flattens the scene graph, writes each still part's transform into its vertices, and joins primitives that share a material and vertex layout, via glTF-Transform `flatten()` and `join()`, so the model draws in one call per material instead of one per part. World positions, normals, tangents and texture coordinates are kept. Animated nodes and everything below them, joints, skinned, morphing and instanced meshes, nodes carrying a camera, a light or another extension, volume materials, primitives with material variants and mirrored strips or fans are left as they are, and only parts drawn as plain triangles are joined. Empty nodes, and the nodes of parts joined into another, are removed with their names and extras. The result is kept when the scene draws fewer primitives, even if the file grew (a mesh used by several nodes becomes one copy per node), and reverted when it does not.

#### `quantize(options?: QuantizeOptions)`

| Option             | Type     | Notes                                    |
| ------------------ | -------- | ---------------------------------------- |
| `quantizePosition` | `number` | Forwarded to glTF-Transform `quantize()` |
| `quantizeNormal`   | `number` | Forwarded to glTF-Transform `quantize()` |
| `quantizeColor`    | `number` | Forwarded to glTF-Transform `quantize()` |
| `quantizeTexcoord` | `number` | Forwarded to glTF-Transform `quantize()` |

#### `optimizeNormals(options?: NormalsOptions)`

| Option      | Type      | Notes                                             |
| ----------- | --------- | ------------------------------------------------- |
| `overwrite` | `boolean` | Recompute normals even when normals already exist |

#### `compressGeometry(options?: DracoOptions)` and `measureDracoCompression(options?: DracoOptions)`

| Option             | Type                            | Default         | Notes                                            |
| ------------------ | ------------------------------- | --------------- | ------------------------------------------------ |
| `method`           | `'edgebreaker' \| 'sequential'` | `'edgebreaker'` | Draco encoding method                            |
| `encodeSpeed`      | `number`                        | `5`             | 0 to 10. Slower encoding produces smaller output |
| `decodeSpeed`      | `number`                        | `5`             | 0 to 10                                          |
| `quantizePosition` | `number`                        | `14`            | Position quantization bits                       |
| `quantizeNormal`   | `number`                        | `10`            | Normal quantization bits                         |
| `quantizeColor`    | `number`                        | `8`             | Color quantization bits                          |
| `quantizeTexcoord` | `number`                        | `12`            | Texture coordinate quantization bits             |
| `quantizeGeneric`  | `number`                        | `12`            | Generic attribute quantization bits              |

Defaults come from glTF-Transform's `draco()`. Draco encoding requires a browser or Web
Worker environment.

#### `compressTextures(options?: TextureCompressOptions)`

| Option         | Type                        | Current behavior                                                           |
| -------------- | --------------------------- | -------------------------------------------------------------------------- |
| `resize`       | `[number, number]`          | Target dimensions for texture resize                                       |
| `targetFormat` | `'webp' \| 'jpeg' \| 'png'` | Output encoding format                                                     |
| `quality`      | `number`                    | Encoder quality 0 to 100                                                   |
| `encoder`      | `unknown`                   | Custom encoder; defaults to Sharp in Node.js. See the shape required below |

`encoder` is typed `unknown` so the package does not force a Sharp type dependency on
browser and edge callers. It must match the part of the Sharp constructor API that
glTF-Transform calls: `(buffer) => instance`, where `instance.toFormat(format, options)` and
`instance.resize(width, height, options)` return the instance and `instance.toBuffer()`
resolves to the encoded bytes.
`createBrowserTextureEncoder()` from `@vctrl/hooks` returns that and more.

The pass compresses a copy of the document and commits it in one step, so the document
only ever holds a finished result:

| Outcome | Document | Recorded as `texture compression` | Throws |
| --- | --- | --- | --- |
| Every texture compressed | The compressed copy | Yes | No |
| Some failed | The copy: compressed textures replaced, failed ones as they were | Yes | `TextureCompressionError`, `isPartial === true` |
| None compressed | Unchanged | No | `TextureCompressionError`, `isPartial === false` |
| Another model or document taken while it ran | Unchanged | No | `SupersededError` |

When no encoder is available, `compressTextures` falls back to basic texture optimization using `dedup` and `prune` instead of throwing, and records only that.

#### `optimizeAll(options?)`

```ts
await optimizer.optimizeAll({
	simplify: { ratio: 0.6 },
	dedup: {},
	quantize: { quantizePosition: 14 },
	normals: { overwrite: false },
	textures: { targetFormat: 'webp', quality: 80 }
})
```

Execution order is fixed:

1. `simplify` unless `false`
2. `deduplicate` unless `false`
3. `quantize` unless `false`
4. `optimizeNormals` unless `false`
5. `compressTextures` unless `false`

Every pass runs with its own defaults unless you set it to `false`, so `optimizeAll()`
with no arguments runs all five. Draco is not part of `optimizeAll`: call
`compressGeometry` for it.

Texture compression needs an encoder. Outside Node.js, pass one as `textures.encoder` or
set `textures: false`; without one the pass warns and falls back to a dedup and prune of
the texture set.

### `getReport()` return structure

`getReport()` includes:

- `originalSize`, `optimizedSize`
- `compressionRatio` as `originalSize / optimizedSize`
- `appliedOptimizations`
- `stats`, before/after metrics: `verticesCount`, `primitivesCount`, `materialsCount`, `meshesCount`, `meshBytes` (mesh payload size in bytes), `texturesCount`, `textureBytes`, and `textureResolutions`
- `draco`, a `DracoCompressionReport`, only when a Draco measurement has been recorded. Draco compression is deferred until write time, so `stats.meshBytes` always reflects uncompressed geometry

```ts
const report = await optimizer.getReport()
console.log(report.stats.textureResolutions.before)
console.log(report.stats.textureResolutions.after)
```

---

## `ModelExporter`

```ts
import { ModelExporter } from '@vctrl/core/model-exporter'

const exporter = new ModelExporter()

const glb = await exporter.exportThreeJSGLB(scene)
const gltf = await exporter.exportThreeJSGLTF(scene)
const zip = await exporter.createZIPArchive(gltf, 'model')
```

### Primary methods

| Method                                       | Description                                                |
| -------------------------------------------- | ---------------------------------------------------------- |
| `exportDocumentGLB(document)`                | Export a glTF-Transform `Document` to GLB                  |
| `exportDocumentGLBDraco(document, options?)` | Export a `Document` to GLB with Draco geometry compression |
| `exportDocumentGLTF(document, options?)`     | Export a `Document` to GLTF JSON and assets. `options.draco` runs the same compression as `exportDocumentGLBDraco`, but note the nesting differs: there, the whole `options` argument is the Draco options |
| `exportThreeJSGLB(object)`                   | Export a Three.js object to GLB                            |
| `exportThreeJSUSDZ(object)`                  | Export a Three.js object to USDZ                           |
| `exportThreeJSGLTF(object)`                  | Export a Three.js object to GLTF JSON and assets           |
| `createZIPArchive(result, baseName?)`        | Bundle GLTF and assets into a zip                          |
| `saveToFile(result, filePath)`               | Persist any export result on the Node filesystem           |

---

## Use in API routes

The Vectreal Platform itself runs this pipeline in a browser Web Worker, not on the server; its server modules import only types and constants from `@vctrl/core`. The package works the same way in a Node.js route if that suits your app better. A minimal API route example:

```ts
import { ModelOptimizer } from '@vctrl/core/model-optimizer'

export async function POST(request: Request) {
	const formData = await request.formData()
	const file = formData.get('file') as File

	const buffer = Buffer.from(await file.arrayBuffer())

	const optimizer = new ModelOptimizer()
	await optimizer.loadFromBuffer(new Uint8Array(buffer))
	await optimizer.simplify({ ratio: 0.7 })
	await optimizer.compressTextures({ quality: 80 })

	const optimized = await optimizer.export()

	return new Response(optimized, {
		headers: { 'Content-Type': 'model/gltf-binary' }
	})
}
```

---

## Requirements

`@vctrl/core` runs wherever ES modules load: any current bundler, browser, Web Worker
or Node.js. Loading it with `require()` needs Node.js 20.19, 22.12 or later, with the
`instanceof` caveat under Installation.

`sharp` is an **optional** dependency, not a hard requirement. Install it yourself (`npm install sharp`) to enable native server-side texture compression. When `sharp` is not installed, `compressTextures()` falls back to basic glTF-Transform optimization (deduplication and pruning). In the browser, supply your own `encoder` instead.

---

## Related docs

- [Deployment](https://vectreal.com/docs/self-hosting/deployment)
- [Publishing & Embedding](https://vectreal.com/docs/guides/publish-embed)
- [@vctrl/hooks](https://vectreal.com/docs/packages/hooks)

---

## Source

The full source and README live in [packages/core](https://github.com/Vectreal/vectreal-platform/tree/main/packages/core).

## License

AGPL-3.0-only. See [LICENSE.md](https://github.com/Vectreal/vectreal-platform/blob/main/LICENSE.md).
