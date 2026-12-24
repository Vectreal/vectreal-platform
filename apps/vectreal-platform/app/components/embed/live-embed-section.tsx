import { Button } from '@shared/components/ui/button'
import { Skeleton } from '@shared/components/ui/skeleton'
import { ExternalLink } from 'lucide-react'
import { type FC } from 'react'
import { Link } from 'react-router'

import { EMBED_COPY } from '../../lib/domain/embed/embed-snippet'
import { CopyEmbedButton } from './copy-embed-button'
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
	/** `outline` while publishing is the panel's main action. */
	variant?: 'default' | 'outline'
}

/**
 * The live scene's embed in the Publisher's publish panel: one button that
 * copies the keyless snippet in any of its formats, and who can see it.
 *
 * Keyless only. The code itself, and a snippet that carries a key, are in
 * Publish settings, beside the key picker.
 */
export const LiveEmbedSection: FC<LiveEmbedSectionProps> = ({
	sceneId,
	projectId,
	keysApi,
	variant
}) => {
	const embed = useEmbedCode({
		sceneId,
		projectId,
		keysApi,
		useKey: false
	})
	const visibility = embedVisibilityLine(keysApi)
	const showsOnListedSites = visibility === EMBED_COPY.visibilityListedSites

	return (
		<div className="space-y-2">
			{embed.ready ? (
				<CopyEmbedButton embed={embed} variant={variant} />
			) : (
				// The button's height until the page origin is read.
				<Skeleton aria-hidden className="h-9 w-full rounded-full" />
			)}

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
		</div>
	)
}
