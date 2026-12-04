import { describe, expect, it } from 'vitest'

import {
	buildOEmbedDiscoveryUrl,
	buildOEmbedResponse,
	fitOEmbedFrame,
	parseOEmbedRequest
} from './oembed'

const ORIGIN = 'https://vectreal.com'
const PROJECT_ID = '11111111-1111-4111-8111-111111111111'
const SCENE_ID = '22222222-2222-4222-8222-222222222222'
const EMBED_URL = `${ORIGIN}/embed/${PROJECT_ID}/${SCENE_ID}`

const request = (query: Record<string, string>) => {
	const url = new URL('/oembed', ORIGIN)
	for (const [key, value] of Object.entries(query)) {
		url.searchParams.set(key, value)
	}
	return parseOEmbedRequest(url, [ORIGIN])
}

describe('parseOEmbedRequest', () => {
	it('reads the ids and the size limits of an embed URL on this deployment', () => {
		expect(
			request({
				url: EMBED_URL,
				format: 'json',
				maxwidth: '400',
				maxheight: '300'
			})
		).toEqual({
			ok: true,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			maxWidth: 400,
			maxHeight: 300
		})
	})

	it('ignores the query of the URL, a key included', () => {
		expect(request({ url: `${EMBED_URL}?token=vctrl_secret` })).toMatchObject({
			ok: true,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})
	})

	it('answers 501 for a format other than JSON, as the spec asks', () => {
		expect(request({ url: EMBED_URL, format: 'xml' })).toEqual({
			ok: false,
			status: 501
		})
	})

	it('answers 400 with no url at all', () => {
		expect(request({ format: 'json' })).toEqual({ ok: false, status: 400 })
	})

	it.each([
		['another host', `https://evil.example/embed/${PROJECT_ID}/${SCENE_ID}`],
		[
			'a page that is not an embed',
			`${ORIGIN}/preview/${PROJECT_ID}/${SCENE_ID}`
		],
		['ids that are not uuids', `${ORIGIN}/embed/project/scene`],
		['a project id that is not a uuid', `${ORIGIN}/embed/project/${SCENE_ID}`],
		['a scene id that is not a uuid', `${ORIGIN}/embed/${PROJECT_ID}/scene`],
		['something that is not a URL', 'not a url'],
		['a longer path', `${EMBED_URL}/extra`]
	])('answers 404 for %s', (_case, url) => {
		expect(request({ url })).toEqual({ ok: false, status: 404 })
	})

	it('drops a size limit that is not a positive integer', () => {
		expect(
			request({ url: EMBED_URL, maxwidth: '-5', maxheight: '12.5' })
		).toMatchObject({ maxWidth: null, maxHeight: null })
	})
})

describe('fitOEmbedFrame', () => {
	it('answers 640 by 400 with no limits', () => {
		expect(fitOEmbedFrame(null, null)).toEqual({ width: 640, height: 400 })
	})

	it('shrinks to a width limit at the same shape', () => {
		expect(fitOEmbedFrame(320, null)).toEqual({ width: 320, height: 200 })
	})

	it('shrinks further when the height limit is the tighter one', () => {
		expect(fitOEmbedFrame(640, 200)).toEqual({ width: 320, height: 200 })
	})

	it('never grows past the default for a large limit', () => {
		expect(fitOEmbedFrame(2000, 2000)).toEqual({ width: 640, height: 400 })
	})
})

describe('buildOEmbedResponse', () => {
	const response = buildOEmbedResponse({
		origin: ORIGIN,
		projectId: PROJECT_ID,
		sceneId: SCENE_ID,
		title: 'Chair "Ella" <3',
		maxWidth: null,
		maxHeight: null
	})

	it('is a rich oEmbed 1.0 answer from Vectreal', () => {
		expect(response).toMatchObject({
			version: '1.0',
			type: 'rich',
			provider_name: 'Vectreal',
			provider_url: `${ORIGIN}/`,
			width: 640,
			height: 400,
			title: 'Chair "Ella" <3'
		})
	})

	it('frames the keyless embed at the size it reports', () => {
		expect(response.html).toContain(`src="${EMBED_URL}"`)
		expect(response.html).toContain('width="640" height="400"')
		expect(response.html).not.toContain('token')
	})

	it('escapes the title inside the markup', () => {
		expect(response.html).toContain('title="Chair &quot;Ella&quot; &lt;3"')
	})
})

describe('buildOEmbedDiscoveryUrl', () => {
	it('points at the oEmbed for the keyless embed URL', () => {
		const url = new URL(
			buildOEmbedDiscoveryUrl({
				origin: ORIGIN,
				projectId: PROJECT_ID,
				sceneId: SCENE_ID
			})
		)
		expect(url.origin + url.pathname).toBe(`${ORIGIN}/oembed`)
		expect(url.searchParams.get('url')).toBe(EMBED_URL)
		expect(url.searchParams.get('format')).toBe('json')
	})
})
