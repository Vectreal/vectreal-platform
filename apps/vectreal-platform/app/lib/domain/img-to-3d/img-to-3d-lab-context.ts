import { createContext } from 'react-router'

import type { RouterContextProvider } from 'react-router'

/**
 * Where the lab layout's middleware leaves the access it resolved. Pure, so a
 * spec can hand a loader the context the middleware would have built.
 */
export const imgTo3dLabContext = createContext<{ organizationId: string }>()

/**
 * The organization the lab works in, as the lab layout's gate resolved it.
 * Throws outside the lab, so a loader can never run on access nobody checked.
 */
export function imgTo3dLabAccessFrom(
	context: Readonly<RouterContextProvider>
): { organizationId: string } {
	return context.get(imgTo3dLabContext)
}
