import { describe, expect, it } from 'vitest'

import { unframedDocumentHeaders } from './unframed-document-headers'

describe('unframedDocumentHeaders', () => {
	it('carries every cookie the action set, beside the loader cookies', () => {
		const loaderHeaders = new Headers()
		loaderHeaders.append('Set-Cookie', 'loader=1')
		const actionHeaders = new Headers()
		actionHeaders.append('Set-Cookie', 'sb-access=a')
		actionHeaders.append('Set-Cookie', 'sb-refresh=b')

		expect(
			unframedDocumentHeaders({ loaderHeaders, actionHeaders }).getSetCookie()
		).toEqual(['loader=1', 'sb-access=a', 'sb-refresh=b'])
	})

	it('forbids framing', () => {
		const headers = unframedDocumentHeaders({
			loaderHeaders: new Headers(),
			actionHeaders: new Headers()
		})
		expect(headers.get('Content-Security-Policy')).toBe(
			"frame-ancestors 'none'"
		)
		expect(headers.get('X-Frame-Options')).toBe('DENY')
	})
})
