import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@shared/components/ui/button'
import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerTitle
} from '@shared/components/ui/drawer'
import {
	Form,
	FormControl,
	FormDescription,
	FormField,
	FormItem,
	FormLabel,
	FormMessage
} from '@shared/components/ui/form'
import { Input } from '@shared/components/ui/input'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { Textarea } from '@shared/components/ui/textarea'
import { Toggle } from '@shared/components/ui/toggle'
import { Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import {
	data,
	redirect,
	Form as RemixForm,
	useLocation,
	useNavigate
} from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'
import { z, ZodError } from 'zod'

import {
	isListScopedProjectEditPath,
	isProjectEditPath
} from '../../../components/dashboard/utils'
import {
	DestructiveAction,
	DestructiveActionButton
} from '../../../components/layout-components'
import { ConfirmDestructiveDialog } from '../../../components/shared/confirm-destructive-dialog'
import { useDashboardMutations } from '../../../hooks/use-dashboard-mutations'
import { useRouteDrawer } from '../../../hooks/use-route-drawer'
import { loadAuthenticatedUser } from '../../../lib/domain/auth/auth-loader.server'
import {
	planDeleteConfirmation,
	toProjectRef
} from '../../../lib/domain/dashboard/dashboard-confirmation'
import {
	canPerformDashboardOperation,
	DashboardPermissionError,
	describeDashboardOperationRequirement
} from '../../../lib/domain/dashboard/dashboard-operations'
import { resolveProjectMembership } from '../../../lib/domain/dashboard/dashboard-permissions.server'
import {
	isEmbedRestricted,
	validateAllowedDomainInput
} from '../../../lib/domain/embed/embed-domain-policy'
import {
	getProject,
	updateProject
} from '../../../lib/domain/project/project-repository.server'
import { getUserOrganizations } from '../../../lib/domain/user/user-repository.server'
import { ensureValidCsrfFormData } from '../../../lib/http/csrf.server'
import { reportServerError } from '../../../lib/observability/report-server-error.server'
import { Route } from './+types/projects-edit'

const projectEditSchema = z.object({
	name: z
		.string()
		.min(1, 'Project name is required')
		.min(3, 'Project name must be at least 3 characters')
		.max(100, 'Project name must be less than 100 characters'),
	allowedEmbedDomains: z.string().optional(),
	embedRestricted: z.boolean()
})

/** What the switch asks of the list, said where the list is. */
const RESTRICTED_NEEDS_A_SITE =
	'Add at least one site, or turn off Only show on my sites.'

type ProjectEditFormValues = z.infer<typeof projectEditSchema>

export async function loader({ request, params }: Route.LoaderArgs) {
	const { projectId } = params

	if (!projectId) {
		throw new Response('Project ID is required', { status: 400 })
	}

	const { user } = await loadAuthenticatedUser(request)

	const [project, membership, organizations] = await Promise.all([
		getProject(projectId, user.id),
		resolveProjectMembership(projectId, user.id),
		getUserOrganizations(user.id)
	])

	if (!project || !membership) {
		throw new Response('Project not found', { status: 404 })
	}

	if (!canPerformDashboardOperation('project:update', membership)) {
		throw new Response(
			describeDashboardOperationRequirement('project:update'),
			{
				status: 403
			}
		)
	}

	return data({
		project,
		organizations,
		canChooseSites: canPerformDashboardOperation(
			'project-embed-domains:update',
			membership
		),
		canDelete: canPerformDashboardOperation('project:delete', membership)
	})
}

/**
 * Where to send the user after a successful save.
 *
 * The value is client-supplied, so it is matched against the two shapes this
 * drawer actually issues rather than prefix-tested - `/dashboard/projects` is a
 * prefix of `/dashboard/projects.evil.example`, and a prefix test would also let
 * a protocol-relative `//host` through.
 *
 * The query string is preserved but never inspected: the list keeps its view,
 * search, sort and page there, and dropping it returned the user to a default
 * grid instead of the table they were reading.
 */
function resolveReturnTo(raw: FormDataEntryValue | null, projectId: string) {
	const fallback = `/dashboard/projects/${projectId}`
	if (typeof raw !== 'string') {
		return fallback
	}

	// A CR or LF in a Location header is header injection, so refuse outright
	// rather than trying to sanitize it.
	if (/[\u0000-\u001f\u007f]/.test(raw)) {
		return fallback
	}

	const queryIndex = raw.indexOf('?')
	const pathname = queryIndex === -1 ? raw : raw.slice(0, queryIndex)
	const search = queryIndex === -1 ? '' : raw.slice(queryIndex)

	if (pathname !== '/dashboard/projects' && pathname !== fallback) {
		return fallback
	}

	return `${pathname}${search}`
}

export async function action({ request, params }: Route.ActionArgs) {
	const { projectId } = params

	if (!projectId) {
		throw new Response('Project ID is required', { status: 400 })
	}

	const { user } = await loadAuthenticatedUser(request)
	const formData = await request.formData()
	const csrfCheck = await ensureValidCsrfFormData(request, formData)
	if (csrfCheck) {
		return csrfCheck
	}

	const name = formData.get('name') as string
	/*
	  Only somebody who may choose the sites is shown them, so a form without
	  the list leaves the sites as they are.
	*/
	const allowedEmbedDomainsRaw = formData.get('allowedEmbedDomains') as
		string | null
	/*
	  Absent from a form an older page posts during a deploy. That page means
	  what the list always meant, listing sites is the lock, so absent saves
	  null, which reads the restriction from the list again. Reading it as off
	  would open a locked project.
	*/
	const embedRestrictedRaw = formData.get('embedRestricted')
	const embedRestricted =
		embedRestrictedRaw === null ? null : embedRestrictedRaw === 'on'

	try {
		const validatedData = projectEditSchema.pick({ name: true }).parse({ name })
		if (allowedEmbedDomainsRaw === null) {
			await updateProject(projectId, { name: validatedData.name }, user.id)
			return redirect(resolveReturnTo(formData.get('returnTo'), projectId))
		}
		const domainValidation = validateAllowedDomainInput(allowedEmbedDomainsRaw)

		/*
		  With the switch off, the list is hidden and applies to nothing, so a
		  list that no longer validates must not block the save: its error
		  would land on a field the owner cannot see. It is kept as stored.
		*/
		if (!domainValidation.ok && embedRestricted !== false) {
			return data({
				error: 'Validation failed',
				fieldErrors: {
					allowedEmbedDomains: domainValidation.message
				}
			})
		}
		// Restricted with no site would show the embed nowhere but Vectreal.
		if (
			embedRestricted === true &&
			domainValidation.ok &&
			domainValidation.patterns.length === 0
		) {
			return data({
				error: 'Validation failed',
				fieldErrors: { allowedEmbedDomains: RESTRICTED_NEEDS_A_SITE }
			})
		}

		await updateProject(
			projectId,
			{
				name: validatedData.name,
				...(domainValidation.ok
					? {
							allowedEmbedDomains:
								domainValidation.patterns.length > 0
									? domainValidation.patterns.join('\n')
									: null
						}
					: {}),
				embedRestricted
			},
			user.id
		)

		return redirect(resolveReturnTo(formData.get('returnTo'), projectId))
	} catch (error) {
		if (error instanceof ZodError) {
			const fieldErrors: Record<string, string> = {}
			error.issues.forEach((err) => {
				if (err.path.length > 0) {
					const field = err.path[0] as string
					fieldErrors[field] = err.message
				}
			})

			return data({
				error: 'Validation failed',
				fieldErrors
			})
		}

		/*
		  Returned, so every loader on the page runs again: this one refuses in
		  the page's place, and the page drops what the role no longer allows.
		*/
		if (error instanceof DashboardPermissionError) {
			return data({ refused: true })
		}

		// Anything else was written for a log, not for the person saving.
		reportServerError(error, { request })
		return data({ error: 'Failed to update project' })
	}
}

/*
  No boundary of its own. This is a drawer over a page, so an error caught here
  would be drawn below that page's content, a refusal under an invitation to
  upload. The page's boundary takes its place instead.
*/

const ProjectsEditPage = ({ actionData, loaderData }: Route.ComponentProps) => {
	const { project, organizations, canChooseSites, canDelete } = loaderData
	const csrfToken = useAuthenticityToken()
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

	const deletePlan = useMemo(
		() =>
			planDeleteConfirmation([
				toProjectRef({ id: project.id, name: project.name })
			]),
		[project.id, project.name]
	)

	const deleteMutation = useDashboardMutations({
		onSuccess: () => {
			navigate('/dashboard/projects', { replace: true })
		}
	})

	const location = useLocation()
	const navigate = useNavigate()

	const isOpen = isProjectEditPath(location.pathname, project.id)

	/*
	  Closing returns you to wherever you opened the drawer from. Opened from a
	  card, that is the list; opened from the project header, the project. It used
	  to always navigate to the project, so editing from the list quietly moved
	  you into it.

	  The search string travels with it. The list keeps its view, search, sort and
	  page in URL params, so dropping the query returned you to a default grid
	  rather than the table you were reading.
	*/
	const closeTo = isListScopedProjectEditPath(location.pathname)
		? `/dashboard/projects${location.search}`
		: `/dashboard/projects/${project.id}`

	const drawer = useRouteDrawer({ isOpen, closeTo })

	const form = useForm<ProjectEditFormValues>({
		resolver: zodResolver(projectEditSchema),
		mode: 'onChange',
		reValidateMode: 'onChange',
		defaultValues: {
			name: project.name,
			allowedEmbedDomains: project.allowedEmbedDomains ?? '',
			embedRestricted: isEmbedRestricted(project)
		}
	})
	const restricted = form.watch('embedRestricted')

	useEffect(() => {
		if (actionData && 'fieldErrors' in actionData && actionData.fieldErrors) {
			Object.entries(actionData.fieldErrors).forEach(([field, message]) => {
				form.setError(field as keyof ProjectEditFormValues, {
					type: 'server',
					message: String(message)
				})
			})
		} else if (actionData && 'error' in actionData && actionData.error) {
			toast.error(actionData.error)
		}
	}, [actionData, form])

	const handleNameChange = (value: string) => {
		form.clearErrors('name')
		form.setValue('name', value, { shouldValidate: true })
	}

	const projectOrg = organizations.find(
		({ organization }) => organization.id === project.organizationId
	)

	return (
		<Drawer
			open={drawer.open}
			onOpenChange={drawer.onOpenChange}
			onAnimationEnd={drawer.onAnimationEnd}
			direction="right"
		>
			<DrawerContent className="max-w-form-drawer!">
				<DrawerHeader className="border-b">
					<DrawerTitle>Edit Project</DrawerTitle>
					<DrawerDescription>
						Update the details for {project.name}
					</DrawerDescription>
				</DrawerHeader>

				<div className="overflow-y-auto p-6">
					<Form {...form}>
						<RemixForm method="post" className="space-y-6">
							<input type="hidden" name="csrf" value={csrfToken} />
							<input type="hidden" name="returnTo" value={closeTo} />
							{/* Organization (read-only) */}
							<FormItem>
								<FormLabel>Organization</FormLabel>
								<Select
									disabled
									value={project.organizationId}
									name="organizationId"
								>
									<FormControl>
										<SelectTrigger>
											<SelectValue>
												{projectOrg?.organization.name ??
													project.organizationId}
											</SelectValue>
										</SelectTrigger>
									</FormControl>
									<SelectContent>
										<SelectItem value={project.organizationId}>
											{projectOrg?.organization.name ?? project.organizationId}
										</SelectItem>
									</SelectContent>
								</Select>
								<FormDescription>
									Organization cannot be changed after creation
								</FormDescription>
							</FormItem>

							{/* Project name */}
							<FormField
								control={form.control}
								name="name"
								render={({ field, fieldState }) => (
									<FormItem>
										<FormLabel>Project Name</FormLabel>
										<FormControl>
											<Input
												{...field}
												name="name"
												onChange={(e) => handleNameChange(e.target.value)}
												placeholder="My Project"
											/>
										</FormControl>
										{fieldState.error ? (
											<FormMessage />
										) : (
											<FormDescription>
												A descriptive name for your project
											</FormDescription>
										)}
									</FormItem>
								)}
							/>

							{/*
							  Only a clear no hides them. A server of the release before
							  sends nothing here, and saves a form without them as no sites.
							*/}
							{canChooseSites !== false ? (
								<>
									<FormField
										control={form.control}
										name="embedRestricted"
										render={({ field }) => (
											<FormItem>
												<input
													type="hidden"
													name="embedRestricted"
													value={field.value ? 'on' : 'off'}
												/>
												<Toggle
													checked={field.value}
													onCheckedChange={(on) => {
														form.clearErrors('allowedEmbedDomains')
														field.onChange(on)
													}}
													label="Only show on my sites"
													description="Off, the embed shows on any site. On, it only shows on the sites you list. Some places, like Notion and some site builders, don't say which site they're on, so the embed won't show there while this is on."
												/>
											</FormItem>
										)}
									/>

									{/*
							  Hidden rather than unmounted while the switch is off, so the
							  list is still submitted and turning the switch back on finds
							  it as it was. A class, not the `hidden` attribute, which the
							  item's own `grid` would override.
							*/}
									<FormField
										control={form.control}
										name="allowedEmbedDomains"
										render={({ field, fieldState }) => (
											<FormItem className={restricted ? undefined : 'hidden'}>
												<FormLabel>Allowed embed domains</FormLabel>
												<FormControl>
													<Textarea
														{...field}
														name="allowedEmbedDomains"
														onChange={(e) => {
															form.clearErrors('allowedEmbedDomains')
															field.onChange(e)
														}}
														placeholder={'example.com\n*.example.com'}
														className="min-h-28 font-mono"
													/>
												</FormControl>
												{fieldState.error ? (
													<FormMessage />
												) : (
													<FormDescription>
														One site per line: an exact host (example.com) or
														every subdomain of one (*.example.com).
													</FormDescription>
												)}
											</FormItem>
										)}
									/>
								</>
							) : null}

							{/* Action buttons */}
							<DrawerFooter className="px-0 pt-4 pb-0">
								<Button type="button" variant="outline" onClick={drawer.close}>
									Cancel
								</Button>
								<Button
									type="submit"
									disabled={
										form.formState.isSubmitting || !form.formState.isValid
									}
									className="flex items-center"
									variant="default"
									size="default"
								>
									{form.formState.isSubmitting ? (
										<>
											<LoadingSpinner className="mr-2 size-4" />
											Saving...
										</>
									) : (
										<>
											<Save className="mr-2 h-4 w-4" />
											Save Changes
										</>
									)}
								</Button>
							</DrawerFooter>
						</RemixForm>
					</Form>

					{/*
					  Outside the form on purpose: a nested <button> submits its form,
					  so a delete button inside would save the project on the way to
					  destroying it.
					*/}
					<DestructiveAction
						className="mt-8"
						description="Deleting this project removes every scene, folder and published embed inside it."
						note={
							!canDelete
								? describeDashboardOperationRequirement('project:delete')
								: undefined
						}
					>
						<DestructiveActionButton
							disabled={!canDelete}
							onClick={() => setDeleteDialogOpen(true)}
						>
							Delete project
						</DestructiveActionButton>
					</DestructiveAction>

					<ConfirmDestructiveDialog
						open={deleteDialogOpen}
						onOpenChange={(open) => {
							if (!open && deleteMutation.state !== 'idle') {
								return
							}
							setDeleteDialogOpen(open)
						}}
						plan={deletePlan}
						isPending={deleteMutation.state !== 'idle'}
						errorMessage={deleteMutation.lastError}
						onConfirm={(confirmationText) => {
							deleteMutation.submit({
								verb: 'delete',
								targets: [{ type: 'project', id: project.id }],
								confirmationText
							})
						}}
					/>
				</div>
			</DrawerContent>
		</Drawer>
	)
}

export default ProjectsEditPage
