// @vitest-environment jsdom
/**
 * The card's size line says what a viewer downloads. When publish will still
 * encode the textures for the GPU, the size leaves that out, and no load time
 * can be read from it.
 */
import { formatFileSize } from '@shared/utils'
import { act, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it, vi } from 'vitest'

import {
	processAtom,
	publishViewOpenAtom
} from '../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { lookThroughAtom } from '../../../lib/stores/scene-settings-store'
import { PublishCard } from './publish-card'

import type { SizePartLeftOut } from '../optimization/use-publish-size-projection'

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ optimizer: { report: null } })
}))

const renderCard = (sizeLeavesOut: SizePartLeftOut[] = []) =>
	render(
		<PublishCard
			sceneBytes={881_392}
			sizeLeavesOut={sizeLeavesOut}
			isPublished={false}
			onOpenPublishPanel={vi.fn()}
			onOpenOptimization={vi.fn()}
			disabled={false}
		/>
	)

describe('PublishCard size line', () => {
	/*
	  While the next publish would ship something else, or might, the live
	  file leads: visitors get it until then, and it is measured.
	*/
	it('leads with the live size and gives the next publish beneath it', () => {
		render(
			<PublishCard
				sceneBytes={400_000}
				liveBytes={1_753_644}
				sizeLeavesOut={['GPU textures']}
				isPublished
				onOpenPublishPanel={vi.fn()}
				onOpenOptimization={vi.fn()}
				disabled={false}
			/>
		)

		expect(
			screen.getByText(
				(text) =>
					text.startsWith(`${formatFileSize(1_753_644)} · `) &&
					text.endsWith('on 4G')
			)
		).toBeTruthy()
		expect(
			screen.getByText(
				`Next publish: ${formatFileSize(400_000)} + GPU textures`
			)
		).toBeTruthy()
	})

	it('gives the size and its load time', () => {
		renderCard()

		expect(screen.getByText(/^881 KB · ~0\.6s on 4G$/)).toBeTruthy()
	})

	it('names GPU textures instead of a load time when the size leaves them out', () => {
		renderCard(['GPU textures'])

		expect(screen.getByText('881 KB + GPU textures')).toBeTruthy()
		expect(screen.queryByText(/on 4G/)).toBeNull()
	})

	// A studio finish not drawn yet is left out the same way, beside textures.
	it('names a studio finish not drawn yet after the size, with textures', () => {
		renderCard(['GPU textures', 'studio finish'])

		expect(
			screen.getByText('881 KB + GPU textures + studio finish')
		).toBeTruthy()
		expect(screen.queryByText(/on 4G/)).toBeNull()
	})
})

/**
 * The status says whether the published file is what publishing would ship
 * now, which the server answers for the saved scene. A settings edit is not
 * an unpublished change: embeds read settings live once saved.
 */
describe('PublishCard status', () => {
	const renderPublished = (store: ReturnType<typeof createStore>) =>
		render(
			<Provider store={store}>
				<PublishCard
					isPublished
					onOpenPublishPanel={vi.fn()}
					onOpenOptimization={vi.fn()}
					disabled={false}
				/>
			</Provider>
		)
	const withStats = (publishedIsCurrent: boolean | null) => {
		const store = createStore()
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: { currentSceneBytes: 995, publishedIsCurrent } as never
		}))
		return store
	}

	it('says Published while the published file is current', () => {
		renderPublished(withStats(true))

		expect(screen.getByText('Published')).toBeTruthy()
	})

	it('says so once a save leaves the published file behind', () => {
		renderPublished(withStats(false))

		expect(screen.getByText('Unpublished changes')).toBeTruthy()
	})

	it('says so for an unsaved pass', () => {
		const store = withStats(true)
		store.set(optimizationRuntimeAtom, (prev) => ({ ...prev, passRevision: 1 }))
		renderPublished(store)

		expect(screen.getByText('Unpublished changes')).toBeTruthy()
	})

	// A publish the server cannot match is not called a change.
	it('stays Published for a publish from before fingerprints', () => {
		renderPublished(withStats(null))

		expect(screen.getByText('Published')).toBeTruthy()
		expect(screen.queryByText('Unpublished changes')).toBeNull()
	})

	it('stays Published through an unsaved settings edit', () => {
		const store = withStats(true)
		store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		renderPublished(store)

		expect(screen.getByText('Published')).toBeTruthy()
	})
})

