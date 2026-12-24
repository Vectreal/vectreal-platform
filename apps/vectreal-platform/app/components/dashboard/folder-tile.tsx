import { Button } from '@shared/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { pluralize } from '@shared/utils'
import { Ellipsis, FolderOpen } from 'lucide-react'
import { Link, type LinkProps } from 'react-router'

import { UpdatingLabel } from './updating-label'

import type { ReactNode } from 'react'

interface FolderTileProps {
	to: LinkProps['to']
	name: string
	itemCount: number
	menuItems: ReactNode
	/** A rename, move or delete of it is running. */
	isUpdating?: boolean
}

/**
 * A folder above the cards of the scenes beside it. Smaller than a card,
 * because a folder has no picture to be recognized by.
 */
export function FolderTile({
	to,
	name,
	itemCount,
	menuItems,
	isUpdating
}: FolderTileProps) {
	return (
		<div className="relative">
			<Link
				to={to}
				viewTransition
				className="ds-raised-interactive flex items-center gap-3 rounded-2xl py-3 pr-14 pl-5"
			>
				<FolderOpen
					aria-hidden
					className="text-muted-foreground size-4 shrink-0"
				/>
				<div className="min-w-0">
					<p className="truncate text-sm font-medium">{name}</p>
					<p className="text-muted-foreground text-xs">
						{isUpdating ? (
							<UpdatingLabel />
						) : itemCount > 0 ? (
							pluralize(itemCount, 'item')
						) : (
							'Empty'
						)}
					</p>
				</div>
			</Link>
			{/* Beside the link and never disabled, for the reasons on `EntityCard`. */}
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Actions for ${name}`}
						className="tap-target absolute top-1/2 right-2 -translate-y-1/2"
					>
						<Ellipsis className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">{menuItems}</DropdownMenuContent>
			</DropdownMenu>
		</div>
	)
}
