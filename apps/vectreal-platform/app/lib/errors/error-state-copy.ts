import { isRouteErrorResponse } from 'react-router'

/**
 * What every public and embed error state says, in one place.
 *
 * Two surfaces, two tables. The public site can name what went wrong and
 * offer links. The embed renders inside somebody else's page, so it offers at
 * most one action and never a link, and its 404s say nothing about which
 * check failed: the person looking at a broken embed is not always the person
 * who owns it, and telling them whether a scene or key exists would make the
 * embed an id oracle.
 *
 * Both tables are total `Record`s, so a new kind does not compile until it
 * has copy. Pure, with no db import and no `.server` suffix, so a spec can
 * reach it.
 */

export interface ErrorCopy {
	heading: string
	description: string
}

export type PublicErrorKind =
	'not_found' | 'forbidden' | 'request_refused' | 'server_error'

/** Also what the dashboard's route boundary says: one set of words per kind. */

export const PUBLIC_ERROR_COPY: Record<PublicErrorKind, ErrorCopy> = {
	not_found: {
		heading: 'This page does not exist',
		// The site 404 echoes the requested path into this sentence itself.
		description: 'The link may be out of date, or the address mistyped.'
	},
	forbidden: {
		heading: 'You do not have access to this page',
		description:
			'It exists, but not for this account. Sign in with another one, or ask whoever shared the link.'
	},
	/*
	  Any other 4xx a loader threw on purpose: a missing id, something gone. Not
	  "on our side", which would blame the server for a request it refused.
	*/
	request_refused: {
		heading: 'This request could not be completed',
		description:
			'Go back and try again. If it keeps happening, the link may be out of date.'
	},
	server_error: {
		heading: 'Something went wrong on our side',
		description: 'The page did not load. Trying again usually works.'
	}
}

export function publicErrorKind(error: unknown): PublicErrorKind {
	if (isRouteErrorResponse(error)) {
		if (error.status === 404) return 'not_found'
		if (error.status === 403) return 'forbidden'
		if (error.status < 500) return 'request_refused'
	}
	return 'server_error'
}

/**
 * Copy a loader wrote on purpose, when it threw a response with a string body.
 * An uncaught exception's message is never shown: it is written for whoever
 * reads a stack trace, and can name a module or carry a token.
 */
export function routeErrorDetail(error: unknown): string | undefined {
	if (!isRouteErrorResponse(error)) return undefined
	if (typeof error.data !== 'string') return undefined
	const detail = error.data.trim()
	return detail.length > 0 ? detail : undefined
}

/**
 * Where the guide explains the allowed embed domains, written out as text
 * because the embed frame never carries a link. The one address embed copy
 * may name: it is ours, the same for every project, and says nothing about
 * any project's list.
 */
export const EMBED_ALLOWED_DOMAINS_GUIDE =
	'vectreal.com/docs/guides/publish-embed#allowed-embed-domains'

/**
 * What a refused domain tells the person looking at the frame: which host was
 * refused and what the owner can do about it. The host is the requesting
 * page's own, so it discloses nothing that page did not know. It reaches the
 * page as React text, which escapes it.
 *
 * Neither form mentions a key. A published scene embeds with or without one,
 * and both are refused the same way on a site the project does not allow, so
 * "the key is valid" would be false for every keyless embed.
 *
 * With no host, the page sent neither `Referer` nor `Origin`. Notion and some
 * site builders never do, and no entry on the list can match a request that
 * names no host, so adding one is no fix. Turning the restriction off is: it
 * lets the scene show anywhere, Notion included.
 */
export function domainNotAllowedDescription(host: string | null): string {
	const guide = `The guide covers it at ${EMBED_ALLOWED_DOMAINS_GUIDE}.`
	if (host === null) {
		return `This scene only shows on certain sites, and this page does not say which site it is on. Some places, like Notion and some site builders, never say, so the scene cannot show there. If you own the project, turn off Only show on my sites in the project's settings on the Vectreal dashboard to let it show anywhere. ${guide}`
	}
	return `${host} is not one of the sites this scene may show on. If you own the project, add ${host} to Allowed embed domains in the project's settings on the Vectreal dashboard, or turn off Only show on my sites to let it show anywhere. ${guide}`
}

export type EmbedErrorKind =
	'not_available' | 'domain_not_allowed' | 'busy' | 'load_failed'

export interface EmbedErrorCopy extends ErrorCopy {
	/** Only a failure that might be transient offers a way to try again. */
	retryable: boolean
}

export const EMBED_ERROR_COPY: Record<EmbedErrorKind, EmbedErrorCopy> = {
	not_available: {
		heading: 'This embed is not available',
		description: 'Check the embed code on this page.',
		retryable: false
	},
	domain_not_allowed: {
		heading: 'This site is not allowed to show this embed',
		/*
		  The host-less form, for a request that sent no `Referer` or `Origin`;
		  `domainNotAllowedDescription` names the host when there is one.
		  Neither names the list: echoing the allowed domains would hand an
		  unknown visitor the inventory of every site the owner embeds on.
		*/
		description: domainNotAllowedDescription(null),
		retryable: false
	},
	busy: {
		heading: 'This embed is busy right now',
		description: 'Too many requests reached it at once.',
		retryable: true
	},
	load_failed: {
		heading: 'This embed did not load',
		description:
			'The scene could not be fetched. It may be a passing network problem.',
		retryable: true
	}
}

/** The reason the embed loader states on every refusal it throws. */
export type EmbedRefusalReason = Exclude<EmbedErrorKind, 'load_failed'>

export function embedErrorKind(error: unknown): EmbedErrorKind {
	if (isRouteErrorResponse(error)) {
		const reason = (error.data as { reason?: unknown } | null)?.reason
		if (reason === 'domain_not_allowed') return 'domain_not_allowed'
		if (error.status === 429) return 'busy'
		if (error.status < 500) return 'not_available'
	}
	return 'load_failed'
}

/**
 * The host a domain refusal named, or `null` for any other error, so a host
 * is only ever shown beside the copy that explains it.
 */
export function embedRefusedHost(error: unknown): string | null {
	if (embedErrorKind(error) !== 'domain_not_allowed') return null
	const host = (error as { data: { host?: unknown } }).data.host
	return typeof host === 'string' && host.length > 0 ? host : null
}