describe('PublishCard while looking through a camera', () => {
	it('steps aside as it does in Preview, so nothing covers the shot', () => {
		const store = createStore()
		const { container } = render(
			<Provider store={store}>
				<PublishCard
					sceneBytes={881_392}
					isPublished={false}
					onOpenPublishPanel={vi.fn()}
					onOpenOptimization={vi.fn()}
					disabled={false}
				/>
			</Provider>
		)
		const card = container.firstElementChild as HTMLElement
		expect(card.getAttribute('aria-hidden')).not.toBe('true')

		act(() =>
			store.set(lookThroughAtom, {
				cameraId: 'front',
				before: { cameraId: 'front', name: 'Front' },
				returnView: null,
				returnViewCameraId: 'front',
				returnViewMoved: false
			})
		)

		expect(card.getAttribute('aria-hidden')).toBe('true')
		expect(card.className).toContain('pointer-events-none')
	})
})

describe('PublishCard in the Publish view', () => {
	it('steps aside, so it covers no visitor control on the canvas', () => {
		const store = createStore()
		const { container } = render(
			<Provider store={store}>
				<PublishCard
					sceneBytes={881_392}
					isPublished={false}
					onOpenPublishPanel={vi.fn()}
					onOpenOptimization={vi.fn()}
					disabled={false}
				/>
			</Provider>
		)
		const card = container.firstElementChild as HTMLElement

		act(() => {
			store.set(processAtom, (previous) => ({
				...previous,
				showPublishPanel: true
			}))
			store.set(publishViewOpenAtom, true)
		})

		expect(card.getAttribute('aria-hidden')).toBe('true')
	})
})

/*
  In the open panel the card is its header. Publish there is only the
  scene's state: the footer's Publish settings is the one way on.
*/
describe('PublishCard as the publish panel header', () => {
	const renderHeader = () =>
		render(
			<PublishCard
				placement="sidebar"
				sceneBytes={881_392}
				isPublished={false}
				onOpenPublishPanel={vi.fn()}
				onOpenOptimization={vi.fn()}
				disabled={false}
			/>
		)

	it('shows the state without a Publish button, and keeps Optimize', () => {
		const onOpenOptimization = vi.fn()
		render(
			<PublishCard
				placement="sidebar"
				sceneBytes={881_392}
				isPublished={false}
				onOpenPublishPanel={vi.fn()}
				onOpenOptimization={onOpenOptimization}
				disabled={false}
			/>
		)

		expect(screen.queryByRole('button', { name: /Publish/ })).toBeNull()
		expect(screen.getByText('Draft')).toBeTruthy()
		screen.getByRole('button', { name: /Optimize/ }).click()
		expect(onOpenOptimization).toHaveBeenCalledOnce()
	})

	// The size and load time lead the section under it.
	it('names what the scene is optimized with, not its size', () => {
		renderHeader()

		expect(screen.queryByText(/on 4G/)).toBeNull()
		expect(
			screen.getByRole('button', { name: /Optimize/ }).textContent
		).toMatch(/Optimize(Off|.+ · \d+ steps?)$/)
	})

	// The panel's one prompt to optimize is this trigger, so it keeps the cue.
	it('still says a slow scene is slow', () => {
		render(
			<PublishCard
				placement="sidebar"
				sceneBytes={80_000_000}
				isPublished={false}
				onOpenPublishPanel={vi.fn()}
				onOpenOptimization={vi.fn()}
				disabled={false}
			/>
		)

		expect(screen.getByText(', slow to load')).toBeTruthy()
	})
})
