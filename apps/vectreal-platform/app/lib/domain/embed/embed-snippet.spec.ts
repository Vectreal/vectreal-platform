// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { AI_HANDOFF_TARGETS } from '../../ai-handoff/ai-handoff-targets'
import { docsPages } from '../../docs/docs-manifest'
import {
	AGENTS_DOCS_PATH,
	buildEmbedAgentPrompt,
	buildEmbedPath,
	buildEmbedUrl,
	buildInternalPreviewPath,
	buildResponsiveEmbedSnippet,
	buildSdkEmbedSnippet,
	EMBED_COPY,
	EMBED_DOCS_PATH,
	EMBED_SDK_DOCS_PATH,
	EMBED_SNIPPET_MCP_TOOL,
	escapeHtmlAttributeValue
} from './embed-snippet'

const ORIGIN = 'https://vectreal.com'
const PROJECT_ID = '08db6be1-f87b-4278-abfc-d80ef549e3a7'
const SCENE_ID = '1ee4f724-2ee5-4162-9804-2de08bcb0eca'

/**
 * The iframe a real HTML parser finds in a snippet.
 *
 * Deliberately `DOMParser` rather than a regex over the string: the question
 * these tests exist to answer is what a *browser* reads back out of the
 * generated markup, and the reported bug was precisely that the markup parsed
 * differently than it looked. A regex capturing `[^"]*` cannot contain a quote
 * by construction, so any assertion made through one holds whether or not the
 * escaping works.
 */
function parseIframe(snippet: string): HTMLIFrameElement {
	const doc = new DOMParser().parseFromString(snippet, 'text/html')
	const iframe = doc.querySelector('iframe')
	expect(iframe, 'snippet parses to markup containing an iframe').not.toBeNull()
	return iframe as HTMLIFrameElement
}

/** The `src` a browser resolves, entity references already decoded for us. */
function readParsedSrc(snippet: string): string {
	return parseIframe(snippet).getAttribute('src') ?? ''
}

/**
 * Every element the snippet produces, in tree order.
 *
 * The whole document, not `body`: a parser hoists a leading `<script>` into
 * `<head>`, so scoping this to the body would stop looking exactly where an
 * injected element could land unseen.

 */
const STRUCTURAL = new Set(['html', 'head', 'body'])
const elementsOf = (snippet: string) =>
	Array.from(
		new DOMParser().parseFromString(snippet, 'text/html').querySelectorAll('*')
	)
		.map((element) => element.tagName.toLowerCase())
		.filter((tag) => !STRUCTURAL.has(tag))

/** What each builder is supposed to emit, so a breakout shows up as an extra tag. */
const EXPECTED_ELEMENTS: Record<string, string[]> = {
	buildResponsiveEmbedSnippet: ['style', 'div', 'iframe'],
	buildSdkEmbedSnippet: ['script', 'style', 'div', 'iframe', 'script']
}

describe('buildEmbedUrl', () => {
	it('omits the token parameter entirely when there is no token', () => {
		const url = buildEmbedUrl({
			origin: ORIGIN,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})

		expect(url).toBe(
			`${ORIGIN}${buildEmbedPath({ projectId: PROJECT_ID, sceneId: SCENE_ID })}`
		)
		expect(new URL(url).searchParams.has('token')).toBe(false)
	})

	it('treats a whitespace-only token as absent', () => {
		const url = buildEmbedUrl({
			origin: ORIGIN,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			token: '   '
		})

		expect(new URL(url).searchParams.has('token')).toBe(false)
	})

	it('trims a pasted token rather than encoding the whitespace', () => {
		const url = buildEmbedUrl({
			origin: ORIGIN,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			token: '  vctrl_abc123  '
		})

		expect(new URL(url).searchParams.get('token')).toBe('vctrl_abc123')
	})
})

