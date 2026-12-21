/**
 * `/free-model` left the product and answers with a permanent redirect to
 * `/contact`; `/agenturen` moved to the English `/agencies`. Asserted from the route config too, because a
 * redirect module that no route reaches type-checks and tests clean.
 */
import { describe, expect, it } from 'vitest'

import routes from '../app/routes'
import { loader, RETIRED_PAGES } from '../app/routes/retired-page-redirect'

function redirectFor(path: string) {
	const response = loader({
		request: new Request(`https://vectreal.test${path}`),
		params: {},
		context: {}
	} as never) as Response
	return { status: response.status, location: response.headers.get('Location') }
}

describe('the retired pages', () => {
	it.each(Object.entries(RETIRED_PAGES))(
		'%s moves permanently to %s',
		(from, to) => {
			expect(redirectFor(from)).toEqual({ status: 301, location: to })
		}
	)

	it('drops a letter code rather than carrying it to the page that answers', () => {
		expect(redirectFor('/agenturen?c=K7Q2M9AB').location).toBe('/agencies')
		expect(redirectFor('/free-model?lang=de&c=K7Q2M9AB').location).toBe(
			'/contact'
		)
	})

	it('is reachable: every retired page is a route in the config', () => {
		const paths = routes.map((route) => `/${route.path}`)
		for (const from of Object.keys(RETIRED_PAGES)) {
			expect(paths).toContain(from)
		}
	})
})
