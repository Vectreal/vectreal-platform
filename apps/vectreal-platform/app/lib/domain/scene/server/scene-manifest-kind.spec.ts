import { describe, expect, it } from 'vitest'

import { chooseSceneManifestKind } from './scene-manifest-kind'

describe('chooseSceneManifestKind', () => {
	it('serves the published artefact to a key holder', () => {
		expect(
			chooseSceneManifestKind({ hasPublication: true, caller: 'apiKey' })
		).toBe('embed')
	})

	it('serves the published artefact to a signed-in member too', () => {
		expect(
			chooseSceneManifestKind({ hasPublication: true, caller: 'session' })
		).toBe('embed')
	})

	it('serves a draft to a signed-in member as the working scene', () => {
		expect(
			chooseSceneManifestKind({ hasPublication: false, caller: 'session' })
		).toBe('working')
	})

	it('serves a key holder nothing for a draft', () => {
		expect(
			chooseSceneManifestKind({ hasPublication: false, caller: 'apiKey' })
		).toBe('not-found')
	})

	it('serves a member the saved version of a published scene on request', () => {
		expect(
			chooseSceneManifestKind({
				hasPublication: true,
				caller: 'session',
				asksForSaved: true
			})
		).toBe('working')
	})

	// What nobody published is the members' alone.
	it.each(['apiKey', 'public'] as const)(
		'never serves it to %s, asked for or not',
		(caller) => {
			const kind = (hasPublication: boolean) =>
				chooseSceneManifestKind({ hasPublication, caller, asksForSaved: true })
			expect(kind(true)).toBe('embed')
			expect(kind(false)).toBe('not-found')
		}
	)
})
