import { readdirSync } from 'fs'
import path from 'path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { bundleGraph } from '../../bundle-graph.mts'
import {
	manifestExternals,
	publishedDeclarations,
	scopedStylesheet,
	whitespaceMinified
} from '../../vite.library.mts'

export default defineConfig({
	root: import.meta.dirname,
	cacheDir: '../../node_modules/.vite/packages/@vctrl/viewer',
	resolve: { tsconfigPaths: true },
	plugins: [
		tailwindcss(),
		react(),
		publishedDeclarations(import.meta.dirname),
		manifestExternals(import.meta.dirname),
		bundleGraph(),
		whitespaceMinified(),
		// The published stylesheet matches only inside a viewer, so an app's own
		// Tailwind classes keep winning everywhere else on its page.
		scopedStylesheet('style.css', '.vctrl-viewer')
	],

	build: {
		emptyOutDir: true,
		reportCompressedSize: true,
		cssCodeSplit: false,
		lib: {
			entry: {
				// The source entry plus the Tailwind utilities a consumer of the
				// bundle cannot generate; see `src/package.css`.
				index: path.resolve(import.meta.dirname, 'src/index.package.ts'),
				// Dependency-free, so a consumer that only needs the hotspot list
				// rules does not pull React, three and drei in behind them.
				hotspots: path.resolve(import.meta.dirname, 'src/hotspots.ts'),
				// `three` only: the flight as a pure function, for a renderer that
				// samples frames itself.
				'camera-flight': path.resolve(
					import.meta.dirname,
					'src/camera-flight.ts'
				),
				// React only: the still a scene shows until a visitor asks for it,
				// for a page that must not download three before then.
				poster: path.resolve(import.meta.dirname, 'src/poster.ts'),
				// three and three-mesh-bvh: the model raycast, for a host that casts
				// every frame. Its own entry, as the viewer loads it on demand.
				raycast: path.resolve(import.meta.dirname, 'src/raycast.ts'),
				// Each language its own file, `@vctrl/viewer/locales/de`, which the
				// viewer also loads on demand: a page gets only the one it shows.
				...Object.fromEntries(
					readdirSync(path.resolve(import.meta.dirname, 'src/locales'))
						.filter(
							(file) => /^[\w-]+\.ts$/.test(file) && !file.includes('.spec')
						)
						.map((file) => [
							`locales/${file.slice(0, -3)}`,
							path.resolve(import.meta.dirname, 'src/locales', file)
						])
				)
			},
			name: '@vctrl/viewer',
			// ES modules only: Node.js 20.19, 22.12 and later `require()` them too,
			// so a CommonJS copy would only add a second instance of each module.
			formats: ['es'],
			fileName: (_format, entry) => `${entry}.js`,
			cssFileName: 'style'
		}
	}
})
