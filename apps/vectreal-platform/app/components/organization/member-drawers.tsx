import { Alert, AlertDescription } from '@shared/components/ui/alert'
import { Button } from '@shared/components/ui/button'
import {
	ChoiceList,
	type ChoiceListOption
} from '@shared/components/ui/choice-list'
import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerTitle
} from '@shared/components/ui/drawer'
import { Input } from '@shared/components/ui/input'
import { AlertCircle } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useFetcher } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'

import { useOncePerFetcherResponse } from '../../hooks/use-once-per-fetcher-response'
import { LimitNotice } from '../upgrade/limit-notice'

import type { LimitNoticeData } from '../../lib/domain/billing/upgrade-action'
import type { AssignableRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { OrganizationPerson } from './people-section'

const ROLE_OPTIONS: Record<AssignableRole, ChoiceListOption<AssignableRole>> = {
	member: {
		value: 'member',
		label: 'Member',
		detail: 'Works in every project, and can create projects.'
	},
	admin: {
		value: 'admin',
		label: 'Admin',
		detail: 'Also manages people, API keys and billing.'
	},
	owner: {
		value: 'owner',
		label: 'Owner',
		detail:
			'Everything you can do, including deleting the organization. You stay an owner too.'
	}
}

/** What the organization page's action answers a drawer. */
interface ActionAnswer {
	success?: boolean
	message?: string
	error?: string
	fieldErrors?: Record<string, string>
	notice?: LimitNoticeData | null
}

interface DrawerProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	/** Moves the focus back to the page when the drawer closes. */
	returnFocus: () => void
}

interface MemberFormState {
	submit: (fields: Record<string, string>) => void
	close: () => void
	isBusy: boolean
	answer: ActionAnswer | null | undefined
}

/**
 * Posts one form of the organization page from a drawer. A refusal stays in
 * the drawer, beside what was typed. Success closes it. It stays open until
 * the answer is there, so no refusal goes unseen.
 */
function MemberDrawer({
	open,
	onOpenChange,
	returnFocus,
	children
}: DrawerProps & { children: (form: MemberFormState) => ReactNode }) {
	const fetcher = useFetcher<ActionAnswer>()
	const csrf = useAuthenticityToken()
	const isBusy = fetcher.state !== 'idle'
	const close = () => {
		onOpenChange(false)
		// The next opening starts without this one's refusal.
		fetcher.reset()
	}
	useOncePerFetcherResponse(fetcher, (answer) => {
		if (!answer.success) return
		toast.success(answer.message)
		close()
	})

	return (
		<Drawer
			open={open}
			onOpenChange={(next) => {
				if (!next && !isBusy) close()
			}}
			dismissible={!isBusy}
			direction="right"
			autoFocus
		>
			<DrawerContent
				className="max-w-form-drawer!"
				onCloseAutoFocus={(event) => {
					event.preventDefault()
					returnFocus()
				}}
			>
				{children({
					submit: (fields) =>
						void fetcher.submit({ ...fields, csrf }, { method: 'post' }),
					close,
					isBusy,
					answer: isBusy ? undefined : fetcher.data
				})}
			</DrawerContent>
		</Drawer>
	)
}

interface MemberFormProps {
	title: ReactNode
	description: ReactNode
	form: MemberFormState
	submitLabel: string
	onSubmit: () => void
	children: ReactNode
}

function MemberForm({
	title,
	description,
	form,
	submitLabel,
	onSubmit,
	children
}: MemberFormProps) {
	const { answer, isBusy } = form
	return (
		<form
			noValidate
			className="flex min-h-0 flex-1 flex-col"
			onSubmit={(event) => {
				event.preventDefault()
				onSubmit()
			}}
		>
			<DrawerHeader className="border-b">
				<DrawerTitle className="wrap-anywhere">{title}</DrawerTitle>
				<DrawerDescription className="wrap-anywhere">
					{description}
				</DrawerDescription>
			</DrawerHeader>
			<div className="flex-1 space-y-8 overflow-y-auto p-6">
				{answer?.notice ? (
					<LimitNotice
						{...answer.notice}
						announce
						actionAttempted="member_invite"
					/>
				) : answer?.error && !answer.fieldErrors ? (
					<Alert variant="destructive">
						<AlertCircle className="size-4" />
						<AlertDescription>{answer.error}</AlertDescription>
					</Alert>
				) : null}
				{children}
			</div>
			<DrawerFooter className="flex-col-reverse border-t sm:flex-row sm:justify-end">
				<Button
					type="button"
					variant="outline"
					disabled={isBusy}
					onClick={form.close}
				>
					Cancel
				</Button>
				<Button type="submit" disabled={isBusy}>
					{submitLabel}
				</Button>
			</DrawerFooter>
		</form>
	)
}

