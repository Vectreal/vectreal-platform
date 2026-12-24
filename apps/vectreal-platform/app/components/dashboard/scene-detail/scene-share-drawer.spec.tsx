// @vitest-environment jsdom
/**
 * The surface for what you *do* with a scene, and the one rule it enforces.
 *
 * The embed block appears only once the scene is published, matching the
 * publisher, whose Embed accordion item is gated the same way. Nothing held that
 * rule after it moved out of the route: flipping the gate to a constant `true`
 * left the whole suite green, and an unpublished scene would have been offered a
 * snippet for a URL that answers 404.
 *
 * The trigger is deliberately not gated with it. A drawer that vanishes for a
 * draft is a worse empty state than one that opens and says where publishing
 * happens.
 */

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { NO_DOWNLOAD_EXTRAS } from '../../../lib/domain/scene/scene-environment-bytes'
import { SceneShareDrawer } from './scene-share-drawer'

import type { ScenePublicationSummary } from '../../../lib/domain/scene/publication-status'
import type { ScenePublishStateResponse } from '../../../types/api'

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}
/*
  vaul reads `matchMedia` from a mount effect to decide whether it is on a touch
  device, and jsdom does not ship it - without this the drawer throws before it
  renders anything, which reads as five failing assertions about the embed gate.
*/
window.matchMedia ??= ((query: string) => ({
	matches: false,
	media: query,
	onchange: null,
	addListener: () => {},
	removeListener: () => {},
	addEventListener: () => {},
	removeEventListener: () => {},
	dispatchEvent: () => false
})) as typeof window.matchMedia
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

/*
  The embed panel is stubbed to a marker, not rendered. Its own contents are
  `embed-options-panel.spec.tsx`'s subject; what this file asserts is whether it
  is mounted at all, and a real one would drag two fetchers and a key hook in to
  answer that question.
*/
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))
vi.mock('../../embed/embed-options-panel', () => ({
	EmbedOptionsPanel: ({
		sceneId,
		projectId
	}: {
		sceneId?: string
		projectId?: string
	}) => <div data-testid="embed-panel">{`${projectId}/${sceneId}`}</div>
}))

/*
  Shaped like the real summary: what it reads, the poster it may show, and
  where it sends an edit. Its own text is its own spec's subject.
*/
vi.mock('./scene-viewer-summary', () => ({
	SceneViewerSummary: ({
		presentation,
		thumbnailUrl,
		publisherPath
	}: {
		presentation: { interactionStart?: string } | null
		thumbnailUrl?: string | null
		publisherPath: string
	}) => (
		<div data-testid="viewer-summary">
			{`${String(presentation?.interactionStart)}:${thumbnailUrl}:${publisherPath}`}
		</div>
	)
}))

/*
  Shaped like the real section, not a bare marker. As a propless stub both
  `publishState` and the action could be deleted from the call site with every
  test still green - and the action is the whole "publishing happens in the
  Publisher" path, the only one this surface has.
*/
vi.mock('../../publishing/scene-publish-sections/publishing-section', () => ({
	PublishingSection: ({
		publishState,
		publication,
		publisherPath
	}: {
		publishState: ScenePublishStateResponse
		publication: ScenePublicationSummary
		publisherPath: string
	}) => (
		<div data-testid="publish-control">
			<span data-testid="publish-status">{publishState.status}</span>
			<span data-testid="publish-changes">{publication.changes}</span>
			<a data-testid="publish-action" href={publisherPath}>
				Publish this scene
			</a>
		</div>
	)
}))

const PUBLICATION: ScenePublicationSummary = {
	state: 'changed',
	changes: ['Camera'],
	visitorsVersionDate: null,
	savesArePrivate: true
}

const DRAFT: ScenePublishStateResponse = {
	sceneId: 'scene-1',
	status: 'draft',
	publishedAt: null,
	publishedAssetId: null,
	publishedAssetSizeBytes: null
}

const PUBLISHED: ScenePublishStateResponse = {
	...DRAFT,
	status: 'published',
	publishedAt: '2026-08-31T10:00:00.000Z',
	publishedAssetId: 'asset-1',
	publishedAssetSizeBytes: 2048
}

function open(publishState: ScenePublishStateResponse) {
	render(
		<SceneShareDrawer
			sceneId="scene-1"
			projectId="project-1"
			publishState={publishState}
			publication={PUBLICATION}
			downloadExtras={NO_DOWNLOAD_EXTRAS}
			presentation={{ interactionStart: 'tap' }}
			thumbnailUrl="/thumb.webp"
			publisherPath="/publisher/scene-1"
		/>
	)

	fireEvent.click(screen.getByRole('button', { name: /publish & embed/i }))
}

describe('the embed block', () => {
	it('is absent while the scene is a draft', () => {
		open(DRAFT)

		expect(screen.getByTestId('publish-control')).not.toBeNull()
		expect(screen.queryByTestId('embed-panel')).toBeNull()
	})

	it('appears once the scene is published', () => {
		open(PUBLISHED)

		expect(screen.getByTestId('embed-panel')).not.toBeNull()
	})

	it('hands the panel this scene, in this project', () => {
		/*
		  Both ids, in order. A swapped pair builds a finished-looking embed URL for
		  a scene that is not in that project, which 404s on every site - the exact
		  failure `use-embed-api-keys` documents having had once already.
		*/
		open(PUBLISHED)

		expect(screen.getByTestId('embed-panel').textContent).toBe(
			'project-1/scene-1'
		)
	})
})

describe('the publish control', () => {
	it("is handed this scene's actual publication state", () => {
		open(DRAFT)

		expect(screen.getByTestId('publish-status').textContent).toBe('draft')
	})

	it('reports it as published once it is', () => {
		open(PUBLISHED)

		expect(screen.getByTestId('publish-status').textContent).toBe('published')
	})

	it('is handed what waits for a publish', () => {
		open(PUBLISHED)

		expect(screen.getByTestId('publish-changes').textContent).toBe('Camera')
	})

	it('sends publishing to the Publisher, as a link', () => {
		/*
		  Publishing is the Publisher's job: this drawer has no model loaded, so
		  its only action goes there. A link, so it can open in a new tab.
		*/
		open(DRAFT)

		const action = screen.getByTestId('publish-action')
		expect(action.getAttribute('href')).toBe('/publisher/scene-1')
	})
})

describe('the trigger', () => {
	it('opens the drawer for a draft too', () => {
		open(DRAFT)

		const dialog = screen.getByRole('dialog')
		expect(dialog.textContent).toContain('Publishing')
		expect(dialog.textContent).toContain('Publish & Embed')
	})
})

describe('the Viewer summary', () => {
	it('is absent while the scene is a draft, which no embed shows', () => {
		open(DRAFT)

		expect(screen.queryByTestId('viewer-summary')).toBeNull()
	})

	it('comes after the embed block, which belongs under Publishing', () => {
		open(PUBLISHED)

		expect(
			screen
				.getByTestId('embed-panel')
				.compareDocumentPosition(screen.getByTestId('viewer-summary')) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
	})

	it('is handed the stored settings, the poster and the way to the Publisher', () => {
		open(PUBLISHED)

		expect(screen.getByTestId('viewer-summary').textContent).toBe(
			'tap:/thumb.webp:/publisher/scene-1'
		)
	})
})
