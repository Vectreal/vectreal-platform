import { Button } from '@shared/components/ui/button'
import { Skeleton } from '@shared/components/ui/skeleton'
import { ExternalLink, MessageSquareCode } from 'lucide-react'
import { type FC } from 'react'
import { Link } from 'react-router'

import { useClipboardCopy } from '../../hooks/use-clipboard-copy'
import { EMBED_COPY } from '../../lib/domain/embed/embed-snippet'
import { DetailPanelSection } from '../layout-components'
import { EmbedSnippetCard } from './embed-snippet-card'
import { CONTENT_LINK_CLASS } from './heading-link'
import { useEmbedCode } from './use-embed-code'

import type { EmbedApiKeysApi } from './use-embed-api-keys'

/**
 * Who can see a live scene, in one line. Nothing until the project's
 * settings have answered: a line from before then could only guess, and a
 * guess here is a promise about who sees the customer's scene.
 */
export function embedVisibilityLine({
	hasAnswer,
	allowedDomains,
	embedRestricted
}: Pick<EmbedApiKeysApi, 'hasAnswer' | 'allowedDomains' | 'embedRestricted'>):
	string | undefined {
	if (!hasAnswer) return undefined
	if (!embedRestricted) return EMBED_COPY.visibilityAnySite
	return allowedDomains.length > 0
		? EMBED_COPY.visibilityListedSites
		: EMBED_COPY.visibilityNoSites
}

interface LiveEmbedSectionProps {
	sceneId: string
	projectId: string
	/** The project's keys and domain rule, read once by the host. */
	keysApi: EmbedApiKeysApi
}

/**
 * The live scene's embed, first in the Publisher's publish panel: who can see
 * it, the keyless snippet, and the same snippet handed to a coding agent.
 *
 * Keyless only. A snippet that carries a key is in Publish settings, beside
 * the key picker it needs.
 */
export const LiveEmbedSection: FC<LiveEmbedSectionProps> = ({
	sceneId,
	projectId,
	keysApi
}) => {
	const { code, ready, openEmbedUrl, agentPrompt } = useEmbedCode({
		sceneId,
		projectId,
		keysApi,
		useKey: false
	})
	const clipboard = useClipboardCopy()
	const visibility = embedVisibilityLine(keysApi)
	const showsOnListedSites = visibility === EMBED_COPY.visibilityListedSites

	return (
		<DetailPanelSection
			title={EMBED_COPY.embedCodeLabel}
			headingLevel="h3"
			contentClassName="space-y-3"
		>
			{visibility ? (
				<p className="text-muted-foreground text-xs">
					{visibility}
					{showsOnListedSites && (
						<>
							{' '}
							<Button
								variant="ghost"
								size="sm"
								asChild
								className={CONTENT_LINK_CLASS}
							>
								<Link
									to={`/dashboard/projects/${projectId}/edit`}
									target="_blank"
									rel="noreferrer"
								>
									{EMBED_COPY.editProject}
									<ExternalLink />
								</Link>
							</Button>
						</>
					)}
				</p>
			) : (
				// The line's place while the settings load; after a refused load,
				// nothing, since the line would have nothing true to say.
				!keysApi.loadError && (
					<Skeleton aria-hidden className="my-0.5 h-3 w-56 rounded-sm" />
				)
			)}

			{ready ? (
				<>
					<EmbedSnippetCard code={code} ready={ready} onTest={openEmbedUrl} />
					<Button
						type="button"
						variant="outline"
						className="w-full"
						onClick={() =>
							void clipboard.copy('agent', () => agentPrompt('agent'), {
								success: EMBED_COPY.copyAgentPromptSuccess,
								failure: EMBED_COPY.copyAgentPromptFailure,
								unavailable: EMBED_COPY.clipboardUnavailable
							})
						}
					>
						<MessageSquareCode />
						{clipboard.copiedId === 'agent'
							? EMBED_COPY.copied
							: EMBED_COPY.copyForAgent}
					</Button>
				</>
			) : (
				// The URL view's height (three lines of a production URL) until the page
				// origin is read.
				<Skeleton aria-hidden className="h-30 w-full rounded-xl" />
			)}
		</DetailPanelSection>
	)
}
