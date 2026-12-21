import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { isViewerCommand } from './protocol'

/**
 * `isViewerCommand` is the gate every command passes through on its way into
 * the iframe. Its `default: return false` means an unhandled command type is
 * dropped with no error on either side, so each supported type needs an
 * explicit assertion that it survives the crossing.
 */
describe('isViewerCommand', () => {
	it.each([
		{ type: 'activate_camera', cameraId: 'front' },
		{ type: 'focus_hotspot', hotspotId: 'handle' },
		{ type: 'set_controls_enabled', enabled: false },
		{ type: 'set_auto_rotate', enabled: true },
		{ type: 'set_auto_rotate', enabled: true, speed: 0.5 },
		{ type: 'set_controls_options', zoom: true },
		{ type: 'set_controls_options', pan: false },
		{ type: 'set_interaction_hint', enabled: false },
		{ type: 'set_transition', transitionType: 'linear' },
		{ type: 'set_animation_playing', playing: true },
		{ type: 'set_animation_playing', playing: false },
		{ type: 'restart_animation' },
		{ type: 'return_to_scene_view' },
		{ type: 'seek_animation_clip', clipId: 'spin', time: 0 },
		{ type: 'seek_animation_clip', clipId: 'spin', time: 1.25 },
		{ type: 'set_material_variant', variant: 'Peacock Velvet' },
		{ type: 'set_material_variant', variant: null }
	])('accepts %j', (command) => {
		expect(isViewerCommand(command)).toBe(true)
	})

	it.each([
		null,
		undefined,
		'set_animation_playing',
		[],
		{},
		{ type: 42 },
		{ type: 'unknown_command' },
		{ type: 'activate_camera', cameraId: '  ' },
		{ type: 'set_transition', transitionType: 'warp' },
		{ type: 'set_interaction_hint' },
		{ type: 'set_interaction_hint', enabled: 'no' },
		// Animation-specific rejections.
		{ type: 'set_animation_playing' },
		{ type: 'set_animation_playing', playing: 'yes' },
		{ type: 'seek_animation_clip', clipId: 'spin' },
		{ type: 'seek_animation_clip', clipId: '', time: 1 },
		{ type: 'seek_animation_clip', clipId: 'spin', time: -1 },
		{ type: 'seek_animation_clip', clipId: 'spin', time: Number.NaN },
		{ type: 'seek_animation_clip', clipId: 'spin', time: Infinity },
		{ type: 'seek_animation_clip', clipId: 'spin', time: '1' },
		// A missing name is not the file's own materials: that is null.
		{ type: 'set_material_variant' },
		{ type: 'set_material_variant', variant: 2 }
	])('rejects %j', (command) => {
		expect(isViewerCommand(command)).toBe(false)
	})
})

describe('focus_hotspot', () => {
	it.each([
		['no id at all', { type: 'focus_hotspot' }],
		['a blank id', { type: 'focus_hotspot', hotspotId: '   ' }],
		['a non-string id', { type: 'focus_hotspot', hotspotId: 42 }]
	])('refuses %s', (_label, command) => {
		expect(isViewerCommand(command)).toBe(false)
	})
})

/** The viewer's command union, read from source so it covers the next one added. */
const commandTypes = [
	...readFileSync(
		join(import.meta.dirname, '../../viewer/src/types/viewer-interactions.ts'),
		'utf8'
	).matchAll(/export interface \w+ViewerCommand \{\n\ttype: '(\w+)'/g)
].map((match) => match[1])

/**
 * Every command in the union has a case in the guard.
 *
 * `isViewerCommand`'s `default: return false` drops an unregistered command
 * silently, with no error on either side of the iframe - so a command added to
 * the union and forgotten here type-checks, sends, and simply never arrives.
 * The guard reads the union out of the viewer package rather than repeating it,
 * so it covers the next command added, not just this one.
 */
describe('the guard covers the command union', () => {
	const protocol = readFileSync(
		join(import.meta.dirname, 'protocol.ts'),
		'utf8'
	)

	const guard = protocol
		.split('export function isViewerCommand')[1]
		?.split('\nexport ')[0]

	it('found the union and the guard to compare', () => {
		expect(commandTypes.length).toBeGreaterThan(5)
		expect(guard).toBeTruthy()
	})

	it.each(commandTypes)('registers %s', (type) => {
		expect(guard).toContain(`case '${type}':`)
	})
})

/**
 * Every command in the union has a `VectrealEmbed` method.
 *
 * A command the guard accepts and the viewer runs is still unusable from a host
 * page until the SDK sends it: `seek_animation_clip` sat in that state, and the
 * guard above could not see it because it compares the union with the guard,
 * not with the SDK.
 */
describe('the SDK covers the command union', () => {
	const sdk = readFileSync(join(import.meta.dirname, 'embed.ts'), 'utf8')

	it.each(commandTypes)('sends %s', (type) => {
		expect(sdk).toContain(`type: '${type}'`)
	})
})
