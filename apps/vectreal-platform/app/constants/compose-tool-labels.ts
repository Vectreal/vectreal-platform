import type { ComposeTool } from '../types/publisher-config'

/**
 * Each composing tool's name. Apart from `compose-tools.ts`, which holds the
 * tools' components, so the server can name a tool too.
 */
export const COMPOSE_TOOL_LABELS = {
	lighting: 'Lighting',
	background: 'Background',
	materials: 'Materials',
	'camera-controls': 'Camera',
	hotspots: 'Hotspots',
	animation: 'Animation'
} as const satisfies Record<ComposeTool, string>
