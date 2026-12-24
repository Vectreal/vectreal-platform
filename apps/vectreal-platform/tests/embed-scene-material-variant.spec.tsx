// @vitest-environment jsdom
/**
 * The published viewer opens on the material variant the author chose. The
 * viewer is stubbed as in `embed-scene-interaction-hint.spec.tsx`.
 */
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SceneEmbedPage from '../app/components/scene-embed/scene-embed-page'

import type { ServerSceneData } from '@vctrl/hooks/use-load-model'
import type { VectrealViewerProps } from '@vctrl/viewer'

const captured: VectrealViewerProps[] = []
const scene = { current: {} as ServerSceneData }

vi.mock('../app/components/viewer/client-vectreal-viewer', () => ({
	ClientVectrealViewer: (props: VectrealViewerProps) => {
		captured.push(props)
		return null
	}
}))

vi.mock('../app/components/scene-embed/use-scene-embed-scene', () => ({
	useSceneEmbedScene: () => ({
		file: { model: {} },
		sceneData: scene.current,
		loadError: null,
		retrySceneLoad: () => Promise.resolve()
	})
}))

vi.mock('../app/lib/domain/embed/hosted-preview-bridge', () => ({
	useHostedPreviewBridge: () => ({})
}))

vi.mock('react-router', () => ({
	useLocation: () => ({ pathname: '/embed/project/scene' }),
	useSearchParams: () => [new URLSearchParams(), () => undefined]
}))

function renderEmbed(sceneData: ServerSceneData) {
	scene.current = sceneData
	render(<SceneEmbedPage projectId="p" sceneId="s" />)
	const props = captured.at(-1)
	if (!props) throw new Error('the viewer was never rendered')
	return props
}

beforeEach(() => {
	captured.length = 0
})

describe('the published viewer’s material variant', () => {
	it('is the file’s own materials for a scene that says nothing', () => {
		expect(renderEmbed({} as ServerSceneData).materialVariant).toBeUndefined()
	})

	it('comes with the picker only where the author turned it on', () => {
		expect(renderEmbed({} as ServerSceneData).showMaterialVariantPicker).toBe(
			false
		)
		expect(
			renderEmbed({
				presentation: { showMaterialVariantPicker: true }
			} as ServerSceneData).showMaterialVariantPicker
		).toBe(true)
	})

	it('is the one the author chose', () => {
		expect(
			renderEmbed({
				presentation: { materialVariant: 'Peacock Velvet' }
			} as ServerSceneData).materialVariant
		).toBe('Peacock Velvet')
	})
})
