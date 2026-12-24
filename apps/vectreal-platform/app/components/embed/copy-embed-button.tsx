import { Button } from '@shared/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { cn } from '@shared/utils'
import {
	ChevronDown,
	Copy,
	ExternalLink,
	MessageSquareCode
} from 'lucide-react'

import { useClipboardCopy } from '../../hooks/use-clipboard-copy'
import { EMBED_COPY, EMBED_FORMATS } from '../../lib/domain/embed/embed-snippet'

import type { EmbedFormat } from '../../lib/domain/embed/embed-snippet'
import type { EmbedCode } from './use-embed-code'
import type { FC } from 'react'

interface CopyEmbedButtonProps {
	embed: Pick<EmbedCode, 'code' | 'openEmbedUrl' | 'agentPrompt'>
	/** `outline` beside a primary action, such as Publish changes. */
	variant?: 'default' | 'outline'
}

/**
 * Takes a live scene away: copies its HTML snippet, with the other formats and
 * the prompt for a coding agent in the menu, and opens the embed as a visitor
 * loads it. `EmbedSnippetCard` is the one that shows the code.
 */
export const CopyEmbedButton: FC<CopyEmbedButtonProps> = ({
	embed: { code, openEmbedUrl, agentPrompt },
	variant = 'default'
}) => {
	const clipboard = useClipboardCopy()
	const html = EMBED_FORMATS.find(({ id }) => id === 'html')
	const copyFormat = ({ id, success, failure }: EmbedFormat) =>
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
					variant={variant}
					data-copy-embed
					className="min-w-0 flex-1 rounded-r-none"
					onClick={() => html && copyFormat(html)}
				>
					<Copy />
					{clipboard.copiedId ? EMBED_COPY.copied : EMBED_COPY.copyEmbedCode}
				</Button>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						{/* The divider's tint is `EmbedSnippetCard`'s, measured there. */}
						<Button
							type="button"
							variant={variant}
							className={cn(
								'rounded-l-none border-l px-2',
								variant === 'default' && 'border-l-primary-foreground/60'
							)}
							aria-label={EMBED_COPY.copyOptions}
						>
							<ChevronDown />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" sideOffset={6}>
						{EMBED_FORMATS.map((format) => (
							<DropdownMenuItem
								key={format.id}
								onClick={() => copyFormat(format)}
							>
								<Copy />
								{format.copy}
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