describe('token round trip through a generated snippet', () => {
	/*
	  The reported bug: the panel emitted `?token=YOUR_PREVIEW_API_KEY` inside an
	  HTML attribute and told the user to substitute it. Pasting a quoted key
	  closed the attribute early, the browser requested `?token=`, and an empty
	  token is a 404. Asserting a golden string would not have caught it - the
	  golden string was correct. What has to hold is that the token the panel was
	  given is the token a parser reads back out.
	*/
	const HOSTILE_TOKENS = [
		'vctrl_N3wIdPytooD26cwRCsRqm8zMZrLrjXWG',
		'vctrl_with+plus/and=equals',
		'vctrl_with&ampersand',
		'vctrl_with"double"quotes',
		"vctrl_with'single'quotes",
		'vctrl_with<angle>brackets',
		'vctrl_with spaces'
	]

	for (const builder of [buildResponsiveEmbedSnippet, buildSdkEmbedSnippet]) {
		describe(builder.name, () => {
			for (const token of HOSTILE_TOKENS) {
				it(`survives ${JSON.stringify(token)}`, () => {
					const src = buildEmbedUrl({
						origin: ORIGIN,
						projectId: PROJECT_ID,
						sceneId: SCENE_ID,
						token
					})

					const parsed = new URL(readParsedSrc(builder({ src })))

					expect(parsed.searchParams.get('token')).toBe(token)
					expect(parsed.pathname).toBe(
						buildEmbedPath({ projectId: PROJECT_ID, sceneId: SCENE_ID })
					)
				})
			}
		})
	}

	it('escapes the separator between parameters, not just the values', () => {
		const src = `${ORIGIN}/embed/p/s?token=abc&camera=front&autoRotate=1`
		const snippet = buildResponsiveEmbedSnippet({ src })

		expect(snippet).toContain('&amp;camera=front')

		const parsed = new URL(readParsedSrc(snippet))
		expect(parsed.searchParams.get('camera')).toBe('front')
		expect(parsed.searchParams.get('autoRotate')).toBe('1')
	})

	it('cannot be made to inject an attribute through the src', () => {
		const src = `${ORIGIN}/embed/p/s?token=vctrl_" onload="alert(1)`
		const iframe = parseIframe(buildResponsiveEmbedSnippet({ src }))

		expect(iframe.getAttribute('src')).toBe(src)
		expect(iframe.getAttribute('onload')).toBeNull()
	})
})

describe('the width and height options cannot break the snippet', () => {
	/*
	  Both land in a quoted `style` attribute, so they are the same breakout the
	  token placeholder was - one attribute over. A parser is what settles it: the
	  wrapper keeps exactly one attribute, and no element appears that the builder
	  did not write.

	  The panel no longer renders fields for these - the values are visible and
	  editable in the snippet it hands over - but they are still builder options,
	  and the escaping has to hold for whatever the next caller passes.
	*/
	const HOSTILE = [
		'100%"><script>alert(1)</script><div style="',
		'100%" onmouseover="alert(1)',
		'400px"><img src=x onerror=alert(1)>',
		// Injects the tag the snippet legitimately contains: caught by counting
		// elements, invisible to a `querySelector('iframe')` check.
		'100%"><iframe src="https://evil.example"></iframe><div style="',
		/*
		  Raw-text breakout. `escapeHtmlAttributeValue` replaces `<` and `>`, so
		  this arrives as `&lt;/style&gt;` and cannot be markup in any position -
		  which is the point: it is the only payload here that goes red when a
		  caller value reaches the stylesheet unescaped. The four above cannot,
		  because inside a `<style>` element none of them are markup at all.
		*/
		'100%</style><img src=x onerror=alert(1)><style>'
	]

	for (const value of HOSTILE) {
		it(`survives a width of ${JSON.stringify(value)}`, () => {
			const snippet = buildResponsiveEmbedSnippet({
				src: `${ORIGIN}/embed/p/s`,
				width: value
			})
			const doc = new DOMParser().parseFromString(snippet, 'text/html')

			/*
			  The whole element list, not a hunt for specific tags. Payloads break
			  out in ways that move different counters - one opens a sibling
			  `<script>`, one nests an `<img>` inside the wrapper without changing
			  any `div` or `script` count, one adds only an attribute and changes
			  no element at all. Pinning the exact set the builder is supposed to
			  emit catches every shape, including ones nobody thought to list.

			  Deliberately not asserting the absence of the string `alert(1)`:
			  escaping leaves it sitting inertly inside the `style` value, so a
			  correctly escaped snippet still contains those characters. What
			  matters is that the parser reads them as text, not as markup.
			*/
			expect(elementsOf(snippet)).toEqual(
				EXPECTED_ELEMENTS.buildResponsiveEmbedSnippet
			)

			const wrapper = doc.querySelector('div') as HTMLElement
			expect(wrapper.getAttributeNames()).toEqual(['class', 'style'])
			expect(wrapper.style.width).toBe('')
		})

		it(`survives a height of ${JSON.stringify(value)}`, () => {
			const snippet = buildSdkEmbedSnippet({
				src: `${ORIGIN}/embed/p/s`,
				height: value
			})
			const doc = new DOMParser().parseFromString(snippet, 'text/html')

			/*
			  Counting, not absence. This snippet ships two legitimate `<script>`
			  tags, so `querySelector('script')` is useless here - and asserting
			  only the wrapper's attribute list is worse than useless, because a
			  payload that breaks out opens *sibling* elements rather than adding
			  attributes, leaving that assertion green with `alert(1)` live in the
			  document.
			*/
			expect(elementsOf(snippet)).toEqual(
				EXPECTED_ELEMENTS.buildSdkEmbedSnippet
			)
			expect(
				(doc.querySelector('div') as HTMLElement).getAttributeNames()
			).toEqual(['class', 'style'])
		})
	}

	it('still passes an ordinary CSS length through untouched', () => {
		const snippet = buildResponsiveEmbedSnippet({
			src: `${ORIGIN}/embed/p/s`,
			width: 'calc(100% - 20px)',
			height: '640px'
		})
		const wrapper = new DOMParser().parseFromString(snippet, 'text/html').body
			.firstElementChild as HTMLElement

		expect(wrapper.style.width).toBe('calc(100% - 20px)')
		expect(wrapper.style.height).toBe('640px')
	})
})

