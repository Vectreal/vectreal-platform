/**
 * The secrets sync runs in CI on the CLI `superfly/flyctl-actions/setup-flyctl`
 * installs, and that action puts only `flyctl` on the PATH. A laptop with
 * Homebrew's flyctl has both `fly` and `flyctl`, so a bare `fly` call worked
 * by hand and failed every CI run at its prerequisite check.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')

const SCRIPT = read('terraform/scripts/setup-fly-secrets.sh')
const WORKFLOW = read('.github/workflows/cd-platform-secrets.yaml')

describe('the Fly secrets sync', () => {
	it('runs on the runner that installs flyctl', () => {
		expect(WORKFLOW).toContain('superfly/flyctl-actions/setup-flyctl')
	})

	it('calls the CLI by the one name that action installs', () => {
		const code = SCRIPT.split('\n').filter(
			(line) => !line.trimStart().startsWith('#')
		)
		const bareFly = code.filter((line) => /(^|[\s"'$(;|&])fly\s/.test(line))
		expect(bareFly).toEqual([])
		expect(SCRIPT).toContain('for cmd in flyctl curl jq')
	})
})
