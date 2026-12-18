import type { MaterialOverride } from '@vctrl/core'

/** One edit as a string that does not depend on the order of its fields. */
const canonical = (override: MaterialOverride) =>
	JSON.stringify(
		Object.entries(override)
			.filter(([, value]) => value !== undefined)
			.sort(([a], [b]) => (a < b ? -1 : 1))
	)

/**
 * Whether two lists hold the same material edits: what a document carries
 * against what the scene asks for. Field order is ignored (a saved section
 * comes back from the server in its own order), list order is not, since a
 * list is kept in the order the edits were first made.
 */
export const materialEditsMatch = (
	a: readonly MaterialOverride[],
	b: readonly MaterialOverride[]
): boolean =>
	a.length === b.length &&
	a.every((override, i) => canonical(override) === canonical(b[i]))
