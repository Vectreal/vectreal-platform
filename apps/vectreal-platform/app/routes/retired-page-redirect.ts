import { redirect } from 'react-router'

import { Route } from './+types/retired-page-redirect'

/**
 * Pages that left the product or moved, and where their old links now land.
 *
 * `/free-model` took three photos for a free model; it went when the
 * free-model offer did. `/agenturen` was the German agency letters' landing
 * page; the agencies page is English now and lives at `/agencies`, and the
 * letters' printed address still reaches it. Permanent, so links out in the
 * wild pass their weight to the page that now answers them. The query string
 * is dropped: it only ever carried a letter code or the form's language, and
 * neither means anything on the page that answers now.
 */
export const RETIRED_PAGES: Record<string, string> = {
	'/free-model': '/contact',
	'/agenturen': '/agencies'
}

export function loader({ request }: Route.LoaderArgs) {
	const { pathname } = new URL(request.url)
	const target = RETIRED_PAGES[pathname.replace(/\/$/, '')]
	if (!target) throw new Response('Not Found', { status: 404 })
	return redirect(target, 301)
}
