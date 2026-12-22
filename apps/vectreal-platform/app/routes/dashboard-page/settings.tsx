import { zodResolver } from '@hookform/resolvers/zod'
import { Badge } from '@shared/components/ui/badge'
import { Button } from '@shared/components/ui/button'
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage
} from '@shared/components/ui/form'
import { Input } from '@shared/components/ui/input'
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@shared/components/ui/select'
import { Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import {
	data,
	Form as RemixForm,
	redirect,
	useNavigation,
	useSubmit
} from 'react-router'
import {
	AuthenticityTokenInput,
	useAuthenticityToken
} from 'remix-utils/csrf/react'
import { toast } from 'sonner'
import { z, ZodError } from 'zod'

import { useConsent } from '../../components/consent/consent-context'
import {
	DestructiveAction,
	DestructiveActionButton,
	DetailPanelSection
} from '../../components/layout-components'
import { ConfirmDestructiveDialog } from '../../components/shared/confirm-destructive-dialog'
import { applyTheme } from '../../components/theme'
import { loadAuthenticatedUser } from '../../lib/domain/auth/auth-loader.server'
import { SubscriptionNotCanceledError } from '../../lib/domain/billing/stripe-subscription-sync.server'
import { OrganizationNotDeletedError } from '../../lib/domain/organization/end-organization.server'
import {
	ACCOUNT_DELETION_TOKEN,
	describeOrganizationsWithoutOwner,
	planAccountDeletionConfirmation
} from '../../lib/domain/user/account-deletion-confirmation'
import {
	AccountDeletionRefusedError,
	deleteAccount,
	deleteAccountFiles,
	deleteRecreatedProfile,
	planAccountDeletion
} from '../../lib/domain/user/account-deletion.server'
import { updateUserProfile } from '../../lib/domain/user/user-repository.server'
import { ensureValidCsrfFormData } from '../../lib/http/csrf.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'
import {
	createSupabaseAdminClient,
	createSupabaseClient
} from '../../lib/supabase.server'
import {
	buildThemeSetCookie,
	parseThemeCookieHeader
} from '../../lib/theme/theme-cookie'
import { Route } from './+types/settings'

import type { SettingsLoaderData } from '../../lib/domain/dashboard/dashboard-types'

const profileSettingsSchema = z.object({
	name: z
		.string()
		.min(1, 'Name is required')
		.min(2, 'Name must be at least 2 characters')
		.max(120, 'Name must be less than 120 characters')
})

const preferencesSchema = z.object({
	themeMode: z.enum(['system', 'light', 'dark'])
})

const accountDeletionSchema = z.object({
	confirmationText: z.literal(ACCOUNT_DELETION_TOKEN, {
		error: () => ({
			message: `Type ${ACCOUNT_DELETION_TOKEN} to confirm account deletion.`
		})
	})
})

type ProfileFormValues = z.infer<typeof profileSettingsSchema>

type SettingsActionData = {
	error?: string
	success?: boolean
	message?: string
	intent?: string
	themeMode?: 'system' | 'light' | 'dark'
	fieldErrors?: Record<string, string>
}

type ThemeModeValue = 'system' | 'light' | 'dark'

export async function loader({ request }: Route.LoaderArgs) {
	const { userWithDefaults } = await loadAuthenticatedUser(request)
	const themeMode = parseThemeCookieHeader(request.headers.get('Cookie'))

	const loaderData: SettingsLoaderData = {
		userWithDefaults,
		accountDeletion: await planAccountDeletion(userWithDefaults.user.id),
		themeMode
	}

	return loaderData
}

export async function action({ request }: Route.ActionArgs) {
	const { user: authenticatedUser, userWithDefaults } =
		await loadAuthenticatedUser(request)
	const formData = await request.formData()
	const csrfCheck = await ensureValidCsrfFormData(request, formData)
	if (csrfCheck) {
		return csrfCheck
	}

	const intent = String(formData.get('intent') ?? '')

	try {
		if (intent === 'profile') {
			const validated = profileSettingsSchema.parse({
				name: formData.get('name')
			})

			const updatedUser = await updateUserProfile(userWithDefaults.user.id, {
				name: validated.name
			})

			return {
				success: true,
				intent,
				message: 'Profile updated successfully.',
				user: updatedUser
			}
		}

		if (intent === 'preferences') {
			const validated = preferencesSchema.parse({
				themeMode: formData.get('themeMode')
			})

			return data(
				{
					success: true,
					intent,
					message: 'Preferences saved successfully.',
					themeMode: validated.themeMode
				},
				{ headers: { 'Set-Cookie': buildThemeSetCookie(validated.themeMode) } }
			)
		}

		if (intent === 'delete-account') {
			accountDeletionSchema.parse({
				confirmationText: formData.get('confirmationText')
			})

			const { client } = await createSupabaseClient(request)

			let adminClient: ReturnType<typeof createSupabaseAdminClient>
			let filePaths: string[]
			try {
				// Before anything goes: it throws when it is not configured.
				adminClient = createSupabaseAdminClient()
				filePaths = await deleteAccount(
					userWithDefaults.user.id,
					formData.getAll('endingOrganizationId').map(String)
				)
			} catch (error) {
				// Written for the person, and reported where that is due.
				if (error instanceof AccountDeletionRefusedError) {
					return data({ error: error.message, intent }, { status: 409 })
				}
				if (
					error instanceof SubscriptionNotCanceledError ||
					error instanceof OrganizationNotDeletedError
				) {
					return data({ error: error.message, intent }, { status: 503 })
				}
				reportServerError(error, { request })
				return data(
					{
						error:
							'We could not delete your account, and nothing was removed. Try again in a few minutes.',
						intent
					},
					{ status: 500 }
				)
			}

			/*
			  Right after the data and before the files, which can take a while: a
			  request in another tab creates the profile again for as long as the
			  sign-in works.
			*/
			const deleteAuthError = await adminClient.auth.admin
				.deleteUser(authenticatedUser.id)
				.then(
					// Gone already, when another tab was first.
					({ error }) => (error?.code === 'user_not_found' ? null : error),
					(error: unknown) => error
				)
			if (!deleteAuthError) {
				filePaths.push(
					...(await deleteRecreatedProfile(userWithDefaults.user.id))
				)
			}
			await deleteAccountFiles(filePaths)
			if (deleteAuthError) {
				reportServerError(deleteAuthError, {
					request,
					properties: { userId: authenticatedUser.id }
				})
				return data(
					{
						error:
							'Your account data was deleted, but we could not remove your sign-in. Reload this page and delete your account once more, or contact support.',
						intent
					},
					{ status: 500 }
				)
			}

			try {
				await client.auth.signOut({ scope: 'local' })
			} catch {
				// Continue to redirect even if session cleanup fails.
			}

			return redirect('/sign-up?account_deleted=true')
		}

		return data({ error: 'Unknown settings action.' }, { status: 400 })
	} catch (error) {
		if (error instanceof ZodError) {
			const fieldErrors: Record<string, string> = {}
			error.issues.forEach((err) => {
				if (err.path.length > 0) {
					fieldErrors[err.path[0] as string] = err.message
				}
			})

			return data(
				{
					error: 'Validation failed',
					intent,
					fieldErrors
				},
				{ status: 400 }
			)
		}

		return data(
			{
				error:
					error instanceof Error ? error.message : 'Failed to save settings',
				intent
			},
			{ status: 500 }
		)
	}
}

export { DashboardErrorBoundary as ErrorBoundary } from '../../components/errors'

export default function SettingsPage({
	loaderData,
	actionData
}: Route.ComponentProps) {
	const [deleteModalOpen, setDeleteModalOpen] = useState(false)
	const [themeMode, setThemeMode] = useState(loaderData.themeMode)
	const { accountDeletion } = loaderData
	const { setPreferencesOpen } = useConsent()
	const navigation = useNavigation()

	const handleThemeModeChange = (value: string) => {
		if (value === 'system' || value === 'light' || value === 'dark') {
			setThemeMode(value)
		}
	}
	const csrfToken = useAuthenticityToken()
	const submit = useSubmit()
	const isDeleteSubmitting =
		navigation.state !== 'idle' &&
		navigation.formMethod?.toLowerCase() === 'post' &&
		navigation.formData?.get('intent') === 'delete-account'

	const normalizedActionData = (actionData ?? {}) as SettingsActionData
	const actionError = normalizedActionData.error
	const actionSuccess = Boolean(normalizedActionData.success)
	const actionMessage = normalizedActionData.message
	const actionIntent = normalizedActionData.intent
	const actionThemeMode = normalizedActionData.themeMode as
		ThemeModeValue | undefined
	const fieldErrors = normalizedActionData.fieldErrors

	const profileForm = useForm<ProfileFormValues>({
		resolver: zodResolver(profileSettingsSchema),
		mode: 'onChange',
		defaultValues: {
			name: loaderData.userWithDefaults.user.name
		}
	})

	useEffect(() => {
		if (actionIntent !== 'profile' || !fieldErrors) {
			return
		}

		Object.entries(fieldErrors).forEach(([field, message]) => {
			profileForm.setError(field as keyof ProfileFormValues, {
				type: 'server',
				message: String(message)
			})
		})
	}, [actionIntent, fieldErrors, profileForm])

	useEffect(() => {
		if (!actionIntent) {
			return
		}

		if (actionError) {
			// The deletion dialog stays open and shows its own.
			if (actionIntent !== 'delete-account') toast.error(actionError)
			return
		}

		if (actionSuccess && actionMessage) {
			toast.success(actionMessage)
		}
	}, [actionError, actionIntent, actionMessage, actionSuccess])

	useEffect(() => {
		if (actionIntent === 'preferences' && actionSuccess) {
			if (actionThemeMode) {
				setThemeMode(actionThemeMode)
				applyTheme(actionThemeMode)
			}
		}
	}, [actionIntent, actionSuccess, actionThemeMode])

	return (
		<div className="space-y-8 py-6">
			<ConfirmDestructiveDialog
				open={deleteModalOpen}
				onOpenChange={setDeleteModalOpen}
				plan={planAccountDeletionConfirmation(accountDeletion)}
				blockedReason={
					accountDeletion.needsOwner.length > 0
						? describeOrganizationsWithoutOwner(accountDeletion.needsOwner)
						: null
				}
				isPending={isDeleteSubmitting}
				errorMessage={
					actionIntent === 'delete-account' ? (actionError ?? null) : null
				}
				onConfirm={(typedText) => {
					const body = new FormData()
					body.set('intent', 'delete-account')
					body.set('confirmationText', typedText ?? '')
					body.set('csrf', csrfToken)
					for (const { id } of accountDeletion.ends) {
						body.append('endingOrganizationId', id)
					}
					submit(body, { method: 'post' })
				}}
			/>

			<DetailPanelSection
				surface="raised"
				headingLevel="h2"
				title="User profile"
				description="Manage your account identity details."
			>
				<Form {...profileForm}>
					<RemixForm method="post" className="space-y-4">
						<AuthenticityTokenInput />
						<input type="hidden" name="intent" value="profile" />

						<FormField
							control={profileForm.control}
							name="name"
							render={({ field }) => (
								<FormItem>
									<FormLabel>Display name</FormLabel>
									<FormControl>
										<Input {...field} name="name" placeholder="Jane Doe" />
									</FormControl>
									<FormMessage />
								</FormItem>
							)}
						/>

						<FormItem>
							<FormLabel>Email</FormLabel>
							<FormControl>
								<Input
									value={loaderData.userWithDefaults.user.email}
									readOnly
									disabled
								/>
							</FormControl>
						</FormItem>

						<Button type="submit" className="w-full sm:w-auto">
							<Save className="mr-2 h-4 w-4" />
							Save profile
						</Button>
					</RemixForm>
				</Form>
			</DetailPanelSection>

			<DetailPanelSection
				surface="raised"
				headingLevel="h2"
				title="Preferences"
				description="Set your dashboard and visual preferences."
			>
				<RemixForm method="post" className="space-y-4">
					<AuthenticityTokenInput />
					<input type="hidden" name="intent" value="preferences" />
					<input type="hidden" name="themeMode" value={themeMode} />

					<div className="space-y-2">
						<label className="text-sm font-medium">Theme</label>
						<Select value={themeMode} onValueChange={handleThemeModeChange}>
							<SelectTrigger>
								<SelectValue placeholder="Select theme" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="system">System</SelectItem>
								<SelectItem value="light">Light</SelectItem>
								<SelectItem value="dark">Dark</SelectItem>
							</SelectContent>
						</Select>
					</div>

					<Button type="submit" variant="outline" className="w-full sm:w-auto">
						Save preferences
					</Button>
				</RemixForm>
				<div className="text-muted-foreground flex justify-between text-xs">
					<span>Theme is persisted with a secure cookie.</span>
					<Badge variant="secondary">Personal</Badge>
				</div>
			</DetailPanelSection>

			<DetailPanelSection
				surface="raised"
				headingLevel="h2"
				title="Privacy &amp; cookies"
				description="Review and update your cookie and tracking preferences."
			>
				<Button
					type="button"
					variant="outline"
					onClick={() => setPreferencesOpen(true)}
				>
					Manage cookie preferences
				</Button>
				<div className="text-muted-foreground flex justify-between text-xs">
					<span>Changes apply immediately across all sessions.</span>
					<Badge variant="secondary">Personal</Badge>
				</div>
			</DetailPanelSection>

			<DetailPanelSection surface="raised">
				<DestructiveAction description="Permanently delete your account and the organizations only you belong to.">
					<DestructiveActionButton
						disabled={isDeleteSubmitting}
						onClick={() => setDeleteModalOpen(true)}
					>
						Delete account
					</DestructiveActionButton>
				</DestructiveAction>
			</DetailPanelSection>
		</div>
	)
}
