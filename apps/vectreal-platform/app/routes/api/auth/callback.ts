import { redirect } from 'react-router'

import { captureServerEvent } from '../../../lib/domain/analytics/server-events.server'
import {
	buildSigninErrorRedirect,
	newAccountDestination,
	getSafeNextPath
} from '../../../lib/domain/auth/auth-redirect.server'
import { EmailConflictError } from '../../../lib/domain/user/email-conflict'
import { initializeUserDefaults } from '../../../lib/domain/user/user-repository.server'
import { reportServerError } from '../../../lib/observability/report-server-error.server'
import { createSupabaseClient } from '../../../lib/supabase.server'
import { Route } from './+types/callback'

import type { PostHogContext } from '../../../lib/posthog/posthog-middleware'

export async function loader({ request, context }: Route.LoaderArgs) {
	const requestUrl = new URL(request.url)
	const code = requestUrl.searchParams.get('code')
	const next = getSafeNextPath(requestUrl.searchParams.get('next'))

	if (!code) {
		return redirect(buildSigninErrorRedirect('missing_code', next))
	}

	const { client } = await createSupabaseClient(request)
	const { error } = await client.auth.exchangeCodeForSession(code)

	if (error) {
		console.warn('[auth/callback] code exchange failed', {
			message: error.message
		})
		return redirect(buildSigninErrorRedirect('provider_exchange_failed', next))
	}

	const { data: userData } = await client.auth.getUser()

	if (!userData.user) {
		console.warn('[auth/callback] missing user after successful code exchange')
		return redirect(buildSigninErrorRedirect('session_missing', next))
	}

	let userWithDefaults: Awaited<ReturnType<typeof initializeUserDefaults>>

	try {
		userWithDefaults = await initializeUserDefaults(userData.user)
	} catch (dbError) {
		reportServerError(dbError, {
			request,
			properties: { userId: userData.user.id }
		})

		try {
			await client.auth.signOut({ scope: 'local' })
		} catch (signOutError) {
			console.warn('[auth/callback] local signout after init failure failed', {
				error: signOutError
			})
		}

		return redirect(
			buildSigninErrorRedirect(
				dbError instanceof EmailConflictError
					? 'email_conflict'
					: 'user_init_failed',
				next
			)
		)
	}

	const posthog = (context as PostHogContext).posthog
	captureServerEvent(posthog, request, userData.user.id, {
		name: 'user_signed_in',
		props: { method: 'oauth' }
	})

	if (userWithDefaults.isNewUser) {
		const referrer = requestUrl.searchParams.get('referrer')
		const utm_source = requestUrl.searchParams.get('utm_source')
		captureServerEvent(posthog, request, userData.user.id, {
			name: 'user_signed_up',
			props: {
				method: 'oauth',
				referrer: referrer || undefined,
				utm_source: utm_source || undefined
			}
		})
	}

	if (userWithDefaults.isNewUser) {
		return redirect(newAccountDestination(next))
	}

	return redirect(next)
}
