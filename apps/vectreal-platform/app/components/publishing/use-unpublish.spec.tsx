// @vitest-environment jsdom
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useUnpublish } from './use-unpublish'

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const forms: FormData[] = []
let answer: { success: boolean; error?: string } = { success: true }
const onUnpublished = vi.fn()

/*
  As both hosts do: the button is there while the scene is live, and the page
  loads again before the answer settles, so it is gone by then.
*/
let isLive = true
function Host({ disabled }: { disabled?: boolean }) {
	const live = useLoaderData<boolean>()
	const unpublish = useUnpublish({
		sceneId: 'scene-1',
		disabled,
		onUnpublished,
		nextFocus: () => document.getElementById('next')
	})
	return (
		<>
			{live && (
				<button disabled={unpublish.isDisabled} onClick={unpublish.ask}>
					Unpublish
				</button>
			)}
			<button id="next">Next</button>
			{unpublish.dialog}
		</>
	)
}

async function renderButton(props: { disabled?: boolean } = {}) {
	const router = createMemoryRouter([
		{
			path: '/',
			loader: () => isLive,
			hydrateFallbackElement: <></>,
			element: <Host {...props} />
		},
		{
			path: '/api/scenes/:sceneId',
			action: async ({ request }) => {
				forms.push(await request.formData())
				isLive = !answer.success
				return { ...answer }
			}
		}
	])
	render(<RouterProvider router={router} />)
	const button = await screen.findByRole('button', { name: 'Unpublish' })
	return { button, router }
}
const dialogButton = async (name: string) =>
	within(
		await screen.findByRole('alertdialog', { name: 'Unpublish this scene?' })
	).getByRole('button', { name })

beforeEach(() => {
	vi.clearAllMocks()
	forms.length = 0
	answer = { success: true }
	isLive = true
})

describe('useUnpublish', () => {
	it('asks first, then tells the server and the host', async () => {
		fireEvent.click((await renderButton()).button)
		expect(forms).toHaveLength(0)
		fireEvent.click(await dialogButton('Unpublish'))

		await waitFor(() =>
			expect(onUnpublished).toHaveBeenCalledWith(
				expect.objectContaining({ sceneId: 'scene-1', status: 'draft' })
			)
		)
		expect(forms[0].get('action')).toBe('revoke-scene-publish')
		expect(forms[0].get('csrf')).toBe('csrf-token')
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
	})

	/*
	  Every unpublish answers with the same body. Keyed on content, the second
	  one was taken for the first: no draft state, no toast, dialog left open.
	*/
	it('works a second time', async () => {
		const { button, router } = await renderButton()
		fireEvent.click(button)
		fireEvent.click(await dialogButton('Unpublish'))
		await waitFor(() => expect(onUnpublished).toHaveBeenCalledTimes(1))
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())

		isLive = true
		await act(() => router.revalidate())
		fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
		fireEvent.click(await dialogButton('Unpublish'))
		await waitFor(() => expect(onUnpublished).toHaveBeenCalledTimes(2))
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
	})

	it('stays open on a refusal, which it says', async () => {
		answer = { success: false, error: 'Not allowed.' }
		fireEvent.click((await renderButton()).button)
		fireEvent.click(await dialogButton('Unpublish'))

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith('Not allowed.')
		)
		expect(onUnpublished).not.toHaveBeenCalled()
		expect(await dialogButton('Unpublish')).toBeEnabled()
	})

	it('hands focus back to the button on Cancel', async () => {
		const { button } = await renderButton()
		fireEvent.click(button)
		fireEvent.click(await dialogButton('Cancel'))

		await waitFor(() => expect(document.activeElement).toBe(button))
	})

	it('hands focus on once the button is gone', async () => {
		fireEvent.click((await renderButton()).button)
		fireEvent.click(await dialogButton('Unpublish'))

		await waitFor(() =>
			expect(document.activeElement).toBe(document.getElementById('next'))
		)
		expect(toast.success).toHaveBeenCalledOnce()
	})

	it('is off while the host says so', async () => {
		expect((await renderButton({ disabled: true })).button).toBeDisabled()
	})
})
