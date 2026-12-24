import { globSync, readFileSync } from 'node:fs'
import { dirname, matchesGlob, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * Every repository file an app spec reads is an input of the app's tests.
 *
 * `nx affected` and the task cache only know the files a target declares. A
 * spec that reads `.github/workflows/ci-quality.yaml` or a Terraform script is
 * skipped when only that file changes, and a rerun comes back from the cache,
 * so the check it exists for never runs. That happened to `documented-claims`,
 * `supabase-auth-hooks-sync` and `eslint-house-rules` until `repoContracts`
 * named their files.
 *
 * Covers paths outside `apps/`, `packages/` and `shared/`: those are projects,
 * and the project graph already carries a read of a dependency's files.
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const APP = 'apps/vectreal-platform'

const readJson = (path: string) =>
	JSON.parse(readFileSync(resolve(REPO_ROOT, path), 'utf8'))

/** Changing one of these makes every project affected. */
const FANS_OUT = ['package.json', 'nx.json', 'tsconfig.base.json']

/**
 * A quoted path the repo root holds: `'.github/...'`, `'eslint.config.mts'`.
 * Quotes only, so a backticked name in a comment is not a read.
 */
const REPO_PATH =
	/['"]((?:\.[a-z][\w-]*\/|terraform\/)[^'"\s]+|[\w.-]+\.(?:mts|json|yaml|example))['"]/g

function testInputGlobs(): string[] {
	const { namedInputs } = readJson('nx.json')
	const inputs: unknown[] = readJson(`${APP}/project.json`).targets.test.inputs
	const named = inputs.filter(
		(input): input is string => typeof input === 'string'
	)
	return [...named, 'sharedGlobals']
		.flatMap((name) => namedInputs[name] ?? [])
		.filter((glob: string) => glob.startsWith('{workspaceRoot}/'))
		.map((glob: string) => glob.slice('{workspaceRoot}/'.length))
}

function repoPathsReadBySpecs(): Map<string, string> {
	const found = new Map<string, string>()
	const specs = globSync(`${APP}/{app,tests}/**/*.spec.{ts,tsx}`, {
		cwd: REPO_ROOT
	})
	for (const spec of specs) {
		const source = readFileSync(resolve(REPO_ROOT, spec), 'utf8')
		for (const [, path] of source.matchAll(REPO_PATH)) {
			const onDisk = globSync(path, { cwd: REPO_ROOT }).length > 0
			if (onDisk && !found.has(path)) found.set(path, spec)
		}
	}
	return found
}

describe('repo contract inputs', () => {
	const globs = testInputGlobs()
	const covered = (path: string) =>
		FANS_OUT.includes(path) ||
		globs.some(
			(glob) => matchesGlob(path, glob) || matchesGlob(`${path}/x`, glob)
		)

	it('finds the repo files specs are known to read', () => {
		const paths = [...repoPathsReadBySpecs().keys()]
		expect(paths).toContain('.github/workflows/ci-quality.yaml')
		expect(paths).toContain('terraform/scripts/setup-fly-secrets.sh')
		expect(paths).toContain('.env.development.example')
	})

	it('declares every one of them as an input of the app tests', () => {
		const missing = [...repoPathsReadBySpecs()]
			.filter(([path]) => !covered(path))
			.map(([path, spec]) => `${path} (read by ${spec})`)
		expect(missing).toEqual([])
	})
})
