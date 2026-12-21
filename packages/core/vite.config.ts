import * as path from 'path'

import { defineConfig } from 'vite'

import { bundleGraph } from '../../bundle-graph.mts'
import {
	manifestExternals,
	publishedDeclarations,
	whitespaceMinified
} from '../../vite.library.mts'

export default defineConfig({
	root: import.meta.dirname,
	cacheDir: '../../node_modules/.vite/packages/@vctrl/core',

	resolve: { tsconfigPaths: true },
	plugins: [
		publishedDeclarations(import.meta.dirname),
		manifestExternals(import.meta.dirname),
		bundleGraph(),
		whitespaceMinified()
	],

	// Configuration for building your library.
	// See: https://vitejs.dev/guide/build.html#library-mode
	build: {
		emptyOutDir: true,
		reportCompressedSize: true,
		lib: {
			entry: {
				index: path.resolve(import.meta.dirname, 'src/index.ts'),
				'model-formats': path.resolve(
					import.meta.dirname,
					'src/model-formats/index.ts'
				),
				'model-loader': path.resolve(
					import.meta.dirname,
					'src/model-loader/index.ts'
				),
				'model-optimizer': path.resolve(
					import.meta.dirname,
					'src/model-optimizer/index.ts'
				),
				'model-exporter': path.resolve(
					import.meta.dirname,
					'src/model-exporter/index.ts'
				),
				'material-overrides': path.resolve(
					import.meta.dirname,
					'src/material-overrides/index.ts'
				),
				// Browser only, and loaded by the viewer on demand: the material
				// variant picker's swatches.
				'material-swatches': path.resolve(
					import.meta.dirname,
					'src/material-swatches/index.ts'
				),
				'light-bake': path.resolve(
					import.meta.dirname,
					'src/light-bake/index.ts'
				),
				'occlusion-bake': path.resolve(
					import.meta.dirname,
					'src/occlusion-bake/index.ts'
				),
				'scene-camera': path.resolve(
					import.meta.dirname,
					'src/scene-camera/index.ts'
				),
				// Dependency-free: the viewer's languages, for a page that shows a
				// scene's poster before it downloads anything that draws in 3D.
				'viewer-locale': path.resolve(
					import.meta.dirname,
					'src/viewer-locale/index.ts'
				),
				'camera-schema': path.resolve(
					import.meta.dirname,
					'src/camera-schema/index.ts'
				),
				node: path.resolve(import.meta.dirname, 'src/node/index.ts')
			},
			name: '@vctrl/core',
			// ES modules only: Node.js 20.19, 22.12 and later `require()` them too,
			// so a CommonJS copy would only add a second instance of each module.
			formats: ['es'],
			// Each subpath beside its declarations. As `model-formats.js` at the root
			// it shadowed the `model-formats/` folder of types: TypeScript resolves
			// `./model-formats` to a script before a folder, and the script has none.
			fileName: (_format, entry) =>
				entry === 'index' ? 'index.js' : `${entry}/index.js`
		}
	}
})
