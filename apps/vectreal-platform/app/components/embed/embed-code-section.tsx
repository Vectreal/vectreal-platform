import { Button } from '@shared/components/ui/button'
import { Skeleton } from '@shared/components/ui/skeleton'
import { Toggle } from '@shared/components/ui/toggle'
import { motion, useReducedMotion } from 'framer-motion'
import { ExternalLink, MessageSquareCode } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FC } from 'react'
import { Link } from 'react-router'

import {
	buildEmbedAgentPrompt,
	buildEmbedUrl,
	buildResponsiveEmbedSnippet,
	buildSdkEmbedSnippet,
	EMBED_COPY,
	EMBED_DOCS_PATH
} from '../../lib/domain/embed/embed-snippet'
import { duration } from '../../lib/motion/motion-tokens'
import { AiHandoffMenu } from '../ai-handoff/ai-handoff-menu'
import { DetailPanelSection } from '../layout-components'
import { EmbedKeySelect } from './embed-key-select'
import { EmbedSnippetCard } from './embed-snippet-card'
import { CONTENT_LINK_CLASS, HEADING_LINK_CLASS } from './heading-link'

import type { AiHandoffKind } from '../../lib/ai-handoff/ai-handoff-targets'
import type { EmbedApiKeysApi } from './use-embed-api-keys'

interface EmbedCodeSectionProps {
	sceneId: string
	projectId: string
	/** The project's keys, read once by the host for both embed sections. */
	keysApi: EmbedApiKeysApi
	/** An accordion item, closed to `embedCodeHint`, in an `Accordion`. */
	collapsible?: { value: string }
}

/**
 * Whether there is a snippet to take, in the words its closed accordion item
 * shows. Without a key it always is. With one, the hook picks the first usable
 * key itself, so no token after an answer means the project has none to use,
 * and the hint is silent until the keys answer.
 */
export function embedCodeHint({
	hasAnswer,
	token,
	useKey
}: Pick<EmbedApiKeysApi, 'hasAnswer' | 'token'> & {
	useKey: boolean
}): string | undefined {
	if (!useKey) return 'Ready to copy'
	if (!hasAnswer) return undefined
	return token ? 'Ready to copy' : 'Needs a key'
}

/**
 * The snippet to take away.
 *
 * Keyless by default: a published scene embeds without a key, and the key in
 * a snippet is public in the page source anyway, so it protects nothing on its
 * own. "Use an API key" is for an embed code that can be switched off on its
 * own by revoking its key. With it on, the key picker sits here, beside the
 * code it goes into, and says the three things that stand between a project
 * and a keyed snippet - no key yet, a refused load, every key unusable - so
 * this section is never a heading over nothing.
 */
