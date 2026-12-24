import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu'
import { FilePenLine, FolderInput, Trash2 } from 'lucide-react'

import { DESTRUCTIVE_MENU_ITEM } from './table-columns/destructive-menu-item'

export interface ContentActions {
	onRename?: () => void
	onMove?: () => void
	onDelete?: () => void
	isDisabled?: boolean
}

/** What can be done to a folder or a scene, in its row and on its card. */
export function ContentMenuItems({
	onRename,
	onMove,
	onDelete,
	isDisabled
}: ContentActions) {
	return (
		<>
			<DropdownMenuItem disabled={isDisabled} onClick={onRename}>
				<FilePenLine className="mr-2 size-4" />
				Rename
			</DropdownMenuItem>
			{onMove ? (
				<DropdownMenuItem disabled={isDisabled} onClick={onMove}>
					<FolderInput className="mr-2 size-4" />
					Move to...
				</DropdownMenuItem>
			) : null}
			<DropdownMenuItem
				disabled={isDisabled}
				onClick={onDelete}
				className={DESTRUCTIVE_MENU_ITEM}
			>
				<Trash2 className="mr-2 size-4" />
				Delete
			</DropdownMenuItem>
		</>
	)
}
