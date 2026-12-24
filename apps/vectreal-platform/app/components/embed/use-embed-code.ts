import { useCallback, useMemo, useSyncExternalStore } from 'react'

import {
	buildEmbedAgentPrompt,
	buildEmbedUrl,
	buildResponsiveEmbedSnippet,
	buildSdkEmbedSnippet
} from '../../lib/domain/embed/embed-snippet'

import type { AiHandoffKind } from '../../lib/ai-handoff/ai-handoff-targets'
import type { EmbedApiKeysApi } from './use-embed-api-keys'

interface UseEmbedCodeParams {
	sceneId: string
	projectId: string
	keysApi: EmbedApiKeysApi
	/** Whether the snippet carries the key `keysApi` picked. */
	useKey: boolean
}

export interface EmbedCode {
	/** One string per view of the snippet; empty until there is one. */
	code: { html: string; sdk: string; url: string }
	/** Whether there is a snippet to copy at all. */
	ready: boolean
	/** Opens the embed URL in a new tab, as a visitor would load it. */
	openEmbedUrl: () => void
	/** The prompt that has an agent or a chat put this snippet on a site. */
	agentPrompt: (kind: AiHandoffKind) => string
}

const subscribeToNothing = () => () => undefined

/**
 * The embed for one scene, as every surface that offers it builds it: the
 * Publish view's Embed Code item and the Publisher's copy button.
 */
export function useEmbedCode({
	sceneId,
	projectId,
	keysApi,
	useKey
}: UseEmbedCodeParams): EmbedCode {
	// Read after mount rather than during render, because `window` is not a
	// thing a render may reach for. Neither host server-renders the snippet.
	// The server does not know it; a panel opened later has it at once.
	const origin = useSyncExternalStore(
		subscribeToNothing,
		() => window.location.origin,
		() => ''
	)

	const embedUrl = useMemo(() => {
		if (!origin) return ''
		if (!useKey) return buildEmbedUrl({ origin, projectId, sceneId })
		if (!keysApi.token) return ''

		return buildEmbedUrl({
			origin,
			projectId,
			sceneId,
			token: keysApi.token
		})
	}, [origin, projectId, sceneId, useKey, keysApi.token])

	/*
	  With "Use an API key" on, a snippet without a key is not a keyless one,
	  it is not what was asked for: `buildEmbedUrl` omits the parameter rather
	  than failing, so the result would look finished while carrying no key the
	  owner could revoke. Nothing is offered to copy until there is a key
	  behind it.
	*/
	const ready = Boolean(embedUrl)

	const code = useMemo(
		() => ({
			html: embedUrl ? buildResponsiveEmbedSnippet({ src: embedUrl }) : '',
			sdk: embedUrl ? buildSdkEmbedSnippet({ src: embedUrl }) : '',
			url: embedUrl
		}),
		[embedUrl]
	)

	const agentPrompt = useCallback(
		(kind: AiHandoffKind) =>
			buildEmbedAgentPrompt({
				kind,
				code,
				projectId,
				sceneId,
				allowedDomains: keysApi.allowedDomains,
				// Unread until the keys answer: the keyless snippet is offered
				// before they do, and a fallback `false` would say "any site".
				embedRestricted: keysApi.hasAnswer ? keysApi.embedRestricted : null
			}),
		[
			code,
			projectId,
			sceneId,
			keysApi.allowedDomains,
			keysApi.embedRestricted,
			keysApi.hasAnswer
		]
	)

	/*
	  `noopener` without `noreferrer`, deliberately. `noreferrer` strips the
	  `Referer` header, and `validatePreviewApiKeyForProject` then sees no
	  requester host at all: off a localhost-like instance that falls straight
	  through to `domain_not_allowed`, so the button meant to prove the embed
	  works would 403 on every production scene that is in fact fine.
	*/
	const openEmbedUrl = useCallback(() => {
		if (!embedUrl) return
		window.open(embedUrl, '_blank', 'noopener')
	}, [embedUrl])

	return { code, ready, openEmbedUrl, agentPrompt }
}
