import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@shared/components/ui/button'
import { ChoiceList } from '@shared/components/ui/choice-list'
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
import { AlertCircle, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { data, redirect, Form as RemixForm, useLocation } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'
import { z, ZodError } from 'zod'

import { LimitNotice } from '../../../components/upgrade/limit-notice'
import {
	describeLimitReached,
	describeNoRoom
} from '../../../constants/product-copy'
import { useRouteDrawer } from '../../../hooks/use-route-drawer'
import { loadAuthenticatedSession } from '../../../lib/domain/auth/auth-loader.server'
import {
	getOrgSubscription,
	getQuotaLimit,
	getRecommendedUpgrade
} from '../../../lib/domain/billing/entitlement-service.server'
import { QuotaExceededError } from '../../../lib/domain/billing/quota-exceeded-error'
import {
	noRoomNotice,
	resolveUpgradeAction
} from '../../../lib/domain/billing/upgrade-action.server'
import { buildDashboardCapabilities } from '../../../lib/domain/dashboard/dashboard-capabilities'
import { canPerformDashboardOperation } from '../../../lib/domain/dashboard/dashboard-operations'
import { ProjectPeopleError } from '../../../lib/domain/project/project-people.server'
import {
	countOrganizationProjects,
	createProject
} from '../../../lib/domain/project/project-repository.server'
import {
	PROJECT_VISIBILITIES,
	type ProjectVisibility
} from '../../../lib/domain/project/project-visibility'
import { getUserOrganizations } from '../../../lib/domain/user/user-repository.server'
import { ensureValidCsrfFormData } from '../../../lib/http/csrf.server'
import { reportServerError } from '../../../lib/observability/report-server-error.server'
import { isServerSwitchOn } from '../../../lib/server-switches.server'
import { Route } from './+types/projects-new'

import type { LimitNoticeData } from '../../../lib/domain/billing/upgrade-action'

const projectFormSchema = z.object({
	name: z
		.string()
		.min(1, 'Project name is required')
		.min(3, 'Project name must be at least 3 characters')
		.max(100, 'Project name must be less than 100 characters'),
	organizationId: z.string().min(1, 'Organization is required'),
	access: z.enum(PROJECT_VISIBILITIES).optional()
})

type ProjectFormValues = z.infer<typeof projectFormSchema>

export async function loader({ request }: Route.LoaderArgs) {
	// Authenticate without creating default resources as a side effect.
	const { user } = await loadAuthenticatedSession(request)

	// Fetch organizations for project creation form
	const organizations = await getUserOrganizations(user.id)

	const projectsTotalByOrganization = await countOrganizationProjects(
		organizations.map(({ organization }) => organization.id)
	)

	const quotaEntries = await Promise.all(
		organizations.map(async ({ organization }) => {
			const [quota, subscription] = await Promise.all([
				getQuotaLimit(organization.id, 'projects_total'),
				getOrgSubscription(organization.id)
			])
			return [
				organization.id,
				{
					projectsLimit: quota.limit,
					effectivePlan: quota.effectivePlan,
					plan: subscription.plan,
					upgradeTo: getRecommendedUpgrade(subscription.plan)
				}
			] as const
		})
	)

	const projectQuotaByOrganization = Object.fromEntries(
		quotaEntries.map(([organizationId, quota]) => [
			organizationId,
			{
				projectsTotal: projectsTotalByOrganization.get(organizationId) ?? 0,
				projectsLimit: quota.projectsLimit,
				plan: quota.plan,
				upgradeTo: quota.upgradeTo
			}
		])
	)

	// Compute project creation capabilities
	const projectCreationCapabilities = buildDashboardCapabilities(
		organizations,
		projectQuotaByOrganization
	)

	/*
	  The notice for each organization at its project limit, with its action.
	  Read from the effective plan `getQuotaLimit` resolved, so a canceled Team
	  organization is told what Free includes, which is what refused it.
	*/
	const managesBilling = new Set(
		organizations
			.filter(({ membership }) =>
				canPerformDashboardOperation('billing:manage', membership)
			)
			.map(({ organization }) => organization.id)
	)
	const projectLimitNotices: Record<string, LimitNoticeData> =
		Object.fromEntries(
			await Promise.all(
				quotaEntries
					.filter(
						([organizationId]) =>
							projectCreationCapabilities[organizationId]?.quotaExceeded
					)
					.map(async ([organizationId, quota]) => {
						if (!managesBilling.has(organizationId)) {
							return [
								organizationId,
								await noRoomNotice('projects_total', organizationId)
							] as const
						}
						const upgradeTo = getRecommendedUpgrade(quota.effectivePlan)
						const notice: LimitNoticeData = {
							...describeLimitReached({
								limitKey: 'projects_total',
								limit: quota.projectsLimit,
								plan: quota.effectivePlan,
								upgradeTo
							}),
							upgrade: await resolveUpgradeAction({
								organizationId,
								actorUserId: user.id,
								upgradeTo
							}),
							limitKey: 'projects_total',
							plan: quota.effectivePlan
						}
						return [organizationId, notice] as const
					})
			)
		)

	const loaderData = {
		user,
		organizations,
		projectCreationCapabilities,
		projectLimitNotices,
		canShare: isServerSwitchOn('PROJECT_SHARING_ENABLED')
	}

	return data(loaderData)
}

export async function action({ request }: Route.ActionArgs) {
	const { user } = await loadAuthenticatedSession(request)
	const formData = await request.formData()
	const csrfCheck = await ensureValidCsrfFormData(request, formData)
	if (csrfCheck) {
		return csrfCheck
	}

	const name = formData.get('name') as string
	const organizationId = formData.get('organizationId') as string

	try {
		// Validate input
		const validatedData = projectFormSchema.parse({
			name,
			organizationId,
			// Absent from a page of the release before, which knew only open ones.
			access: formData.get('access') ?? undefined
		})

		// Create project
		const project = await createProject(
			validatedData.organizationId,
			validatedData.name,
			user.id,
			undefined,
			validatedData.access
		)

		// Redirect to the new project
		return redirect(`/dashboard/projects/${project.id}`)
	} catch (error) {
		// Handle Zod validation errors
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
		  Marked, not toasted: the loader runs again after this and draws the
		  limit for the chosen organization, with the way past it.
		*/
		if (error instanceof QuotaExceededError) {
			return data({ error: describeNoRoom('').title, limitReached: true })
		}

		if (error instanceof ProjectPeopleError) {
			return data({ error: error.message })
		}

		// Anything else was written for a log, not for the person saving.
		reportServerError(error, { request })
		return data({ error: 'Failed to create project' })
	}
}

export { DashboardErrorBoundary as ErrorBoundary } from '../../../components/errors'

const ProjectsNewPage = ({ actionData, loaderData }: Route.ComponentProps) => {
	const {
		organizations,
		projectCreationCapabilities,
		projectLimitNotices,
		canShare
	} = loaderData
	const csrfToken = useAuthenticityToken()

	const location = useLocation()
	// Control drawer open state based on route
	const isOpen = location.pathname === '/dashboard/projects/new'

	const drawer = useRouteDrawer({ isOpen, closeTo: '/dashboard/projects' })

	const form = useForm<ProjectFormValues>({
		resolver: zodResolver(projectFormSchema),
		mode: 'onChange',
		reValidateMode: 'onChange',
		defaultValues: {
			name: '',
			organizationId:
				organizations.length === 1
					? organizations[0].organization.id
					: organizations[0]?.organization.id || ''
		}
	})

	// Set server-side validation errors
	useEffect(() => {
		if (actionData && 'fieldErrors' in actionData && actionData.fieldErrors) {
			Object.entries(actionData.fieldErrors).forEach(([field, message]) => {
				form.setError(field as keyof ProjectFormValues, {
					type: 'server',
					message: String(message)
				})
			})
		} else if (
			actionData &&
			'error' in actionData &&
			actionData.error &&
			!('limitReached' in actionData)
		) {
			toast.error(actionData.error)
		}
	}, [actionData, form])

	const handleNameChange = (value: string) => {
		form.clearErrors('name')
		form.setValue('name', value, { shouldValidate: true })
	}

	const [access, setAccess] = useState<ProjectVisibility>('organization')
	const limitReached = Boolean(actionData && 'limitReached' in actionData)

	// Get selected organization ID and check if user can create projects in it
	const selectedOrgId = form.watch('organizationId')
	const canCreateInSelectedOrg =
		selectedOrgId &&
		projectCreationCapabilities[selectedOrgId]?.canCreateProject
	const selectedOrgQuota = selectedOrgId
		? projectCreationCapabilities[selectedOrgId]
		: null
	const quotaExceededCapabilities = Object.values(
		projectCreationCapabilities
	).filter((capability) => capability.quotaExceeded)
	const hasAnyQuotaExceeded = quotaExceededCapabilities.length > 0

	// Check if user has any organization where they can create projects
	const hasAnyCreatePermission = Object.values(
		projectCreationCapabilities
	).some((cap) => cap.canCreateProject)
	const hasAnyRolePermission = organizations.some(({ membership }) =>
		canPerformDashboardOperation('project:create', { role: membership.role })
	)

	// The organization chosen if it is at its limit, otherwise the first that is.
	const limitNotice =
		(selectedOrgId ? projectLimitNotices[selectedOrgId] : undefined) ??
		Object.values(projectLimitNotices)[0] ??
		null

	const organizationsById = Object.fromEntries(
		organizations.map(({ organization }) => [organization.id, organization])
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
					<DrawerTitle>Create New Project</DrawerTitle>
					<DrawerDescription>
						Add a new project to your organization
					</DrawerDescription>
				</DrawerHeader>

				<div className="overflow-y-auto p-6">
					{/* No permission / quota warning */}
					{!hasAnyCreatePermission &&
					hasAnyQuotaExceeded &&
					hasAnyRolePermission &&
					limitNotice ? (
						<LimitNotice
							{...limitNotice}
							announce={limitReached}
							className="mb-6"
							actionAttempted="project_create"
						/>
					) : !hasAnyCreatePermission ? (
						<div className="border-warning-border bg-warning-bg mb-6 flex items-start gap-3 rounded-lg border p-4">
							<AlertCircle className="text-warning mt-0.5 h-5 w-5 shrink-0" />
							<div className="space-y-2">
								<p className="text-warning-foreground font-semibold">
									No permission to create projects
								</p>
								<p className="text-warning-muted-foreground text-sm">
									You don&apos;t have permission to create projects in any of
									your organizations. Contact an organization owner or admin.
								</p>
							</div>
						</div>
					) : null}

					{/* Selected org permission warning */}
					{selectedOrgId &&
					!canCreateInSelectedOrg &&
					hasAnyCreatePermission &&
					selectedOrgQuota?.quotaExceeded &&
					projectLimitNotices[selectedOrgId] ? (
						<LimitNotice
							{...projectLimitNotices[selectedOrgId]}
							announce={limitReached}
							className="mb-6"
							actionAttempted="project_create"
						/>
					) : selectedOrgId &&
					  !canCreateInSelectedOrg &&
					  hasAnyCreatePermission ? (
						<div className="border-warning-border bg-warning-bg mb-6 flex items-start gap-3 rounded-lg border p-4">
							<AlertCircle className="text-warning mt-0.5 h-5 w-5 shrink-0" />
							<div className="space-y-2">
								<p className="text-warning-foreground font-semibold">
									Insufficient permissions
								</p>
								<p className="text-warning-muted-foreground text-sm">
									You don&apos;t have permission to create projects in this
									organization. Please select a different organization.
								</p>
							</div>
						</div>
					) : null}

					{/* Form */}
					<Form {...form}>
						<RemixForm method="post" className="space-y-6">
							<input type="hidden" name="csrf" value={csrfToken} />
							{/* Organization selection */}
							<FormField
								control={form.control}
								name="organizationId"
								render={({ field, fieldState }) => (
									<FormItem>
										<FormLabel>Organization</FormLabel>
										<Select
											onValueChange={(value) => {
												form.clearErrors('organizationId')
												field.onChange(value)
											}}
											defaultValue={field.value}
											name="organizationId"
										>
											<FormControl>
												<SelectTrigger>
													<SelectValue placeholder="Select an organization" />
												</SelectTrigger>
											</FormControl>
											<SelectContent>
												{organizations.length > 0 ? (
													organizations.map(({ organization }) => {
														const capability =
															projectCreationCapabilities[organization.id]
														const label = capability?.quotaExceeded
															? `${organization.name} (quota reached)`
															: organization.name

														return (
															<SelectItem
																key={organization.id}
																value={organization.id}
															>
																{label}
															</SelectItem>
														)
													})
												) : (
													<SelectItem value="__no-creatable-orgs__" disabled>
														No organizations available
													</SelectItem>
												)}
											</SelectContent>
										</Select>
										{fieldState.error ? (
											<FormMessage />
										) : (
											<FormDescription>
												{selectedOrgId && organizationsById[selectedOrgId]
													? `Creating in ${organizationsById[selectedOrgId].name}`
													: 'Choose which organization this project belongs to'}
											</FormDescription>
										)}
									</FormItem>
								)}
							/>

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

							{canShare && canCreateInSelectedOrg ? (
								<div className="space-y-2">
									<p className="text-sm font-medium">Who can open it</p>
									<input type="hidden" name="access" value={access} />
									<ChoiceList
										aria-label="Who can open it"
										options={[
											{
												value: 'organization',
												label: `Everyone in ${organizationsById[selectedOrgId].name}`
											},
											{
												value: 'private',
												label: 'Only people you choose',
												detail: `You, and whoever you add later. The owners and admins of ${organizationsById[selectedOrgId].name} can open it too.`
											}
										]}
										value={access}
										onValueChange={setAccess}
									/>
								</div>
							) : null}

							{/* Action button */}
							<DrawerFooter className="px-0 pt-4 pb-0">
								<Button type="button" variant="outline" onClick={drawer.close}>
									Cancel
								</Button>
								<Button
									type="submit"
									disabled={
										!canCreateInSelectedOrg ||
										!hasAnyCreatePermission ||
										form.formState.isSubmitting ||
										!form.formState.isValid
									}
									className="flex items-center"
									variant="default"
									size="default"
								>
									{form.formState.isSubmitting ? (
										<>
											<LoadingSpinner className="mr-2 size-4" />
											Creating...
										</>
									) : (
										<>
											<Plus className="mr-2 h-4 w-4" />
											Create Project
										</>
									)}
								</Button>
							</DrawerFooter>
						</RemixForm>
					</Form>
				</div>
			</DrawerContent>
		</Drawer>
	)
}

export default ProjectsNewPage
