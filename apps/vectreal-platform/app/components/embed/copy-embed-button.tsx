import { Button } from '@shared/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import {
	ChevronDown,
	Copy,
	ExternalLink,
	MessageSquareCode
} from 'lucide-react'

import { useClipboardCopy } from '../../hooks/use-clipboard-copy'
import { EMBED_COPY } from '../../lib/domain/embed/embed-snippet'

import type { EmbedCode } from './use-embed-code'
import type { FC } from 'react'

/** The formats behind the button's menu, the one it copies itself first. */
const FORMATS = [
	{
		id: 'html',
		label: EMBED_COPY.copyHtml,
		success: EMBED_COPY.copyHtmlSuccess,
		failure: EMBED_COPY.copyHtmlFailure
	},
	{
		id: 'sdk',
		label: EMBED_COPY.copySdk,
		success: EMBED_COPY.copySdkSuccess,
		failure: EMBED_COPY.copySdkFailure
	},
	{
		id: 'url',
		label: EMBED_COPY.copyUrl,
		success: EMBED_COPY.copyUrlSuccess,
		failure: EMBED_COPY.copyUrlFailure
	}
] as const

interface CopyEmbedButtonProps {
	embed: Pick<EmbedCode, 'code' | 'openEmbedUrl' | 'agentPrompt'>
}

/**
 * Takes a live scene away: copies its HTML snippet, with the other formats and
 * the prompt for a coding agent in the menu, and opens the embed as a visitor
 * loads it. `EmbedSnippetCard` is the one that shows the code.
 */
export const CopyEmbedButton: FC<CopyEmbedButtonProps> = ({
	embed: { code, openEmbedUrl, agentPrompt }
}) => {
	const clipboard = useClipboardCopy()
	const copyFormat = ({ id, success, failure }: (typeof FORMATS)[number]) =>
		void clipboard.copy(id, code[id], {
			success,
			failure,
			unavailable: EMBED_COPY.clipboardUnavailable
		})

	return (
		<div className="flex gap-2">
			<div className="flex min-w-0 flex-1">
				<Button
					type="button"
					className="min-w-0 flex-1 rounded-r-none"
					onClick={() => copyFormat(FORMATS[0])}
				>
					<Copy />
					{clipboard.copiedId ? EMBED_COPY.copied : EMBED_COPY.copyEmbedCode}
				</Button>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						{/* The divider's tint is `EmbedSnippetCard`'s, measured there. */}
						<Button
							type="button"
							className="border-l-primary-foreground/60 rounded-l-none border-l px-2"
							aria-label={EMBED_COPY.copyOptions}
						>
							<ChevronDown />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" sideOffset={6}>
						{FORMATS.map((format) => (
							<DropdownMenuItem
								key={format.id}
								onClick={() => copyFormat(format)}
							>
								<Copy />
								{format.label}
							</DropdownMenuItem>
						))}
						<DropdownMenuItem
							onClick={() =>
								void clipboard.copy('agent', () => agentPrompt('agent'), {
									success: EMBED_COPY.copyAgentPromptSuccess,
									failure: EMBED_COPY.copyAgentPromptFailure,
									unavailable: EMBED_COPY.clipboardUnavailable
								})
							}
						>
							<MessageSquareCode />
							{EMBED_COPY.copyForAgent}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			<Button
				type="button"
				variant="outline"
				size="icon"
				title={EMBED_COPY.openLiveScene}
				aria-label={EMBED_COPY.openLiveScene}
				onClick={openEmbedUrl}
			>
				<ExternalLink />
			</Button>
		</div>
	)
}
