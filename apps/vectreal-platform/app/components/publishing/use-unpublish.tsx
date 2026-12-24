import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle
} from '@shared/components/ui/alert-dialog'
import { Loader2 } from 'lucide-react'
import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useFetcher } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'

import { useOncePerFetcherResponse } from '../../hooks/use-once-per-fetcher-response'
import { sceneActionForm } from '../../lib/domain/scene/client/scene-action-form'

import type { ScenePublishStateResponse } from '../../types/api'

interface UseUnpublishParams {
	sceneId: string
	/** Set while a publish runs, which would put the scene back. */
	disabled?: boolean
	onUnpublished: (state: ScenePublishStateResponse) => void
	/** What takes focus once the button that asked is gone. */
	nextFocus: () => HTMLElement | null | undefined
}

export interface Unpublish {
	/** Asks first; for the button's `onClick`. */
	ask: (event: MouseEvent<HTMLButtonElement>) => void
	isDisabled: boolean
	/** Whether focus is being handed back, which is no request for a tooltip. */
	isReturningFocus: () => boolean
	/** To render beside the button, wherever stays mounted. */
	dialog: ReactNode
}

/**
 * Takes a live scene off every page it is on, after asking. For both surfaces
 * that offer it: the Publisher's Publish settings and scene detail.
 *
 * Belongs in a component that outlives the publication. The page loads again
 * before the answer counts as settled, and what only a live scene shows, the
 * button included, is gone by then.
 */
export function useUnpublish({
	sceneId,
	disabled = false,
	onUnpublished,
	nextFocus
}: UseUnpublishParams): Unpublish {
	const fetcher = useFetcher<{ success?: boolean; error?: string }>({
		key: `scene-publish-revoke-${sceneId}`
	})
	const [isOpen, setIsOpen] = useState(false)
	const openerRef = useRef<HTMLButtonElement>(null)
	const isReturningFocusRef = useRef(false)
	const csrfToken = useAuthenticityToken()

	// Once per response, by identity: a second unpublish returns the same body
	// as the first, and keying on its content swallowed it.
	useOncePerFetcherResponse(fetcher, (response) => {
		if (response.success === false) {
			toast.error(response.error || 'Failed to unpublish the scene')
			return
		}
		onUnpublished({
			sceneId,
			status: 'draft',
			publishedAt: null,
			publishedAssetId: null,
			publishedAssetSizeBytes: null
		})
		setIsOpen(false)
		toast.success('Scene unpublished')
	})

	const isBusy = fetcher.state !== 'idle'
	const isDisabled = disabled || isBusy || !sceneId
	const confirm = () => {
		if (isDisabled) return
		const formData = sceneActionForm('revoke-scene-publish', csrfToken)
		formData.append('sceneId', sceneId)
		void fetcher.submit(formData, {
			method: 'post',
			action: `/api/scenes/${sceneId}`
		})
	}

	const dialog = (
		<AlertDialog open={isOpen} onOpenChange={setIsOpen}>
			<AlertDialogContent
				onCloseAutoFocus={(event) => {
					const opener = openerRef.current
					const target =
						opener?.isConnected && !opener.disabled ? opener : nextFocus()
					if (!target) return
					event.preventDefault()
					isReturningFocusRef.current = true
					target.focus()
					isReturningFocusRef.current = false
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle>Unpublish this scene?</AlertDialogTitle>
					<AlertDialogDescription>
						Every page that embeds it stops showing it. The scene and its
						settings stay.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction
						onClick={(event) => {
							// Open until the server answers: a failure keeps it, to retry.
							event.preventDefault()
							confirm()
						}}
						disabled={isDisabled}
					>
						{isBusy ? (
							<>
								<Loader2 className="animate-spin" />
								Unpublishing...
							</>
						) : (
							'Unpublish'
						)}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	)

	return {
		ask: (event) => {
			openerRef.current = event.currentTarget
			setIsOpen(true)
		},
		isDisabled,
		isReturningFocus: () => isReturningFocusRef.current,
		dialog
	}
}
