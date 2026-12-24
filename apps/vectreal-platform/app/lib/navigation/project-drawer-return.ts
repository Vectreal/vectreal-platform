/**
 * Where a drawer about a project sends the user after a successful save.
 *
 * The value is client-supplied, so it is matched against the two shapes
 * these drawers issue rather than prefix-tested - `/dashboard/projects` is a
 * prefix of `/dashboard/projects.evil.example`, and a prefix test would also let
 * a protocol-relative `//host` through.
 *
 * The query string is preserved but never inspected: the list keeps its view,
 * search, sort and page there, and dropping it returned the user to a default
 * grid instead of the table they were reading.
 */
export function resolveReturnTo(
	raw: FormDataEntryValue | null,
	projectId: string
): string {
	const fallback = `/dashboard/projects/${projectId}`
	if (typeof raw !== 'string') {
		return fallback
	}

	// A CR or LF in a Location header is header injection, so refuse outright
	// rather than trying to sanitize it.
	if (/[\u0000-\u001f\u007f]/.test(raw)) {
		return fallback
	}

	const queryIndex = raw.indexOf('?')
	const pathname = queryIndex === -1 ? raw : raw.slice(0, queryIndex)
	const search = queryIndex === -1 ? '' : raw.slice(queryIndex)

	if (pathname !== '/dashboard/projects' && pathname !== fallback) {
		return fallback
	}

	return `${pathname}${search}`
}
