/**
 * The light handle loads apart from the viewer, and only for a host that lets
 * an author move the light.
 *
 * A source guard, because the handle needs a WebGL context this package's
 * runner does not have.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '..', '..')

const sources = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const file = join(dir, name)
		if (statSync(file).isDirectory()) return sources(file)
		return /\.tsx?$/.test(name) && !/\.(spec|stories)\.tsx?$/.test(name)
			? [file]
			: []
	})

const shadows = readFileSync(
	join(SRC, 'components/scene/scene-shadows.tsx'),
	'utf8'
)

describe('the light handle', () => {
	it('loads apart from the viewer, so a visitor’s page never fetches it', () => {
		expect(shadows).toMatch(
			/const ShadowLightGizmo = lazy(?:<[\s\S]*?>)?\(\(\) =>\s*import\('\.\/shadow-light-gizmo'\)\.catch\(\(\) => \(\{ default: \(\) => null \}\)\)/
		)
		// No module bundles it eagerly; a type-only import is erased.
		const eager = sources(SRC)
			.filter((file) =>
				/^\s*(?:(?:import|export)\s+(?!type\b)(?:[\w*\s,]+|[\w\s,]*\{[^}]*\})\s*from\s+|import\s+)['"][^'"]*shadow-light-gizmo['"]/m.test(
					readFileSync(file, 'utf8')
				)
			)
			.map((file) => relative(SRC, file))
		expect(eager).toEqual([])
	})

	it('is drawn only while the host lets the light be moved', () => {
		expect(shadows).toMatch(
			/\{lightEditable && onLightChange && handlePosition && \(\s*<Suspense fallback=\{null\}>\s*<ShadowLightGizmo/
		)
	})
})
