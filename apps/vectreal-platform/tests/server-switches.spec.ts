import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	isServerSwitchOn,
	SERVER_SWITCHES
} from '../app/lib/server-switches.server'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, '../../..', path), 'utf8')
const SCRIPT = read('terraform/scripts/setup-fly-secrets.sh')
const WORKFLOW = read('.github/workflows/cd-platform-secrets.yaml')
const EXAMPLE = read('.env.development.example')

afterEach(() => {
	vi.unstubAllEnvs()
})

describe.each(SERVER_SWITCHES)('%s', (name) => {
	it.each(['true', ' true\n'])('is on for %j', (value) => {
		vi.stubEnv(name, value)
		expect(isServerSwitchOn(name)).toBe(true)
	})

	it.each([undefined, '', 'false', '1', 'yes', 'on', 'TRUE', '"true"'])(
		'is off for %j',
		(value) => {
			vi.stubEnv(name, value)
			expect(isServerSwitchOn(name)).toBe(false)
		}
	)

	it('is known wherever the settings of an environment are kept', () => {
		const switches = SCRIPT.match(/^FLY_SWITCHES=\(\n([\s\S]*?)^\)/m)?.[1]
		expect(switches).toContain(`"${name}"`)
		expect(WORKFLOW).toContain(`${name}: \${{ secrets.${name} }}`)
		for (const line of [name, `${name}_STAGING`, `${name}_PROD`]) {
			expect(EXAMPLE).toMatch(new RegExp(`^${line}=$`, 'm'))
		}
	})
})

describe('the value the secrets sync sends for a switch', () => {
	const resolver = SCRIPT.match(/^resolve_switch\(\) \{[\s\S]*?^\}/m)?.[0]

	const resolve = (envFile: string, env: Record<string, string>) =>
		execFileSync(
			'bash',
			[
				'-c',
				`ENV_FILE="$1"\n${resolver}\nresolve_switch SWITCH PROD`,
				'_',
				envFile
			],
			{ encoding: 'utf8', env: { ...process.env, ...env } }
		)

	it('is never the one the local dev server runs with', () => {
		const localFile = import.meta.filename
		expect(resolve(localFile, { SWITCH: 'true' })).toBe('')
		expect(resolve(localFile, { SWITCH: 'false', SWITCH_PROD: 'true' })).toBe(
			'true'
		)
	})

	it("is the GitHub Environment's own where there is no local file", () => {
		expect(resolve('/no/such/file', { SWITCH: 'true' })).toBe('true')
		expect(resolve('/no/such/file', {})).toBe('')
	})

	it('is what the sync asks for', () => {
		expect(SCRIPT).toContain('value="$(resolve_switch "$name" "$ENV")"')
	})
})
