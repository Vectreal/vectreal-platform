/**
 * How a plan limit is written for a reader.
 *
 * Extracted so `product-copy.ts` can render plan numbers rather than restate
 * them. It lived inside `pricing-cards-section.tsx`, which `product-copy.ts`
 * cannot import for two reasons: that component already takes nine names from
 * `product-copy.ts`, so importing back would close a cycle, and
 * `product-copy.ts` is read by `llms[.]txt.ts`, `seo.ts` and `seo-registry.ts`,
 * none of which render anything, so reaching into a `.tsx` module would pull
 * Radix and lucide into their graphs. The rule is not that a constants module
 * may not import a component - `constants/dashboard.tsx` does - it is these two.
 *
 * Four user-facing strings came with it: "Custom", "Unlimited", and the " GB"
 * and " MB" suffixes. `product-copy.ts`'s own docblock says none of them belong
 * in a component.
 *
 * `key` stays a `string` rather than a `LimitKey`; every caller already passes
 * one, so narrowing would compile today, but it is a second change.
 *
 * `locale` is optional, and omitting it keeps `toLocaleString`'s default. The
 * plan cards omit it and render for whoever is looking, which does mean their
 * numbers can differ between the server render and the browser, which predates
 * this module and is not decided here. A caller writing a fixed English
 * sentence passes one, so the published bytes do not depend on the locale of
 * whichever machine happened to run the render.
 */

/**
 * The locale published English prose formats its numbers with.
 *
 * The pages that carry these numbers are rendered by a machine, not for a
 * reader with a locale: `/llms.txt` and `/pricing` per request in the
 * container, the docs and news pages during `docker build`. Neither declares a
 * `LANG`, so without this the published number would follow a container default
 * nobody chose. `buildWebSiteJsonLd` already declares `inLanguage: 'en-US'`.
 */
export const PUBLISHED_COPY_LOCALE = 'en-US'

/**
 * The locale the signed-in product formats its numbers with.
 *
 * Separate from `PUBLISHED_COPY_LOCALE` and the same value today: that one is
 * about pages rendered for a machine, this one about a dashboard rendered for a
 * person, and the day either follows the reader the other should not move with
 * it. What it is not is two constants: `plan-fit` and `plan-comparison` each
 * declared their own `DASHBOARD_LOCALE`, and both feed the same
 * `formatLimitValue`, so the same limit could have been printed two ways on one
 * screen.
 *
 * Pinned rather than left to resolve, which is what `undefined` does: it means
 * the runtime default, and the runtime differs across hydration. The container
 * declares no LANG, so the server groups digits one way and the reader's
 * browser another, and Business's 2,000 scenes and 5,000 folders are a
 * hydration mismatch for anyone outside the container's default.
 */
export const DASHBOARD_LOCALE = 'en-US'

/**
 * The one spelling for an absolute date, such as "Oct 2, 2026".
 *
 * Pinned to `DASHBOARD_LOCALE` for the reason above: these pages are
 * server-rendered, so an unpinned locale is formatted once by the container and
 * again by the browser, and the two disagree for any reader who is not
 * American, a hydration mismatch that swaps the date under them on load. Five
 * call sites spelled these three fields out by hand before this.
 */
export function formatShortDate(value: Date | string | number): string {
	return new Date(value).toLocaleDateString(DASHBOARD_LOCALE, {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	})
}

/**
 * When something happened, to the minute, such as "Dec 22, 2:05 PM"; the year
 * joins once it is not this one. For the reader's own clock, so a server
 * render needs `suppressHydrationWarning`.
 */
export function formatShortDateTime(value: Date | string | number): string {
	const date = new Date(value)
	return date.toLocaleString(DASHBOARD_LOCALE, {
		month: 'short',
		day: 'numeric',
		...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
		hour: 'numeric',
		minute: '2-digit'
	})
}

export function formatLimitValue(
	key: string,
	v: number | null,
	locale?: string
): string {
	if (key === 'storage_bytes_total') {
		if (v === null) return 'Custom'
		const gb = v / 1_000_000_000
		if (gb >= 1) return `${gb.toLocaleString(locale)} GB`
		return `${(v / 1_000_000).toLocaleString(locale)} MB`
	}
	if (key === 'storage_bytes_per_scene') {
		if (v === null) return 'Custom'
		return `${(v / 1_000_000).toLocaleString(locale)} MB`
	}
	return v === null ? 'Unlimited' : v.toLocaleString(locale)
}

/**
 * The same value with the thing it counts, so a sentence can interpolate it.
 *
 * The plural is the whole reason this exists rather than `${n} scenes` at the
 * call site: Free's `projects_total` is 1 today, so a count of one is a config
 * edit away from publishing "1 scenes". `null` reads as unlimited and takes the
 * plural, which is what "Unlimited scenes" wants.
 */
export function formatLimitCount(
	key: string,
	v: number | null,
	noun: string,
	locale?: string
): string {
	return `${formatLimitValue(key, v, locale)} ${noun}${v === 1 ? '' : 's'}`
}