describe('escapeHtmlAttributeValue', () => {
	it('escapes ampersands once, not twice', () => {
		expect(escapeHtmlAttributeValue('a&b')).toBe('a&amp;b')
		expect(escapeHtmlAttributeValue('a<b')).toBe('a&lt;b')
		expect(escapeHtmlAttributeValue('a"b')).toBe('a&quot;b')
	})

	it('round-trips every escaped character through a real parser', () => {
		const raw = `&<>"'`
		const doc = new DOMParser().parseFromString(
			`<i data-v="${escapeHtmlAttributeValue(raw)}"></i>`,
			'text/html'
		)

		expect(doc.querySelector('i')?.getAttribute('data-v')).toBe(raw)
	})
})

describe('no hand-substituted placeholder survives anywhere', () => {
	/*
	  A placeholder inside an HTML attribute that the user is told to replace by
	  hand *is* the bug, so nothing this module emits may contain one.
	*/
	const PLACEHOLDER = /YOUR_[A-Z_]*KEY|<projectId>|<sceneId>/

	it('is absent from the generated snippets', () => {
		const src = buildEmbedUrl({
			origin: ORIGIN,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			token: 'vctrl_real'
		})

		expect(buildResponsiveEmbedSnippet({ src })).not.toMatch(PLACEHOLDER)
		expect(buildSdkEmbedSnippet({ src })).not.toMatch(PLACEHOLDER)
	})

	it('is absent from every string of panel copy', () => {
		for (const [key, value] of Object.entries(EMBED_COPY)) {
			expect(value, `EMBED_COPY.${key}`).not.toMatch(PLACEHOLDER)
		}
	})
})

describe('help text stays readable at a glance', () => {
	/*
	  Six of these had grown past 130 characters, one to 229, because a tooltip is
	  where an explanation goes when nothing else owns it - and nobody reads a
	  paragraph that appears on hover and vanishes on the way to the control it
	  describes.

	  The cap is on EVERY string, with the long-form exceptions named below. The
	  first version of this test filtered by a `/Help$|Hint$/` name and was worth
	  much less than it looked: it exempted the three longest strings in the
	  module, and renaming a key was enough to slip the ceiling and delete the
	  assertion with it, silently.
	*/
	const LIMIT = 80

	/**
	 * Strings that are prose by design, and why each one earns it.
	 *
	 * An inline notice is read once, in place, when something is already wrong -
	 * a different job from a qualifier sitting beside a control. Adding a key
	 * here is a visible edit; that is the point.
	 */
	const LONG_FORM: Partial<Record<keyof typeof EMBED_COPY, string>> = {
		allowedDomainsEmpty: 'InlineNotice: every third-party site is refused'
	}

	for (const [key, value] of Object.entries(EMBED_COPY)) {
		if (key in LONG_FORM) continue

		it(`${key} fits in ${LIMIT} characters`, () => {
			expect(value.length, `EMBED_COPY.${key}: ${value}`).toBeLessThanOrEqual(
				LIMIT
			)
		})
	}

	it('exempts nothing that has since been shortened', () => {
		/*
		  An exemption outliving its reason is how the list stops meaning
		  anything. Every name here has to still need the room.
		*/
		for (const key of Object.keys(LONG_FORM)) {
			const value = EMBED_COPY[key as keyof typeof EMBED_COPY]

			expect(
				value.length,
				`EMBED_COPY.${key} no longer needs an exemption`
			).toBeGreaterThan(LIMIT)
		}
	})
})

