import { Toaster } from '@shared/components/ui/sonner'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import {
	data,
	Links,
	Meta,
	type MetaFunction,
	Outlet,
	Scripts,
	ScrollRestoration,
	useLocation,
	useRouteError
} from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'

import { Route } from './+types/root'
import {
	ConsentProvider,
	useConsent
} from './components/consent/consent-context'
import { GlobalNavigationLoader } from './components/global-navigation-loader'
import { RouteErrorState, routeErrorMeta } from './components/not-found'
import { ThemeController, ThemeScript } from './components/theme'
import { isAnonymousCacheableRequest } from './lib/http/cacheable-public-paths.server'
import { isUnreachableAction } from './lib/navigation/dashboard-route-behavior'
import { useErrorReport } from './lib/observability/use-error-report'
import { posthogMiddleware } from './lib/posthog/posthog-middleware'
import { usePostHog } from './lib/posthog/posthog-react'
import { buildMeta } from './lib/seo'
import { commitValidCsrfToken } from './lib/sessions/csrf-session.server'
import { sessionCookieMiddleware } from './lib/sessions/session-cookie-middleware'
import { isThirdPartySurface } from './lib/third-party-surface'

import type { ShouldRevalidateFunction } from 'react-router'
import '@shared/components/styles/globals.css'
import './styles/view-transitions.css'

/*
  When an error is caught here, this is the only meta the page gets: React
  Router stops at the boundary route, so without the check it inherited the
  home page's canonical and `index`.
*/
export const meta: MetaFunction = ({ error }) =>
	error ? routeErrorMeta(error) : buildMeta([], undefined, { canonical: '/' })

// The session cookie middleware runs outermost, so the response it finishes
// with is the one that leaves the server.
export const middleware: Route.MiddlewareFunction[] = [
	sessionCookieMiddleware,
	posthogMiddleware
]

export async function loader({ request }: Route.LoaderArgs) {
	const pathname = new URL(request.url).pathname

	// Keep liveness checks isolated from session and database dependencies.
	if (pathname === '/health') {
		return {
			csrf: ''
		}
	}

	// The visitor's theme is read from the cookie client-side by ThemeScript,
	// never baked into this (CDN-cached) HTML.

	// Anonymous-cacheable responses must carry NO per-visitor state. The CSRF
	// cookie/token is per-visitor, and remix-utils omits its Set-Cookie for
	// returning visitors, which would let the edge cache and fan out one
	// visitor's token. Mint the token only on non-cacheable (no-store)
	// responses; the root loader revalidates into those before any POST.
	if (isAnonymousCacheableRequest(request)) {
		return {
			csrf: ''
		}
	}

	const [csrf, cookieHeader] = await commitValidCsrfToken(request)

	const loaderData = {
		csrf
	}

	const responseHeaders = new Headers()
	if (cookieHeader) responseHeaders.append('Set-Cookie', cookieHeader)

	return data(loaderData, { headers: responseHeaders })
}

export const shouldRevalidate: ShouldRevalidateFunction = ({
	currentUrl,
	nextUrl,
	formMethod,
	actionResult,
	defaultShouldRevalidate
}) => {
	if (isUnreachableAction(actionResult)) {
		return false
	}

	if (formMethod && formMethod !== 'GET') {
		return true
	}

	if (actionResult) {
		return true
	}

	if (currentUrl.pathname === nextUrl.pathname) {
		return false
	}

	return defaultShouldRevalidate
}

export type RootLoader = typeof loader

function PageViewTracker() {
	const location = useLocation()
	const posthog = usePostHog()

	useEffect(() => {
		posthog?.capture('$pageview', { $current_url: window.location.href })
	}, [location.pathname, location.search, posthog])

	return null
}

const CriticalStyles = () => (
	<style>
		{`/* Critical CSS for initial render */
			body {
				font-family: 'DM Sans Variable', sans-serif;
			}
			
			button, a {
				cursor: pointer;
			}
	`}
	</style>
)

export function Layout({ children }: { children: ReactNode }) {
	const error = useRouteError()
	/*
	  Reporting lives here, not only in `ErrorBoundary` below, because this is the
	  branch that actually runs. React Router composes the root error element as
	  `<Layout><ErrorBoundary/></Layout>`, and the branch below returns its own
	  fallback without ever rendering `children` - so for a root-level error the
	  `ErrorBoundary` element is created and then discarded, and every
	  `captureException` written inside it was unreachable. `useErrorReport`
	  ignores an absent error, so the normal render path is unaffected.
	*/
	useErrorReport(error)

	if (error) {
		return (
			<html
				lang="en"
				className="dark"
				style={{ colorScheme: 'dark' }}
				suppressHydrationWarning
			>
				<head>
					<meta charSet="utf-8" />
					<meta name="viewport" content="width=device-width, initial-scale=1" />
					<Meta />
					<Links />
					<CriticalStyles />
					<ThemeScript />
				</head>
				<body>
					<RouteErrorState error={error} />
					<Scripts />
				</body>
			</html>
		)
	}

	return (
		<html lang="en" suppressHydrationWarning style={{ colorScheme: 'light' }}>
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<Meta />
				<Links />
				<CriticalStyles />
				<ThemeScript />
			</head>
			<body>
				<ThemeController />
				<PageViewTracker />
				<GlobalNavigationLoader />
				{children}
				<Toaster toastOptions={{ className: 'rounded-2xl!' }} />
				<ScrollRestoration
					getKey={(location) => `${location.pathname}${location.search}`}
				/>
				<Scripts />
			</body>
		</html>
	)
}

/**
 * The root fallback.
 *
 * `Layout` above short-circuits before rendering this for any error it can see,
 * so in practice this renders only if that changes. It reports through the same
 * hook regardless: a boundary whose reporting depends on which of two branches
 * ran is exactly the arrangement this change exists to remove. The two cannot
 * both report one error, because the branch that renders this is the branch
 * that does not render its own fallback.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
	useErrorReport(error)

	return <RouteErrorState error={error} />
}

/*
  The root is on every page's first load, the embed's included, and the embed
  never shows consent UI. Imported statically, the banner brought
  framer-motion and the dialog Radix's dialog onto the embed for nothing.

  A chunk that fails to load renders nothing rather than throwing: nothing
  under the root would catch it, so the root's error state would replace the
  page. Without the banner consent stays denied, the default.
*/
const ConsentChrome = lazy<() => ReactNode>(() =>
	import('./components/consent/consent-chrome').catch(() => ({
		default: () => null
	}))
)

/**
 * Renders the consent UI once the consent cookie has been read on the client,
 * which is also the first moment the banner can show (`useNeedsBanner`). The
 * server and the hydrating render both render nothing here: a lazy component
 * rendered during hydration resolves after the cookie is read and renders a
 * banner the server HTML does not hold.
 */
function ConsentUi() {
	const { hydrated } = useConsent()
	return hydrated ? (
		<Suspense fallback={null}>
			<ConsentChrome />
		</Suspense>
	) : null
}

export default function App({ loaderData }: Route.ComponentProps) {
	const { pathname } = useLocation()

	// The provider still wraps everything so consent state resolves (denied by
	// default) everywhere. Only the visible chrome is suppressed, and only where
	// we are rendering inside somebody else's page.
	const consentUiAllowed = !isThirdPartySurface(pathname)

	return (
		<AuthenticityTokenProvider token={loaderData?.csrf}>
			<ConsentProvider>
				<Outlet />
				{consentUiAllowed ? <ConsentUi /> : null}
			</ConsentProvider>
		</AuthenticityTokenProvider>
	)
}