function RoleChoice({
	roles,
	value,
	onValueChange
}: {
	roles: readonly AssignableRole[]
	value: AssignableRole
	onValueChange: (role: AssignableRole) => void
}) {
	return (
		<div className="space-y-2">
			<p className="text-sm font-medium">Role</p>
			<ChoiceList
				aria-label="Role"
				options={roles.map((role) => ROLE_OPTIONS[role])}
				value={value}
				onValueChange={onValueChange}
			/>
		</div>
	)
}

interface InviteDrawerProps extends DrawerProps {
	organizationName: string
	canAssignRoles: boolean
}

export function InviteDrawer({
	organizationName,
	canAssignRoles,
	...drawer
}: InviteDrawerProps) {
	return (
		<MemberDrawer {...drawer}>
			{(form) => (
				<InviteForm
					form={form}
					organizationName={organizationName}
					canAssignRoles={canAssignRoles}
				/>
			)}
		</MemberDrawer>
	)
}

/** Its own component, so every opening starts empty. */
function InviteForm({
	organizationName,
	canAssignRoles,
	form
}: Omit<InviteDrawerProps, keyof DrawerProps> & { form: MemberFormState }) {
	const emailId = useId()
	const [email, setEmail] = useState('')
	const [role, setRole] = useState<AssignableRole>('member')
	const emailError = form.answer?.fieldErrors?.email

	return (
		<MemberForm
			title={`Invite to ${organizationName}`}
			description="They need a Vectreal account, and join right away."
			form={form}
			submitLabel="Invite"
			onSubmit={() => form.submit({ intent: 'invite-member', email, role })}
		>
			<div className="space-y-2">
				<label htmlFor={emailId} className="text-sm font-medium">
					Email
				</label>
				<Input
					id={emailId}
					type="email"
					autoComplete="off"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					aria-invalid={Boolean(emailError)}
					aria-describedby={emailError ? `${emailId}-error` : undefined}
				/>
				{emailError ? (
					<p id={`${emailId}-error`} className="text-destructive text-sm">
						{emailError}
					</p>
				) : null}
			</div>
			{canAssignRoles ? (
				<RoleChoice
					roles={['member', 'admin']}
					value={role}
					onValueChange={setRole}
				/>
			) : null}
		</MemberForm>
	)
}

interface RoleDrawerProps extends DrawerProps {
	person: OrganizationPerson
	/** Only an owner makes someone an owner. */
	canMakeOwner: boolean
}

export function RoleDrawer({
	person,
	canMakeOwner,
	...drawer
}: RoleDrawerProps) {
	return (
		<MemberDrawer {...drawer}>
			{(form) => (
				<RoleForm form={form} person={person} canMakeOwner={canMakeOwner} />
			)}
		</MemberDrawer>
	)
}

function RoleForm({
	person,
	canMakeOwner,
	form
}: Omit<RoleDrawerProps, keyof DrawerProps> & { form: MemberFormState }) {
	// The menu offers this for nobody external, whose one step is another.
	const [role, setRole] = useState<AssignableRole>(
		person.membership.role === 'external' ? 'member' : person.membership.role
	)

	return (
		<MemberForm
			title={person.user.name || person.user.email || 'This person'}
			description={person.user.email}
			form={form}
			submitLabel="Save"
			onSubmit={() =>
				form.submit({
					intent: 'update-role',
					targetUserId: person.user.id,
					role
				})
			}
		>
			<RoleChoice
				roles={
					canMakeOwner ? ['member', 'admin', 'owner'] : ['member', 'admin']
				}
				value={role}
				onValueChange={setRole}
			/>
		</MemberForm>
	)
}
