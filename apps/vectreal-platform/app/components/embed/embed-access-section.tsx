import { Button } from '@shared/components/ui/button'
import { Skeleton } from '@shared/components/ui/skeleton'
import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router'

import { EMBED_COPY } from '../../lib/domain/embed/embed-snippet'
import { DetailPanelSection, InlineNotice } from '../layout-components'
import { CONTENT_LINK_CLASS, HEADING_LINK_CLASS } from './heading-link'

import type { EmbedApiKeysApi } from './use-embed-api-keys'
import type { FC } from 'react'

interface EmbedAccessSectionProps {
	projectId: string
	/** The project's keys, read once by the host for both embed sections. */
	keysApi: EmbedApiKeysApi
	/** An accordion item, closed to `embedAccessHint`, in an `Accordion`. */
	collapsible?: { value: string }
}

/**
 * What Access holds, in the words its closed accordion item shows. Silent
 * until the keys have answered, for the reason the section waits too.
 */
export function embedAccessHint({
	hasAnswer,
	allowedDomains,
	embedRestricted
}: Pick<EmbedApiKeysApi, 'hasAnswer' | 'allowedDomains' | 'embedRestricted'>):
	string | undefined {
	if (!hasAnswer) return undefined
	if (!embedRestricted) return 'Any site'
	if (allowedDomains.length === 0) return 'No sites allowed yet'
	return allowedDomains.length === 1
		? '1 site allowed'
		: `${allowedDomains.length} sites allowed`
}

/**
 * Where a scene may be embedded: any site, or only the domains its project
 * lists. Both are set in project settings, which the section links to.
 *
 * The key is not here. It is chosen beside the snippet it goes into, in
 * `EmbedCodeSection`; this section is the rule a site has to meet.
 */
export const EmbedAccessSection: FC<EmbedAccessSectionProps> = ({
	projectId,
	keysApi,
	collapsible
}) => (
	<DetailPanelSection
		title={EMBED_COPY.accessTitle}
		headingLevel="h4"
		collapsible={
			collapsible && {
				...collapsible,
				hint:
					embedAccessHint(keysApi) ??
					// Holds the hint's line while the keys load, so the row keeps
					// its height when the hint arrives.
					(!keysApi.loadError && (
						<Skeleton className="my-1 h-3 w-24 rounded-sm" />
					))
			}
		}
		action={
			/*
			  The class goes on `Button`, not on the `Link`. Radix's `Slot` joins
			  the two className strings rather than merging them through `cn()`,
			  so `hover:text-foreground` on the child lost to ghost's own
			  `hover:text-foreground/90` on source order alone and never applied.

			  With the answer only: it comes to the roles that may save there, and
			  anyone else would follow the link to a refusal.
			*/
			keysApi.hasAnswer && (
				<Button
					variant="ghost"
					size="sm"
					asChild
					className={collapsible ? CONTENT_LINK_CLASS : HEADING_LINK_CLASS}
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
			)
		}
	>
		{/*
		  The whole block waits for an answer rather than each statement in it
		  deciding for itself. Zero domains is what a project with none, a
		  request in flight, a request never dispatched (this panel is
		  server-rendered and the request goes out from an effect), and a
		  refused request all look like from here - so a notice swearing the
		  project refuses every third-party site is a false statement in three
		  of those four cases.

		  No heading and no caption. The chips name themselves, and the one
		  sentence that changes what someone does is the empty case.
		*/}
		{/*
		  Until then, one line saying so, rather than a heading over nothing.
		  The reason a load failed, and the retry, are with the key picker.
		*/}
		{keysApi.loadError ? (
			<InlineNotice>{EMBED_COPY.allowedDomainsUnavailable}</InlineNotice>
		) : (
			!keysApi.hasAnswer && (
				/*
				  Two chips' worth, the height the list arrives at, so the
				  content below stays put when it does. The words are for screen
				  readers, which have no placeholder to see.
				*/
				<div className="flex gap-1">
					<p className="sr-only">{EMBED_COPY.allowedDomainsLoading}</p>
					<Skeleton className="h-7 w-32 rounded-full" />
					<Skeleton className="h-7 w-24 rounded-full" />
				</div>
			)
		)}
		{keysApi.hasAnswer && !keysApi.embedRestricted && (
			<InlineNotice tone="neutral">{EMBED_COPY.embedAnywhere}</InlineNotice>
		)}
		{keysApi.hasAnswer &&
			keysApi.embedRestricted &&
			(keysApi.allowedDomains.length === 0 ? (
				<InlineNotice>{EMBED_COPY.allowedDomainsEmpty}</InlineNotice>
			) : (
				<>
					<InlineNotice tone="neutral">
						{EMBED_COPY.embedOnlyListed}
					</InlineNotice>
					<ul
						aria-label={EMBED_COPY.allowedDomainsLabel}
						className="flex flex-wrap gap-1"
					>
						{keysApi.allowedDomains.map((domain) => (
							/*
						  `min-w-0` and `break-all`, because a domain is the one
						  unbounded user string on this surface and a dot is not a
						  soft-wrap opportunity. `staging.customer-portal.example.co.uk`
						  is one unbreakable run wider than the 26rem panel, and the
						  two hosts failed differently: the publisher's
						  `AccordionContent` is `overflow-hidden`, so it was silently
						  clipped mid-string - the user could not read the value they
						  have to match - and the drawer body is `overflow-y-auto`,
						  which computes `overflow-x` to `auto` and gave the whole
						  drawer a horizontal scrollbar.

						  `shell-nested` rather than `ds-sunken`, for the
						  reason `EmbedSnippetCard` records: the `ds-*` ladder mixes
						  against `--background`, which is not what either host is.
						*/
							<li
								key={domain}
								className="shell-nested min-w-0 rounded-full px-2 py-0.5"
							>
								<code className="font-mono text-xs break-all">{domain}</code>
							</li>
						))}
					</ul>
				</>
			))}
	</DetailPanelSection>
)
