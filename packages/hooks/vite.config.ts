import * as path from 'path'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { bundleGraph } from '../../bundle-graph.mts'
import {
	manifestExternals,
	publishedDeclarations,
	whitespaceMinified
} from '../../vite.library.mts'

export default defineConfig({
	root: import.meta.dirname,
	cacheDir: '../../node_modules/.vite/packages/@vctrl/hooks',

	resolve: { tsconfigPaths: true },
	plugins: [
		react(),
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
				'use-load-model': path.resolve(
					import.meta.dirname,
					'src/use-load-model/index.ts'
				),
				'use-optimize-model': path.resolve(
					import.meta.dirname,
					'src/use-optimize-model/index.ts'
				),
				'use-export-model': path.resolve(
					import.meta.dirname,
					'src/use-export-model/index.ts'
				)
			},
			name: '@vctrl/hooks',
			// ES modules only: Node.js 20.19, 22.12 and later `require()` them too,
			// so a CommonJS copy would only add a second instance of each module.
			formats: ['es'],
			// Each subpath beside its declarations. As `use-load-model.js` at the
			// root it shadowed the `use-load-model/` folder of types: TypeScript
			// resolves `./use-load-model` to a script before a folder, which has none.
			fileName: (_format, entry) =>
				entry === 'index' ? 'index.js' : `${entry}/index.js`
		}
	}
})
