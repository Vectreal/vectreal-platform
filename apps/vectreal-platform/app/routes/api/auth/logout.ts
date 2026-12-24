import { ApiResponse } from '@shared/utils'
import { redirect } from 'react-router'

import { getSafeNextPath } from '../../../lib/domain/auth/auth-redirect.server'
import { ensureSameOriginMutation } from '../../../lib/http/csrf.server'
import { createSupabaseClient } from '../../../lib/supabase.server'
import { Route } from './+types/logout'

export async function loader() {
	return ApiResponse.methodNotAllowed()
}

export async function action({ request }: Route.ActionArgs) {
	if (request.method !== 'POST') {
		return ApiResponse.methodNotAllowed()
	}

	const csrfCheck = ensureSameOriginMutation(request)
	if (csrfCheck) {
		return csrfCheck
	}

	const { client } = await createSupabaseClient(request)

	// Sign out the user
	const { error } = await client.auth.signOut()

	if (error) {
		return ApiResponse.serverError(error.message)
	}

	// Whoever switches accounts wants to come back to what they were opening.
	const next = new URL(request.url).searchParams.get('next')
	return redirect(next ? getSafeNextPath(next) : '/')
}
