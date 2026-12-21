import { describe, expect, it } from 'vitest'

import {
	decideEmbedAccess,
	decidePublicEmbedAccess,
	getPreviewTokenFromRequest,
	hasPreviewTokenCredential,
	isEmbedRequestHostAllowed,
	KEY_USE_RECORD_INTERVAL_MS,
	resolveRequestHostContext,
	shouldRecordKeyUse,
	type EmbedKeyMatch,
	type PublishedEmbedProject
} from './embed-access-policy'

/**
 * The decision that lets a third-party page load a published scene.
 *
 * Until this module was split out of `preview-api-key-auth.server.ts` none of it
 * could be tested: that file calls `getDbClient()` at module scope, so importing
 * it threw `Missing DATABASE_URL`. The rule guarding every embed on every
 * customer site had no test, and the two production failures on this path were
 * both found by a customer rather than by CI.
 *
 * The cases below are written against the allowlist string as an owner actually
 * saves it, so they exercise the join between this module and
 * `embed-domain-policy` rather than a hand-built pattern array. That seam is
 * where the wildcard bug lived.
 */

const ORG = 'org-1'
const OTHER_ORG = 'org-2'

function keyMatch(overrides: Partial<EmbedKeyMatch> = {}): EmbedKeyMatch {
	return {
		apiKeyId: 'key-1',
		projectId: 'project-1',
		userId: 'user-1',
		apiKeyOrganizationId: ORG,
		projectOrganizationId: ORG,
		allowedEmbedDomains: 'store.example.com',
		embedRestricted: null,
		lastUsedAt: null,
		...overrides
	}
}

function embedRequest({
	appHost = 'vectreal.com',
	token = 'vctrl_live',
	referer,
	origin,
	authorization
}: {
	appHost?: string
	token?: string | null
	referer?: string
	origin?: string
	authorization?: string
} = {}): Request {
	const url = new URL(`https://${appHost}/embed/project-1/scene-1`)
	if (token) url.searchParams.set('token', token)

	const headers = new Headers()
	if (referer) headers.set('referer', referer)
	if (origin) headers.set('origin', origin)
	if (authorization) headers.set('authorization', authorization)

	return new Request(url, { headers })
}

describe('getPreviewTokenFromRequest', () => {
	it('reads the query parameter', () => {
		expect(getPreviewTokenFromRequest(embedRequest({ token: 'abc' }))).toBe(
			'abc'
		)
	})

	it('falls back to a bearer header', () => {
		const request = embedRequest({ token: null, authorization: 'Bearer abc' })
		expect(getPreviewTokenFromRequest(request)).toBe('abc')
	})

	it.each([
		['a non-bearer scheme', 'Basic abc'],
		['a scheme with no token', 'Bearer'],
		['an empty token', 'Bearer    ']
	])('returns null for %s', (_label, authorization) => {
		const request = embedRequest({ token: null, authorization })
		expect(getPreviewTokenFromRequest(request)).toBeNull()
	})

	it('returns null when neither is present', () => {
		expect(getPreviewTokenFromRequest(embedRequest({ token: null }))).toBeNull()
	})
})

describe('resolveRequestHostContext', () => {
	it('prefers referer over origin', () => {
		const request = embedRequest({
			referer: 'https://store.example.com/products/1',
			origin: 'https://other.example.com'
		})
		expect(resolveRequestHostContext(request)).toEqual({
			host: 'store.example.com',
			source: 'referer'
		})
	})

	it('uses origin when referer is absent', () => {
		const request = embedRequest({ origin: 'https://store.example.com' })
		expect(resolveRequestHostContext(request)).toEqual({
			host: 'store.example.com',
			source: 'origin'
		})
	})

	it('reports missing when a page sends neither', () => {
		expect(resolveRequestHostContext(embedRequest())).toEqual({
			host: null,
			source: 'missing'
		})
	})
})

