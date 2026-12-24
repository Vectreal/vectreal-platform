/**
 * Document headers for a page whose one button gives something away: allowing
 * an agent in, or joining an organization. It must never be framed: another
 * site could overlay it and have the user press the button without knowing.
 *
 * The action's cookies are carried too. When a route exports `headers`, React
 * Router builds a non-redirect action response from it, so a session the
 * action refreshed would otherwise lose its rotated refresh token on a 400,
 * and the browser would be signed out once the old one expires.
 */
export function unframedDocumentHeaders(input: {
	loaderHeaders: Headers
	actionHeaders: Headers
}): Headers {
	const headers = new Headers(input.loaderHeaders)
	for (const cookie of input.actionHeaders.getSetCookie()) {
		headers.append('Set-Cookie', cookie)
	}
	headers.set('Content-Security-Policy', "frame-ancestors 'none'")
	headers.set('X-Frame-Options', 'DENY')
	return headers
}
