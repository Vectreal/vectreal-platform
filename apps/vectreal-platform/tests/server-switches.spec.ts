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
		// In no other list: those send the local server's value too.
		const lists = [...SCRIPT.matchAll(/^(\w+)=\(\n([\s\S]*?)^\)/gm)]
			.filter(([, , names]) => names.includes(`"${name}"`))
			.map(([, list]) => list)
		expect(lists).toEqual(['FLY_SWITCHES'])
		expect(WORKFLOW).toContain(`${name}: \${{ secrets.${name} }}`)
		for (const line of [name, `${name}_STAGING`, `${name}_PROD`]) {
			expect(EXAMPLE).toMatch(new RegExp(`^${line}=$`, 'm'))
		}
	})
})

/** Runs the script's own sync against a `flyctl` that prints what it is told. */
function sync(env: Record<string, string>): string[] {
	const part = (start: string) => {
		const code = SCRIPT.match(new RegExp(`^${start}[\\s\\S]*?^[})]`, 'm'))?.[0]
		if (!code) throw new Error(`no ${start} in the script`)
		return code
	}
	const program = [
		'section() { :; }; ok() { :; }; warn() { :; }; err() { :; }',
		'flyctl() { printf "%s\\n" "$@"; }',
		'STAGE_ONLY=true',
		'FLY_SECRETS_REQUIRED=(NEEDED) FLY_SECRETS_SHARED=(NEEDED) FLY_SECRETS_OPTIONAL=(NEEDED)',
		'FLY_SWITCHES=(SWITCH)',
		part('resolve\\(\\) \\{'),
		part('resolve_switch\\(\\) \\{'),
		part('sync_fly_secrets\\(\\) \\{'),
		'sync_fly_secrets prod app'
	].join('\n')
	return execFileSync('bash', ['-c', program], {
		encoding: 'utf8',
		env: { PATH: process.env.PATH, ...env } as unknown as NodeJS.ProcessEnv
	})
		.split('\n')
		.filter((line) => line.startsWith('SWITCH='))
}

describe('what the secrets sync sends for a switch', () => {
	const CI = { GITHUB_ACTIONS: 'true' }

	it('is never the value the local dev server runs with', () => {
		expect(sync({ SWITCH: 'true' })).toEqual([])
		expect(sync({ SWITCH: 'true', SWITCH_PROD: 'false' })).toEqual([
			'SWITCH=false'
		])
		expect(sync({ SWITCH: 'false', SWITCH_PROD: 'true' })).toEqual([
			'SWITCH=true'
		])
	})

	it('is the value of the GitHub Environment in the workflow', () => {
		expect(sync({ ...CI, SWITCH: 'true' })).toEqual(['SWITCH=true'])
	})

	it('is nothing without a value, so a sync turns nothing off', () => {
		expect(sync(CI)).toEqual([])
		expect(sync({ SWITCH_PROD: '' })).toEqual([])
	})

	it('is only warned about when it is missing', () => {
		expect(SCRIPT).toMatch(
			/for name in "\$\{FLY_SECRETS_OPTIONAL\[@\]\}" "\$\{FLY_SWITCHES\[@\]\}"; do\n\s*warn_fly_secret "\$app" "\$name"/
		)
	})
})
