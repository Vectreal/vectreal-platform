/**
 * A Publisher panel's description is two lines.
 *
 * The header of a Compose tool or the Publish panel (`DynamicSidebar`'s
 * `PanelHeader`) is a glance at what the panel is for. One grew to six lines
 * of every field the tool edits, which pushed its controls down the panel. The
 * header clamps the description to two lines, so copy past the limit would be
 * cut short on screen; this spec fails it first. What does not fit goes in the
 * header's `tooltip` or in a caption beside the control it explains.
 *
 * Like the tooltip copy spec, it reads source rather than a render: the tool
 * registry's `description:` entries and every literal `description` given to a
 * `<DynamicSidebar>`. Copy assembled at runtime is not covered.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { PANEL_DESCRIPTION_MAX_LENGTH } from '../app/components/publisher/sidebars/dynamic-sidebar'

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '../app')
const TOOL_REGISTRY = join(
	APP_DIR,
	'components/publisher/sidebars/compose-sidebar/compose-tools.ts'
)

/** A single- or double-quoted literal, escapes included. */
const LITERAL = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`

/** `description: 'copy'`, across the line break prettier inserts. */
const REGISTRY_ENTRY = String.raw`\bdescription:\s*(?:${LITERAL})`

/** `<DynamicSidebar ... description="copy"`. */
const SIDEBAR_PROP = String.raw`<DynamicSidebar\b[^>]*?\bdescription=\{?\s*(?:${LITERAL})`

interface Description {
	source: string
	text: string
}

function collectSourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const full = join(dir, entry)
		if (statSync(full).isDirectory()) return collectSourceFiles(full)
		return /(?<!\.spec)\.tsx?$/.test(entry) ? [full] : []
	})
}

function descriptionsIn(file: string, pattern: string): Description[] {
	const source = readFileSync(file, 'utf8')
	return [...source.matchAll(new RegExp(pattern, 'g'))].flatMap((match) => {
		const literal = match[0].match(new RegExp(LITERAL))
		const text = (literal?.[1] ?? literal?.[2] ?? '')
			.replace(/\\(['"])/g, '$1')
			.trim()
		return text ? [{ source: relative(APP_DIR, file), text }] : []
	})
}

describe('panel descriptions', () => {
	const tools = descriptionsIn(TOOL_REGISTRY, REGISTRY_ENTRY)
	const sidebars = collectSourceFiles(APP_DIR).flatMap((file) =>
		descriptionsIn(file, SIDEBAR_PROP)
	)

	it('finds the descriptions it is meant to be guarding', () => {
		// A collector that matches nothing is a green test that checks nothing.
		expect(tools.length).toBeGreaterThanOrEqual(6)
		expect(sidebars.length).toBeGreaterThanOrEqual(1)
	})

	it('stays within two lines of the panel header', () => {
		const tooLong = [...tools, ...sidebars]
			.filter(({ text }) => text.length > PANEL_DESCRIPTION_MAX_LENGTH)
			.map(({ source, text }) => `${source}: ${text.length} chars - "${text}"`)

		expect(tooLong).toEqual([])
	})
})
