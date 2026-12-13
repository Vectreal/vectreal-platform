import { defineConfig, mergeConfig } from 'vitest/config'

import sharedConfig from '../../vitest.shared.mts'

export default mergeConfig(
	sharedConfig,
	defineConfig({
		resolve: { tsconfigPaths: true },
		test: {
			// A `.tsx` spec that needs a DOM opts in with its own
			// `// @vitest-environment jsdom` docblock.
			environment: 'node',
			include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx'],
			coverage: {
				include: ['src/**/*.{ts,tsx}'],
				exclude: ['src/**/*.d.ts', 'src/**/*.spec.*', 'src/**/*.stories.*'],
				reportsDirectory: '../../coverage/shared/components'
			}
		}
	})
)
