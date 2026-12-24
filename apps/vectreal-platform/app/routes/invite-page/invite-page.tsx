import { data, redirect, type MetaFunction } from 'react-router'

import { AuthErrorBoundary } from '../../components/errors'
import { InvitationCard } from '../../components/invitation/invitation-card'
import { LogoPage } from '../../components/layout-components/logo-page'
import { DASHBOARD_ROUTES } from '../../constants/dashboard'
import {
	loadAuthenticatedUser,
	resolveOptionalUser
} from '../../lib/domain/auth/auth-loader.server'
import {
	declineInvitation,
	joinOrganization,
	viewInvitation
} from '../../lib/domain/invitation/answer-invitation.server'
import { ensureValidCsrfFormData } from '../../lib/http/csrf.server'
import { unframedDocumentHeaders } from '../../lib/http/unframed-document-headers'
import { buildMeta } from '../../lib/seo'
import { Route } from './+types/invite-page'

import type { InvitationView } from '../../lib/domain/invitation/invitation-copy'

export { AuthErrorBoundary as ErrorBoundary }

export const meta: MetaFunction = () =>
	buildMeta(
		[
			{ title: 'Invitation - Vectreal' },
			{ property: 'og:title', content: 'Invitation - Vectreal' }
		],
		undefined,
		{ private: true }
	)

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
	return unframedDocumentHeaders({ loaderHeaders, actionHeaders })
}

/** Only shows: mail scanners open links by themselves, so joining is a button. */
export async function loader({ request, params }: Route.LoaderArgs) {
	const { user } = await resolveOptionalUser(request)
	// Before any lookup, so the link tells a stranger nothing.
	if (!user) return data<InvitationView>({ kind: 'signed-out' })

	const view = await viewInvitation(params.invitationId, user)
	if (view.kind === 'joined') {
		throw redirect(DASHBOARD_ROUTES.ORGANIZATION_DETAIL(view.organizationId))
	}
	return data<InvitationView>(view)
}

export async function action({ request, params }: Route.ActionArgs) {
	const formData = await request.formData()
	const csrfCheck = await ensureValidCsrfFormData(request, formData)
	if (csrfCheck) return csrfCheck

	const { user } = await loadAuthenticatedUser(request)
	const { invitationId } = params

	switch (formData.get('intent')) {
		case 'join': {
			const joined = await joinOrganization(invitationId, user)
			if (joined) {
				throw redirect(
					DASHBOARD_ROUTES.ORGANIZATION_DETAIL(joined.organizationId)
				)
			}
			// The loader runs again and says why not.
			return null
		}
		case 'decline':
			await declineInvitation(invitationId, user)
			throw redirect(DASHBOARD_ROUTES.DASHBOARD)
		default:
			throw new Response(null, { status: 400 })
	}
}

const InvitePage = ({ loaderData, params }: Route.ComponentProps) => (
	<LogoPage>
		<InvitationCard view={loaderData} path={`/invite/${params.invitationId}`} />
	</LogoPage>
)

export default InvitePage