describe('the docs link the panel offers', () => {
	/*
	  The detail cut from those qualifiers moved to this page, so the link is the
	  only place it can be read now.

	  Checked against `routes.tsx`, not only against `docsPages`. The two lists
	  are maintained by hand and nothing keeps them in step: deleting the route
	  while leaving the manifest entry leaves this link landing on the docs
	  catch-all, and the manifest is the weaker of the two - it also feeds
	  `sitemap.xml`, so a manifest-only entry advertises a URL that does not
	  exist. The first version of this test checked only the manifest and stayed
	  green with the route deleted.
	*/
	const ROUTES = readFileSync(
		join(dirname(fileURLToPath(import.meta.url)), '../../../routes.tsx'),
		'utf8'
	)

	it('resolves to a page the docs manifest lists', () => {
		expect(EMBED_DOCS_PATH.startsWith('/docs/')).toBe(true)
		expect(docsPages.map((page) => page.slug)).toContain(
			EMBED_DOCS_PATH.replace(/^\/docs\//, '')
		)
	})

	it('resolves to a page the route table actually serves', () => {
		/*
		  The URL segment and the module together, not the module alone. Renaming
		  the segment - `route('embedding', './routes/docs/guides/publish-embed.mdx')`
		  - leaves the module path untouched while `EMBED_DOCS_PATH` falls through
		  to the docs catch-all, which is the same shape of miss this test was
		  rewritten to close.

		  A pattern rather than a whitespace-collapsed substring. The first attempt
		  collapsed runs of whitespace and claimed in its own comment to survive a
		  Prettier wrap; it does not, because collapsing `route(\n\t'a',\n\t'b'\n)`
		  leaves spaces inside the parens. The sibling `installation` route is
		  already wrapped that way and this line is 75 of Prettier's 80 columns, so
		  the false failure was one slug rename away.
		*/
		const slug = EMBED_DOCS_PATH.replace(/^\/docs\//, '')
		const segment = slug.split('/').pop() as string

		expect(ROUTES).toMatch(
			new RegExp(
				`route\\(\\s*'${segment}',\\s*'\\./routes/docs/${slug}\\.mdx'\\s*\\)`
			)
		)
	})
})

describe('the docs page and the builder agree on the default box', () => {
	/*
	  The guide states the default width and height in prose, above a fence
	  repeating the whole snippet. Nothing tied either to the builder, which is
	  the shape the `*.example.com` drift had: a page that reads as authoritative
	  and describes behavior the code stopped having. The panel now links users
	  straight to it, so the two are pinned.
	*/
	const GUIDE = readFileSync(
		join(
			dirname(fileURLToPath(import.meta.url)),
			'../../../routes/docs/guides/publish-embed.mdx'
		),
		'utf8'
	)

	it('quotes the box the snippet is actually generated with', () => {
		/*
		  Found by prefix rather than by line index. The snippet now opens with the
		  parent-fix stylesheet, and `split('\n')[0]` silently became a test that
		  the guide contains the string `<style>`, which every page with a fence
		  does.
		*/
		const wrapper = buildResponsiveEmbedSnippet({
			src: `${ORIGIN}/embed/p/s`
		})
			.split('\n')
			.find((line) => line.startsWith('<div '))

		expect(wrapper).toBe(
			'<div class="vctrl-embed" style="width: 100%; max-width: 100%; height: 400px;">'
		)
		expect(GUIDE).toContain(wrapper)
		expect(GUIDE).toContain('The box is `100%` wide and `400px` tall')
	})

	it('quotes the parent fix the snippet actually ships', () => {
		/*
		  The guide explains the Shopify case in prose. If the rule changes and the
		  page does not, the page teaches a selector the panel no longer emits -
		  the `*.example.com` drift, one file over.
		*/
		const rule = buildResponsiveEmbedSnippet({ src: `${ORIGIN}/embed/p/s` })
			.split('\n')
			.find((line) => line.includes(':has('))

		expect(rule?.trim()).toBe(
			'@layer { div:not([class]):not([style]):has(> .vctrl-embed) { flex-grow: 1; } }'
		)
		expect(GUIDE).toContain(rule?.trim())

		/*
		  Matched by line, so the fence could lose the element around it and still
		  satisfy the line above - leaving a bare CSS declaration inside an `html`
		  fence for a reader to copy. Pin the wrapper too.
		*/
		const open = GUIDE.indexOf('<style>')
		const close = GUIDE.indexOf('</style>', open)
		expect(open, 'the guide fence opens a <style> element').toBeGreaterThan(-1)
		expect(close, 'and closes it').toBeGreaterThan(open)

		expect(GUIDE.slice(open, close)).toContain(rule?.trim())
	})
})

describe('the parent fix and the wrapper it targets cannot drift apart', () => {
	/*
	  The rule and the class are written in two places in one module, and nothing
	  about a rename fails to compile. Renaming either half alone leaves a snippet
	  that parses, renders, passes every assertion above, and quietly stops doing
	  the one thing it was added for - which is invisible until someone pastes it
	  into a flex layout.

	  So this reads the class back out of the selector the snippet ships and
	  checks the wrapper actually carries it, rather than asserting either
	  literal twice.
	*/
	for (const builder of [buildResponsiveEmbedSnippet, buildSdkEmbedSnippet]) {
		it(`${builder.name} targets the class its own wrapper carries`, () => {
			const doc = new DOMParser().parseFromString(
				builder({ src: `${ORIGIN}/embed/p/s` }),
				'text/html'
			)

			const selector = doc.querySelector('style')?.textContent ?? ''
			const targeted = selector.match(/:has\(>\s*\.([\w-]+)\)/)?.[1]

			expect(targeted, 'the stylesheet targets a class').toBeDefined()
			expect(
				(doc.querySelector('div') as HTMLElement).classList.contains(
					targeted as string
				)
			).toBe(true)
		})

		it(`${builder.name} keeps every caller value out of the stylesheet`, () => {
			/*
			  `<style>` is a raw-text element, so the attribute escaper that guards
			  `width` and `height` does not apply inside it. The fix is that nothing
			  interpolated ever lands there; this is what says so out loud.
			*/
			const snippet = builder({
				src: `${ORIGIN}/embed/p/s?token=SRC_MARKER`,
				width: 'WIDTH_MARKER',
				height: 'HEIGHT_MARKER'
			})
			const doc = new DOMParser().parseFromString(snippet, 'text/html')

			const stylesheet = doc.querySelector('style')
			expect(stylesheet, 'the snippet ships a stylesheet').not.toBeNull()

			/*
			  Against the raw string, not the parsed element's `textContent`.
			  A `<style>` element ends at the first `</style>`, so a value that
			  really breaks out of the raw-text context lands OUTSIDE the element
			  this test would otherwise inspect: reading `textContent` reported a
			  clean stylesheet while a live `<img onerror>` sat in the document
			  next to it. The element list below is what catches that shape; the
			  markers here catch the quieter case of a value interpolated into the
			  rule without escaping anything at all.
			*/
			/*
			  Anchored on `<style`, not `<style>`, and asserted before slicing.
			  `indexOf` returns -1 for any other spelling of the open tag, and
			  `slice(-1, end)` then yields the empty string, which satisfies every
			  `not.toMatch` below - so adding an attribute to the tag was enough to
			  retire this guard silently while a caller value sat live inside it.
			*/
			const open = snippet.indexOf('<style')
			const close = snippet.indexOf('</style>')
			expect(
				open,
				'the raw snippet carries a <style> open tag'
			).toBeGreaterThan(-1)
			expect(close, 'and closes it').toBeGreaterThan(open)

			const stylesheetSource = snippet.slice(open, close)

			expect(stylesheetSource).not.toMatch(/(WIDTH|HEIGHT|SRC)_MARKER/)
			expect(elementsOf(snippet)).toEqual(EXPECTED_ELEMENTS[builder.name])
		})
	}
})

describe('the two link targets stay distinct', () => {
	/*
	  "Open preview" used to open the token-authenticated `/embed` URL with no
	  token, so it 404'd every time. The panel no longer has that button at all -
	  both hosts already offer a Preview of their own - but the two paths are
	  still built from this module and still have to differ: `scene.tsx` and the
	  publisher's camera panel both open the session-authenticated one. The bug
	  returns the moment these two agree.
	*/
	it('preview is session-authenticated and carries no token', () => {
		const preview = buildInternalPreviewPath({
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})

		expect(preview).toBe(`/preview/${PROJECT_ID}/${SCENE_ID}`)
		expect(preview).not.toContain('token')
		expect(preview).not.toBe(
			buildEmbedPath({ projectId: PROJECT_ID, sceneId: SCENE_ID })
		)
	})
})

describe('buildEmbedAgentPrompt', () => {
	const url = buildEmbedUrl({
		origin: ORIGIN,
		projectId: PROJECT_ID,
		sceneId: SCENE_ID,
		token: `vctrl_${'k'.repeat(48)}`
	})
	const html = buildResponsiveEmbedSnippet({ src: url })
	const prompt = (
		allowedDomains: string[],
		code = { html, url },
		kind: 'agent' | 'chat' = 'agent',
		embedRestricted = allowedDomains.length > 0
	) =>
		buildEmbedAgentPrompt({
			kind,
			code,
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			allowedDomains,
			embedRestricted
		})

	it('hands over the snippet it is given, not one of its own', () => {
		// A sentinel no builder would produce: rebuilding from the URL fails here.
		const text = prompt(['shop.example.com'], {
			html: '<!-- exactly what the card copied -->',
			url
		})
		expect(text).toContain('<!-- exactly what the card copied -->')
		expect(text).toContain(`Embed URL: ${url}`)
		expect(text).toContain(`Project id: ${PROJECT_ID}`)
		expect(text).toContain(`Scene id: ${SCENE_ID}`)
	})

	it('says where the embed shows: any site, the listed domains, or nowhere yet', () => {
		expect(prompt(['a.example.com', 'b.example.com'])).toContain(
			'only on these domains: a.example.com, b.example.com.'
		)
		expect(prompt([])).toContain('It loads on any site.')
		// Off with a list kept: the list applies to nothing.
		expect(prompt(['a.example.com'], { html, url }, 'agent', false)).toContain(
			'It loads on any site.'
		)
		expect(
			prompt(['a.example.com'], { html, url }, 'agent', false)
		).not.toContain('a.example.com,')
		expect(prompt([], { html, url }, 'agent', true)).toMatch(
			/lists none yet, so the embed will be refused on every site/
		)
	})

	it('says a wildcard never covers the bare domain, only when there is one', () => {
		expect(prompt(['*.example.com'])).toContain(
			'A *. pattern covers subdomains only, never the bare domain.'
		)
		expect(prompt(['shop.example.com'])).not.toContain('*. pattern')
	})

	it('tells the agent to keep a host that is not vectreal.com', () => {
		const stagingUrl = buildEmbedUrl({
			origin: 'https://staging.vectreal.com',
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			token: 'vctrl_staging'
		})
		expect(prompt(['a.example.com'], { html, url: stagingUrl })).toContain(
			'It is not on vectreal.com: keep its host'
		)
		expect(prompt(['a.example.com'])).not.toContain('not on vectreal.com')
	})

	it('asks to keep a keyless URL as given, with no token or key to mention', () => {
		const keylessStaging = buildEmbedUrl({
			origin: 'https://staging.vectreal.com',
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})
		const text = prompt(['a.example.com'], {
			html: buildResponsiveEmbedSnippet({ src: keylessStaging }),
			url: keylessStaging
		})
		expect(text).toContain('Keep the embed URL exactly as given.')
		expect(text).toContain('keep its host, the scene lives there.')
		expect(text).not.toMatch(/token included|key only works/)
	})

	it('says a local embed is for trying out, never for shipping', () => {
		const localUrl = buildEmbedUrl({
			origin: 'http://localhost:4200',
			projectId: PROJECT_ID,
			sceneId: SCENE_ID,
			token: 'vctrl_local'
		})
		const text = prompt(['a.example.com'], { html, url: localUrl })
		expect(text).toContain(
			'local development instance that visitors cannot reach'
		)
		expect(text).not.toContain('keep its host')
	})

	it('builds a prompt from an empty URL without throwing', () => {
		expect(() => prompt([], { html: '', url: '' })).not.toThrow()
	})

	it('asks a chat to walk the user through it, and an agent to do it', () => {
		expect(prompt(['a.example.com'], { html, url }, 'agent')).toMatch(
			/^Add this Vectreal 3D scene to the site in this project\./
		)
		expect(prompt(['a.example.com'], { html, url }, 'chat')).toMatch(
			/^Help me add this Vectreal 3D scene to my website\./
		)
	})

	it('keeps the iframe when the SDK is needed, rather than replacing it', () => {
		expect(prompt(['a.example.com'])).toContain(
			'keep the same iframe and control it with @vctrl/embed'
		)
	})

	const keyless = buildEmbedUrl({
		origin: ORIGIN,
		projectId: PROJECT_ID,
		sceneId: SCENE_ID
	})
	const keylessCode = {
		html: buildResponsiveEmbedSnippet({ src: keyless }),
		url: keyless
	}
	const NO_KEY = 'No API key is needed: the embed URL works as it is.'
	const MCP = `If the Vectreal MCP server is connected, ${EMBED_SNIPPET_MCP_TOOL} with scene id ${SCENE_ID} returns this same snippet.`

	it('says a keyless URL needs no key, and never says it of a keyed one', () => {
		expect(prompt([], keylessCode)).toContain(NO_KEY)
		expect(prompt([])).not.toContain(NO_KEY)
	})

	it('never says the URL works where the lines above say it does not', () => {
		// Restricted with none listed: refused on every site.
		expect(prompt([], keylessCode, 'agent', true)).not.toContain(NO_KEY)
		// A local instance no visitor can reach.
		const local = buildEmbedUrl({
			origin: 'http://localhost:4200',
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})
		expect(prompt([], { html: '', url: local })).not.toContain(NO_KEY)
		// Listed sites: it works there, as the line above says.
		expect(prompt(['shop.example.com'], keylessCode)).toContain(NO_KEY)
	})

	it('names the MCP tool that returns the same snippet, as the CLI serves it', () => {
		const operations = readFileSync(
			join(
				dirname(fileURLToPath(import.meta.url)),
				'../../../../../../packages/cli/src/operations/scenes.ts'
			),
			'utf8'
		)
		expect(operations).toContain(`name: '${EMBED_SNIPPET_MCP_TOOL}'`)
		expect(prompt([], keylessCode)).toContain(MCP)
	})

	it('offers the MCP tool only where it returns the same snippet, to an agent', () => {
		// The tool answers keyless, on vectreal.com.
		expect(prompt([])).not.toContain(EMBED_SNIPPET_MCP_TOOL)
		const staging = buildEmbedUrl({
			origin: 'https://staging.vectreal.com',
			projectId: PROJECT_ID,
			sceneId: SCENE_ID
		})
		expect(prompt([], { html: '', url: staging })).not.toContain(
			EMBED_SNIPPET_MCP_TOOL
		)
		// A chat has no MCP server to call.
		expect(prompt([], keylessCode, 'chat')).not.toContain(
			EMBED_SNIPPET_MCP_TOOL
		)
	})

	it('points at every guide as markdown twins on the canonical site', () => {
		const text = prompt(['shop.example.com'])
		for (const path of [
			EMBED_DOCS_PATH,
			EMBED_SDK_DOCS_PATH,
			AGENTS_DOCS_PATH
		]) {
			expect(text).toContain(`https://vectreal.com${path}.md`)
			expect(docsPages.map((page) => `/docs/${page.slug}`)).toContain(path)
		}
	})

	it("fits inside Cursor's documented link length with ten domains", () => {
		// cursor.com/docs/integrations/deeplinks: 10,000 characters after encoding.
		const text = prompt(
			Array.from({ length: 10 }, (_, i) => `shop-${i}.example-store.co.uk`)
		)
		for (const target of AI_HANDOFF_TARGETS) {
			expect(target.buildUrl(text).length).toBeLessThan(10_000)
		}
	})
})