export const EmbedCodeSection: FC<EmbedCodeSectionProps> = ({
	sceneId,
	projectId,
	keysApi,
	collapsible
}) => {
	// Read after mount rather than during render, because `window` is not a thing
	// a render may reach for. Not a hydration fix: neither host server-renders
	// this subtree - the drawer is behind a portal that renders nothing while
	// closed, and the Publish view's Embed code item starts closed, so it is
	// collapsed and unmounted on first paint.
	const [origin, setOrigin] = useState('')
	useEffect(() => setOrigin(window.location.origin), [])
	const reduceMotion = useReducedMotion()
	const [useKey, setUseKey] = useState(false)

	const embedUrl = useMemo(() => {
		if (!origin) return ''
		if (!useKey) return buildEmbedUrl({ origin, projectId, sceneId })
		if (!keysApi.token) return ''

		return buildEmbedUrl({
			origin,
			projectId: projectId,
			sceneId: sceneId,
			token: keysApi.token
		})
	}, [origin, projectId, sceneId, useKey, keysApi.token])

	/*
	  With "Use an API key" on, a snippet without a key is not a keyless one,
	  it is not what was asked for: `buildEmbedUrl` omits the parameter rather
	  than failing, so the result would look finished while carrying no key the
	  owner could revoke. Nothing is offered to copy until there is a key
	  behind it.

	  That rule used to be enforced only *inside* `EmbedSnippetCard`, by disabling
	  its controls - so the section still rendered its heading, its tabs, a
	  toolbar of three dead buttons and an empty box, and read as broken rather
	  than as not yet applicable. The rule is unchanged; it decides the section
	  now, and the card keeps its own guards for the state a section cannot see.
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
				projectId: projectId,
				sceneId: sceneId,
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
	const openEmbedUrl = () => {
		if (!embedUrl) return
		window.open(embedUrl, '_blank', 'noopener')
	}

	/*
	  Fade in, and deliberately no exit. An exit animation has to keep the section
	  mounted while `ready` is false, which is the empty frame again for the
	  length of the transition.
	*/
	const appear = reduceMotion
		? {}
		: {
				initial: { opacity: 0, y: -4 },
				animate: { opacity: 1, y: 0 },
				transition: { duration: duration.fast, ease: 'easeOut' as const }
			}

	return (
		<DetailPanelSection
			title={EMBED_COPY.embedCodeLabel}
			headingLevel="h4"
			collapsible={
				collapsible && {
					...collapsible,
					hint:
						embedCodeHint({ ...keysApi, useKey }) ??
						// As Access: the hint's line, held while the keys load.
						(!keysApi.loadError && (
							<Skeleton className="my-1 h-3 w-20 rounded-sm" />
						))
				}
			}
			action={
				/*
				  `target="_blank"`, like the project-settings link in Access. In the
				  publisher this panel sits inside an unsaved composition; navigating
				  away from it in the same tab loses that work.
				*/
				<Button
					variant="ghost"
					size="sm"
					asChild
					className={collapsible ? CONTENT_LINK_CLASS : HEADING_LINK_CLASS}
				>
					<Link to={EMBED_DOCS_PATH} target="_blank" rel="noreferrer">
						{EMBED_COPY.docsLink}
						<ExternalLink />
					</Link>
				</Button>
			}
		>
			<Toggle
				checked={useKey}
				onCheckedChange={setUseKey}
				label={EMBED_COPY.useKeyLabel}
				description={EMBED_COPY.useKeyDescription}
			/>
			{useKey && <EmbedKeySelect api={keysApi} />}

			{/*
			  The snippet only once a key can build one, rather than present and
			  empty: the key picker above already says which of the three things
			  stands in the way.
			*/}
			{/*
			  While the keys load, the snippet's place: the format tabs, the card
			  at the HTML snippet's height and the Ask AI row, so a project with
			  a key opens at its final height. It stays until the snippet takes
			  over (which also waits a frame for the page origin), and goes with
			  an answer that has no usable key, since the snippet never comes.
			*/}
			{!ready &&
				(!useKey ||
					(!keysApi.loadError &&
						(!keysApi.hasAnswer || Boolean(keysApi.token)))) && (
					<div aria-hidden className="space-y-3">
						<div className="space-y-2">
							<Skeleton className="h-9 w-full" />
							<Skeleton className="h-66 w-full rounded-xl" />
						</div>
						<Skeleton className="h-8 w-48" />
					</div>
				)}
			{ready && (
				<motion.div {...appear} className="space-y-3">
					{/*
						  `ready` is still passed, and the card still guards on the value it
						  is about to copy - but not because this gate leaves a gap. It does
						  not: a portalled Radix menu is a React child, so when a key
						  revoked in another tab lands on a revalidation the snippet block
						  (the `ready` gate) unmounts and takes the open menu with it. That was the failure the
						  card's guards were written for, and this gate now prevents it on
						  this section's own path.

						  They stay as the card's own contract, for a caller that mounts it
						  unready. `embed-snippet-card.spec.tsx` is what holds them, because
						  from here they can no longer be reached.
						*/}
					<EmbedSnippetCard code={code} ready={ready} onTest={openEmbedUrl} />
					{/*
						  The same snippet, handed to an agent that wires it into the
						  user's codebase. Inside the `ready` gate, so it never carries a
						  snippet the section would not offer itself.
						*/}
					<AiHandoffMenu
						surface="embed-panel"
						copyLabel={EMBED_COPY.copyAgentPrompt}
						copyIcon={MessageSquareCode}
						copyValue={() => agentPrompt('agent')}
						copyMessages={{
							success: EMBED_COPY.copyAgentPromptSuccess,
							failure: EMBED_COPY.copyAgentPromptFailure,
							unavailable: EMBED_COPY.clipboardUnavailable
						}}
						prompt={agentPrompt}
					/>
				</motion.div>
			)}
		</DetailPanelSection>
	)
}
