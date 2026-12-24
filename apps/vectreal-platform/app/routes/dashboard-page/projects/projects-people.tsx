import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerHeader,
	DrawerTitle
} from '@shared/components/ui/drawer'
import { pluralize } from '@shared/utils'
import { data, redirect, useLocation } from 'react-router'
import { z, ZodError } from 'zod'

import { ProjectPeopleForm } from '../../../components/dashboard/project-people-form'
import {
	isListScopedProjectDrawerPath,
	isProjectDrawerPath
} from '../../../components/dashboard/utils'
import { useRouteDrawer } from '../../../hooks/use-route-drawer'
import { loadAuthenticatedUser } from '../../../lib/domain/auth/auth-loader.server'
import { QuotaExceededError } from '../../../lib/domain/billing/quota-exceeded-error'
import { DashboardPermissionError } from '../../../lib/domain/dashboard/dashboard-operations'
import { INVITABLE_ADDRESS } from '../../../lib/domain/invitation/invitation-state'
import { sendInvitations } from '../../../lib/domain/invitation/send-invitation.server'
import { OrganizationChangeError } from '../../../lib/domain/organization/organization-repository.server'
import {
	changeProjectPeople,
	getProjectPeople,
	ProjectPeopleError
} from '../../../lib/domain/project/project-people.server'
import { PROJECT_VISIBILITIES } from '../../../lib/domain/project/project-visibility'
import { ensureValidCsrfFormData } from '../../../lib/http/csrf.server'
import { resolveReturnTo } from '../../../lib/navigation/project-drawer-return'
import { reportServerError } from '../../../lib/observability/report-server-error.server'
import { Route } from './+types/projects-people'

const people = z.array(z.string().uuid()).max(200)
const changeSchema = z.object({
	access: z.enum(PROJECT_VISIBILITIES).optional(),
	add: people,
	remove: people,
	invite: z.array(z.string().regex(INVITABLE_ADDRESS)).max(200),
	withdraw: people
})

export async function loader({ request, params }: Route.LoaderArgs) {
	const { projectId } = params
	if (!projectId) throw new Response('Project not found', { status: 404 })

	const { user } = await loadAuthenticatedUser(request)
	try {
		const found = await getProjectPeople(projectId, user.id)
		if (!found) throw new Response('Project not found', { status: 404 })
		return data(found)
	} catch (error) {
		if (error instanceof DashboardPermissionError) {
			throw new Response(error.message, { status: 403 })
		}
		throw error
	}
}

export async function action({ request, params }: Route.ActionArgs) {
	const { projectId } = params
	if (!projectId) throw new Response('Project not found', { status: 404 })

	const { user } = await loadAuthenticatedUser(request)
	const formData = await request.formData()
	const csrfCheck = await ensureValidCsrfFormData(request, formData)
	if (csrfCheck) return csrfCheck

	try {
		const change = changeSchema.parse({
			access: formData.get('access') ?? undefined,
			add: formData.getAll('add'),
			remove: formData.getAll('remove'),
			invite: formData.getAll('invite'),
			withdraw: formData.getAll('withdraw')
		})
		const toSend = await changeProjectPeople(projectId, user.id, change)
		const { failed } = await sendInvitations(
			toSend,
			process.env.APPLICATION_URL || new URL(request.url).origin
		)
		if (failed > 0) {
			return data({
				error: `Saved, but ${pluralize(failed, 'invitation email')} could not be sent. Send ${failed === 1 ? 'it' : 'them'} again from the page of the organization.`
			})
		}
		return redirect(resolveReturnTo(formData.get('returnTo'), projectId))
	} catch (error) {
		// The loaders run again after this, and refuse in the page's place.
		if (error instanceof DashboardPermissionError) {
			return data({ error: error.message })
		}
		if (
			error instanceof ProjectPeopleError ||
			error instanceof OrganizationChangeError ||
			error instanceof QuotaExceededError
		) {
			return data({ error: error.message })
		}
		if (error instanceof ZodError) {
			return data({ error: 'That was not a valid choice.' }, { status: 400 })
		}
		// Anything else was written for a log, not for the person saving.
		reportServerError(error, { request })
		return data({ error: 'Failed to change who can open this project' })
	}
}

/*
  No boundary of its own, like the edit drawer: the page's takes its place, so
  a refusal is not drawn below that page's content.
*/

export default function ProjectPeoplePage({
	loaderData,
	actionData
}: Route.ComponentProps) {
	const { project } = loaderData
	const location = useLocation()
	// Back to where it was opened, with the filters of the list.
	const closeTo = isListScopedProjectDrawerPath(location.pathname)
		? `/dashboard/projects${location.search}`
		: `/dashboard/projects/${project.id}`
	const drawer = useRouteDrawer({
		isOpen: isProjectDrawerPath(location.pathname, project.id, 'people'),
		closeTo
	})

	return (
		<Drawer
			open={drawer.open}
			onOpenChange={drawer.onOpenChange}
			onAnimationEnd={drawer.onAnimationEnd}
			direction="right"
		>
			<DrawerContent className="max-w-form-drawer!">
				<DrawerHeader className="border-b">
					<DrawerTitle className="wrap-anywhere">
						People in {project.name}
					</DrawerTitle>
					<DrawerDescription>
						Published embeds stay public either way.
					</DrawerDescription>
				</DrawerHeader>
				<ProjectPeopleForm
					{...loaderData}
					error={actionData?.error}
					returnTo={closeTo}
					onCancel={drawer.close}
				/>
			</DrawerContent>
		</Drawer>
	)
}