describe('isEmbedRequestHostAllowed', () => {
	it('allows a host the owner saved', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ referer: 'https://store.example.com/p/1' }),
				allowedEmbedDomains: 'store.example.com',
				embedRestricted: null
			})
		).toBe(true)
	})

	it('refuses a host the owner did not save', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ referer: 'https://evil.example.com/' }),
				allowedEmbedDomains: 'store.example.com',
				embedRestricted: null
			})
		).toBe(false)
	})

	/*
	  The join with embed-domain-policy. A wildcard has to survive being stored
	  as text and read back before it can allow anything, which is exactly what
	  was broken: the matcher understood `*.myshopify.com` and nothing could save
	  one.
	*/
	it('allows a storefront under a saved wildcard', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({
					referer: 'https://my-store.myshopify.com/products/shoe'
				}),
				allowedEmbedDomains: '*.myshopify.com',
				embedRestricted: null
			})
		).toBe(true)
	})

	it('refuses a lookalike of a saved wildcard', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ referer: 'https://evilmyshopify.com/' }),
				allowedEmbedDomains: '*.myshopify.com',
				embedRestricted: null
			})
		).toBe(false)
	})

	/*
	  An empty list is no restriction. It used to refuse every third-party site,
	  so "no domains" meant "embeds nowhere".
	*/
	it('keeps a project locked whose stored entries no longer parse', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ referer: 'https://evil.example/' }),
				allowedEmbedDomains: 'shop_store.example.com',
				embedRestricted: null
			})
		).toBe(false)
	})

	it.each([null, '', '  \n ', ' , '])(
		'allows every third-party host when the list is %j',
		(allowedEmbedDomains) => {
			expect(
				isEmbedRequestHostAllowed({
					request: embedRequest({ referer: 'https://store.example.com/' }),
					allowedEmbedDomains,
					embedRestricted: null
				})
			).toBe(true)
		}
	)

	/*
	  The Notion case: a host that sends neither `Referer` nor `Origin`. Open
	  when the project lists nothing, refused (below) when it lists sites.
	*/
	it('allows a request with no referer or origin when the list is empty', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ appHost: 'vectreal.com' }),
				allowedEmbedDomains: null,
				embedRestricted: null
			})
		).toBe(true)
	})

	/*
	  Why "Test embed URL" in the publisher cannot check a customer's allowlist:
	  a request from Vectreal itself matches the application host and is allowed
	  whatever the project says.
	*/
	it('allows a request from the application host itself, whatever the list says', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({
					appHost: 'vectreal.com',
					referer: 'https://vectreal.com/publisher/scene-1'
				}),
				allowedEmbedDomains: 'store.example.com',
				embedRestricted: null
			})
		).toBe(true)
	})

	/*
	  The `noreferrer` trap. Opening the embed URL with 'noopener,noreferrer'
	  strips Referer, and in production that is refused - so the button that was
	  meant to prove the embed works reports it as broken.
	*/
	it('refuses a request with no referer or origin in production', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ appHost: 'vectreal.com' }),
				allowedEmbedDomains: 'store.example.com',
				embedRestricted: null
			})
		).toBe(false)
	})

	it('allows the same request against a localhost application host', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ appHost: 'localhost' }),
				allowedEmbedDomains: 'store.example.com',
				embedRestricted: null
			})
		).toBe(true)
	})
})

describe('decideEmbedAccess', () => {
	it('reports missing_token when no token was sent', () => {
		expect(
			decideEmbedAccess({
				request: embedRequest({ token: null }),
				token: null,
				match: keyMatch()
			})
		).toEqual({ ok: false, error: 'missing_token' })
	})

	it('reports invalid_token when no live key matched', () => {
		expect(
			decideEmbedAccess({
				request: embedRequest(),
				token: 'vctrl_live',
				match: null
			})
		).toEqual({ ok: false, error: 'invalid_token' })
	})

	/*
	  A real key pointed at another organization's project must be
	  indistinguishable from a fake one. A distinct code would confirm the token
	  is genuine, which is an oracle worth walking.
	*/
	it('reports invalid_token, not a distinct code, when the key belongs to another organization', () => {
		expect(
			decideEmbedAccess({
				request: embedRequest({ referer: 'https://store.example.com/' }),
				token: 'vctrl_live',
				match: keyMatch({ apiKeyOrganizationId: OTHER_ORG })
			})
		).toEqual({ ok: false, error: 'invalid_token' })
	})

	it('reports domain_not_allowed for a live key on an unlisted site', () => {
		expect(
			decideEmbedAccess({
				request: embedRequest({ referer: 'https://evil.example.com/' }),
				token: 'vctrl_live',
				match: keyMatch()
			})
		).toEqual({ ok: false, error: 'domain_not_allowed' })
	})

	/*
	  `organizationId` is the project's owner, not the key's. They are required
	  to match above, so the value is the same - but what a caller wants it for
	  is "whose plan governs this embed", and that is a property of the scene.
	*/
	it('returns the key identity on success', () => {
		expect(
			decideEmbedAccess({
				request: embedRequest({ referer: 'https://store.example.com/p/1' }),
				token: 'vctrl_live',
				match: keyMatch()
			})
		).toEqual({
			ok: true,
			apiKeyId: 'key-1',
			projectId: 'project-1',
			userId: 'user-1',
			organizationId: ORG
		})
	})

	it('lets a Shopify storefront through end to end', () => {
		expect(
			decideEmbedAccess({
				request: embedRequest({
					referer: 'https://my-store.myshopify.com/products/shoe'
				}),
				token: 'vctrl_live',
				match: keyMatch({ allowedEmbedDomains: '*.myshopify.com' })
			})
		).toEqual({
			ok: true,
			apiKeyId: 'key-1',
			projectId: 'project-1',
			userId: 'user-1',
			organizationId: ORG
		})
	})
})

