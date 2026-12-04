const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])

/**
 * Exported because the embed access decision needs the identical rule.
 * `preview-api-key-auth.server.ts` carried its own byte-identical copy, so the
 * host comparison that decides whether a site may embed was defined twice with
 * nothing keeping them in step.
 */
export function normalizeHost(host: string): string {
	return host.toLowerCase().trim().replace(/\.+$/, '')
}

function normalizeHostInput(value: string): string {
	const trimmed = value.trim()
	if (!trimmed) {
		return ''
	}

	const maybeUrl = trimmed.includes('://') ? trimmed : `https://${trimmed}`
	try {
		const parsed = new URL(maybeUrl)
		return normalizeHost(parsed.hostname)
	} catch {
		// Genuinely unparseable input only. Callers strip any leading `*.`
		// before calling, so this never sees a wildcard.
		return normalizeHost(trimmed)
	}
}

function isValidHostname(hostname: string): boolean {
	if (!hostname || hostname.length > 253) {
		return false
	}

	if (LOCALHOST_HOSTS.has(hostname)) {
		return true
	}

	const labels = hostname.split('.')
	if (labels.length < 2) {
		return false
	}

	return labels.every(
		(label) =>
			/^[a-z0-9-]{1,63}$/.test(label) &&
			!label.startsWith('-') &&
			!label.endsWith('-')
	)
}

export function normalizeDomainPattern(value: string): string | null {
	const trimmed = value.trim()
	if (!trimmed) {
		return null
	}

	const hasWildcard = trimmed.startsWith('*.')
	if (trimmed.includes('*') && !hasWildcard) {
		return null
	}

	/*
	  Strip the wildcard before parsing rather than letting `new URL` reject it.

	  This used to pass the raw `*.example.com` to `normalizeHostInput` and rely
	  on `new URL('https://*.example.com')` throwing, so that a catch block could
	  strip the prefix. URL parsing accepts the asterisk and reports the hostname
	  verbatim, so that catch was never reached: `isValidHostname` then saw a `*`
	  label and rejected it. The result was that no wildcard could be saved at
	  all, while `isAllowedEmbedHost` matched them correctly and the validator's
	  own error message advertised them as supported. `*.myshopify.com` is the
	  pattern every Shopify storefront needs.
	*/
	const hostPart = hasWildcard ? trimmed.slice(2) : trimmed
	const hostname = normalizeHostInput(hostPart)
	if (!isValidHostname(hostname)) {
		return null
	}

	return hasWildcard ? `*.${hostname}` : hostname
}

export function parseAllowedDomainPatterns(
	rawValue: string | null | undefined
): string[] {
	if (!rawValue) {
		return []
	}

	const values = rawValue
		.split(/\r?\n|,/)
		.map((value) => value.trim())
		.filter(Boolean)

	const normalized = values
		.map((value) => normalizeDomainPattern(value))
		.filter((value): value is string => Boolean(value))

	return Array.from(new Set(normalized))
}

export function validateAllowedDomainInput(
	rawValue: string | null | undefined
):
	| {
			ok: true
			patterns: string[]
	  }
	| {
			ok: false
			message: string
	  } {
	if (!rawValue?.trim()) {
		return { ok: true, patterns: [] }
	}

	const values = rawValue
		.split(/\r?\n|,/)
		.map((value) => value.trim())
		.filter(Boolean)

	for (const value of values) {
		if (!normalizeDomainPattern(value)) {
			return {
				ok: false,
				message:
					'Allowed domains must be exact hosts or leading wildcard hosts (for example: example.com, *.example.com).'
			}
		}
	}

	return { ok: true, patterns: parseAllowedDomainPatterns(rawValue) }
}

export function isAllowedEmbedHost(
	hostname: string,
	patterns: string[]
): boolean {
	const normalizedHost = normalizeHost(hostname)

	if (patterns.length === 0) {
		return false
	}

	for (const pattern of patterns) {
		if (pattern.startsWith('*.')) {
			const suffix = pattern.slice(2)
			if (
				normalizedHost.length > suffix.length &&
				normalizedHost.endsWith(`.${suffix}`)
			) {
				return true
			}
			continue
		}

		if (normalizedHost === pattern) {
			return true
		}
	}

	return false
}

export function isLocalhostLike(hostname: string): boolean {
	const normalizedHost = normalizeHost(hostname)
	return (
		LOCALHOST_HOSTS.has(normalizedHost) ||
		normalizedHost.endsWith('.localhost') ||
		normalizedHost.endsWith('.local')
	)
}

export function extractHostFromHeader(value: string | null): string | null {
	if (!value) {
		return null
	}

	try {
		const parsed = new URL(value)
		return normalizeHost(parsed.hostname)
	} catch {
		return null
	}
}

/**
 * Whether a project's embeds only show on the sites it lists.
 *
 * The owner's switch when they have set it. Until then, read from the list,
 * which is how the projects that had one before the switch existed keep their
 * lock with no write: any stored entry is the lock. Read from what is stored,
 * not from what parses, so an entry the parser rejects (written before
 * validation, or by hand) keeps the project locked, matching nothing, rather
 * than opening it.
 */
export function isEmbedRestricted(project: {
	embedRestricted: boolean | null
	allowedEmbedDomains: string | null
}): boolean {
	if (project.embedRestricted !== null) return project.embedRestricted
	return (project.allowedEmbedDomains ?? '')
		.split(/\r?\n|,/)
		.some((entry) => entry.trim().length > 0)
}
