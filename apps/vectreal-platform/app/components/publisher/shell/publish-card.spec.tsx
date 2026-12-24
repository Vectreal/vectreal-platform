// @vitest-environment jsdom
/**
 * The card's size line says what a viewer downloads. When publish will still
 * encode the textures for the GPU, the size leaves that out, and no load time
 * can be read from it.
 */
import { formatFileSize } from '@shared/utils'
import { render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it, vi } from 'vitest'

import { processAtom } from '../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../lib/stores/scene-optimization-store'
import { SCENE_STATUS_DOT } from '../../dashboard/scene-status'
import { PublishCard } from './publish-card'

import type { SizePartLeftOut } from '../optimization/use-publish-size-projection'

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ optimizer: { report: null } })
}))

const reducedMotion = vi.hoisted(() => ({ value: false }))
vi.mock('framer-motion', async (importOriginal) => ({
	...(await importOriginal<typeof import('framer-motion')>()),
	useReducedMotion: () => reducedMotion.value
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

		const status = screen.getByText('Published')
		expect(status.querySelector('.bg-success')).not.toBeNull()
	})

	// Visitors still see the last version, so the dot stays the live one.
	it('says so once a save leaves the published file behind, still live', () => {
		renderPublished(withStats(false))

		const status = screen.getByText('Unpublished changes')
		expect(status.querySelector('.bg-success')).not.toBeNull()
	})

	it('marks a draft as not live', () => {
		renderCard()

		const status = screen.getByText('Draft')
		expect(
			status.querySelector(`.${CSS.escape(SCENE_STATUS_DOT.draft)}`)
		).not.toBeNull()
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

/*
  Closing the publish panel hands focus to the card's Publish button, so the
  buttons fade in only where motion is wanted.
*/
describe('PublishCard buttons', () => {
	const doors = () =>
		screen.getByRole('button', { name: /Publish/ }).parentElement as HTMLElement

	it('fade in as the card returns', () => {
		renderCard()

		expect(doors().style.opacity).toBe('0')
	})

	it('are simply there under reduced motion', () => {
		reducedMotion.value = true
		renderCard()
		reducedMotion.value = false

		expect(doors().style.opacity).not.toBe('0')
	})
})