describe('the owner switch', () => {
	it('opens a project that lists sites once its owner turns the lock off', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ referer: 'https://www.notion.so/page' }),
				allowedEmbedDomains: 'store.example.com',
				embedRestricted: false
			})
		).toBe(true)
	})

	it('locks a project that lists nothing when its owner turns the lock on', () => {
		expect(
			isEmbedRequestHostAllowed({
				request: embedRequest({ referer: 'https://store.example.com/' }),
				allowedEmbedDomains: null,
				embedRestricted: true
			})
		).toBe(false)
	})
})

describe('decidePublicEmbedAccess', () => {
	function publishedProject(
		overrides: Partial<PublishedEmbedProject> = {}
	): PublishedEmbedProject {
		return {
			projectId: 'project-1',
			organizationId: ORG,
			allowedEmbedDomains: null,
			embedRestricted: null,
			...overrides
		}
	}

	it('reports not_published when no published scene matched', () => {
		expect(
			decidePublicEmbedAccess({
				request: embedRequest({ token: null }),
				project: null
			})
		).toEqual({ ok: false, error: 'not_published' })
	})

	it('serves an unrestricted project on any site, with no key identity', () => {
		expect(
			decidePublicEmbedAccess({
				request: embedRequest({
					token: null,
					referer: 'https://www.notion.so/page'
				}),
				project: publishedProject()
			})
		).toEqual({
			ok: true,
			apiKeyId: null,
			projectId: 'project-1',
			userId: null,
			organizationId: ORG
		})
	})

	it('holds a restricted project to its list', () => {
		const project = publishedProject({ allowedEmbedDomains: '*.myshopify.com' })

		expect(
			decidePublicEmbedAccess({
				request: embedRequest({
					token: null,
					referer: 'https://my-store.myshopify.com/products/shoe'
				}),
				project
			}).ok
		).toBe(true)
		expect(
			decidePublicEmbedAccess({
				request: embedRequest({
					token: null,
					referer: 'https://elsewhere.example.com/'
				}),
				project
			})
		).toEqual({ ok: false, error: 'domain_not_allowed' })
	})

	/*
	  The home page's tour: our own page frames a keyless embed of a project
	  limited to its own sites, and the frame's Referer is our host.
	*/
	it('serves a restricted project to a page on the application host itself', () => {
		expect(
			decidePublicEmbedAccess({
				request: embedRequest({
					token: null,
					referer: 'https://vectreal.com/'
				}),
				project: publishedProject({
					allowedEmbedDomains: 'store.example.com',
					embedRestricted: true
				})
			}).ok
		).toBe(true)
	})

	it('refuses a restricted project on a host that names no site', () => {
		expect(
			decidePublicEmbedAccess({
				request: embedRequest({ token: null }),
				project: publishedProject({ allowedEmbedDomains: 'store.example.com' })
			})
		).toEqual({ ok: false, error: 'domain_not_allowed' })
	})
})

describe('recording that a key was used', () => {
	const now = new Date('2026-10-03T12:00:00Z')
	const ago = (ms: number) => new Date(now.getTime() - ms)

	it('records the first use, including the first after a rotation', () => {
		expect(shouldRecordKeyUse(null, now)).toBe(true)
	})

	it('skips the write while the last one is fresh', () => {
		expect(shouldRecordKeyUse(ago(KEY_USE_RECORD_INTERVAL_MS - 1), now)).toBe(
			false
		)
	})

	it('writes again once the last one is a full interval old', () => {
		expect(shouldRecordKeyUse(ago(KEY_USE_RECORD_INTERVAL_MS), now)).toBe(true)
	})

	it('skips a write dated in the future, as from another clock', () => {
		expect(shouldRecordKeyUse(ago(-5_000), now)).toBe(false)
	})
})

describe('hasPreviewTokenCredential', () => {
	const request = (query = '', headers: Record<string, string> = {}) =>
		new Request(`https://vectreal.test/embed/p/s${query}`, { headers })

	it('sees a token in the query string', () => {
		expect(hasPreviewTokenCredential(request('?token=abc'))).toBe(true)
	})

	it('sees any Authorization header, Bearer or not', () => {
		expect(
			hasPreviewTokenCredential(request('', { Authorization: 'Basic x' }))
		).toBe(true)
	})

	it('ignores a blank token and a blank header', () => {
		expect(
			hasPreviewTokenCredential(request('?token=%20', { Authorization: ' ' }))
		).toBe(false)
	})
})
