import { Alert, AlertDescription } from '@shared/components/ui/alert'
import { Button } from '@shared/components/ui/button'
import { ChoiceList } from '@shared/components/ui/choice-list'
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList
} from '@shared/components/ui/command'
import { DrawerFooter } from '@shared/components/ui/drawer'
import {
	Popover,
	PopoverContent,
	PopoverTrigger
} from '@shared/components/ui/popover'
import { AlertCircle, ChevronsUpDown, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Form, useNavigation } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'

import { RowList, RowListItem } from '../layout-components'

import type { MembershipRole } from '../../lib/domain/dashboard/dashboard-operations'
import type { ProjectVisibility } from '../../lib/domain/project/project-visibility'

interface Person {
	id: string
	name: string
	email: string
	role: MembershipRole
	isAdded: boolean
	/** Made the project, and is a member: put on it when it becomes private. */
	isCreator: boolean
}

export interface ProjectPeopleFormProps {
	project: { id: string; name: string; access: ProjectVisibility }
	organization: { name: string }
	viewer: { id: string; role: MembershipRole }
	/** Whether projects can be made private and people added. */
	canShare: boolean
	alwaysOpen: Array<{ id: string; name: string; role: MembershipRole }>
	/** Everybody else who is on the project or could be. */
	people: Person[]
	error?: string
	returnTo: string
	onCancel: () => void
}

const ROLE_LABELS: Record<MembershipRole, string> = {
	owner: 'Owner',
	admin: 'Admin',
	member: 'Member',
	external: 'External'
}

/** "A", "A and B", "A, B and C", "A, B and 2 others". */
function listNames(names: string[]): string {
	const listed =
		names.length <= 3
			? names
			: [...names.slice(0, 2), `${names.length - 2} others`]
	return listed.length < 2
		? listed.join('')
		: `${listed.slice(0, -1).join(', ')} and ${listed[listed.length - 1]}`
}

/**
 * Who can open a project. Sends what was changed, never the whole list.
 *
 * A refusal loads the project again. If somebody else changed it meanwhile, the
 * form starts anew from that, or the next save would undo their change.
 */
export function ProjectPeopleForm(props: ProjectPeopleFormProps) {
	const { project, viewer, canShare, people } = props
	return (
		<PeopleForm
			key={JSON.stringify([project.access, viewer.role, canShare, people])}
			{...props}
		/>
	)
}

function PeopleForm({
	project,
	organization,
	viewer,
	canShare,
	alwaysOpen,
	people,
	error,
	returnTo,
	onCancel
}: ProjectPeopleFormProps) {
	const csrf = useAuthenticityToken()
	const isBusy = useNavigation().state !== 'idle'
	const pickerId = useId()
	const pickerRef = useRef<HTMLButtonElement>(null)
	const headingRef = useRef<HTMLParagraphElement>(null)
	const [isPicking, setIsPicking] = useState(false)
	const [access, setAccess] = useState(project.access)
	/** Who is to be on it or not, where that differs from what is saved. */
	const [edits, setEdits] = useState<ReadonlyMap<string, boolean>>(new Map())

	const becomesPrivate = access === 'private' && project.access !== 'private'
	const isOnUnlessEdited = (person: Person) =>
		person.isAdded ||
		// The server adds these two itself.
		(becomesPrivate && (person.isCreator || person.id === viewer.id))
	const isOn = (person: Person) =>
		edits.get(person.id) ?? isOnUnlessEdited(person)

	// Members open a shared project anyway, so there only external people count.
	const counted = people.filter(
		(person) => access === 'private' || person.role === 'external'
	)
	const shown = counted.filter(isOn)
	const addable = counted.filter((person) => !isOn(person))
	const losing = becomesPrivate
		? addable.filter((person) => person.role === 'member')
		: []

	const added = shown.filter((person) => !isOnUnlessEdited(person))
	const removed = addable.filter(isOnUnlessEdited)
	const hasChanges =
		access !== project.access || added.length > 0 || removed.length > 0

	// The button pressed is gone afterwards, and focus would go with it.
	const movesFocus = useRef(false)
	useEffect(() => {
		if (!movesFocus.current) return
		movesFocus.current = false
		;(pickerRef.current ?? headingRef.current)?.focus()
	})
	const toggle = (person: Person) => {
		movesFocus.current = true
		const next = new Map(edits)
		// Back to how it was is no change.
		if (edits.has(person.id)) next.delete(person.id)
		else next.set(person.id, !isOn(person))
		setEdits(next)
	}

	return (
		<Form method="post" className="flex min-h-0 flex-1 flex-col">
			<input type="hidden" name="csrf" value={csrf} />
			<input type="hidden" name="returnTo" value={returnTo} />
			{access !== project.access ? (
				<input type="hidden" name="access" value={access} />
			) : null}
			{added.map(({ id }) => (
				<input key={id} type="hidden" name="add" value={id} />
			))}
			{removed.map(({ id }) => (
				<input key={id} type="hidden" name="remove" value={id} />
			))}

			<div className="flex-1 space-y-8 overflow-y-auto p-6">
				{error ? (
					<Alert variant="destructive">
						<AlertCircle className="size-4" />
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				) : null}

				{canShare || project.access === 'private' ? (
					<div className="space-y-2">
						<p className="text-sm font-medium">Who can open it</p>
						<ChoiceList
							aria-label="Who can open it"
							options={[
								{
									value: 'organization',
									label: `Everyone in ${organization.name}`
								},
								{
									value: 'private',
									label: 'Only people you choose',
									detail: [
										'Owners and admins can always open it.',
										losing.length > 0 &&
											`${listNames(losing.map(({ name }) => name))} ${
												losing.length === 1 ? 'loses' : 'lose'
											} access when you save.`
									]
										.filter(Boolean)
										.join(' ')
								}
							]}
							value={access}
							onValueChange={setAccess}
						/>
					</div>
				) : null}

				{canShare && addable.length > 0 ? (
					<div className="space-y-2">
						<label htmlFor={pickerId} className="block text-sm font-medium">
							Add people
						</label>
						<Popover open={isPicking} onOpenChange={setIsPicking}>
							<PopoverTrigger asChild>
								<Button
									ref={pickerRef}
									id={pickerId}
									type="button"
									variant="outline"
									role="combobox"
									aria-expanded={isPicking}
									className="text-muted-foreground w-full justify-between font-normal"
								>
									Name or email address
									<ChevronsUpDown aria-hidden className="size-4 opacity-50" />
								</Button>
							</PopoverTrigger>
							<PopoverContent
								align="start"
								className="w-(--radix-popover-trigger-width) p-0"
							>
								<Command>
									<CommandInput placeholder="Name or email address" />
									<CommandList>
										<CommandEmpty>
											Nobody in {organization.name} matches.
										</CommandEmpty>
										<CommandGroup>
											{addable.map((person) => (
												<CommandItem
													key={person.id}
													value={`${person.name} ${person.email} ${person.id}`}
													onSelect={() => {
														toggle(person)
														setIsPicking(false)
													}}
												>
													<span className="min-w-0 flex-1">
														<span className="block truncate font-medium">
															{person.name}
														</span>
														<span className="text-muted-foreground block truncate text-xs">
															{person.email}
														</span>
													</span>
													<span className="text-muted-foreground text-xs">
														{ROLE_LABELS[person.role]}
													</span>
												</CommandItem>
											))}
										</CommandGroup>
									</CommandList>
								</Command>
							</PopoverContent>
						</Popover>
					</div>
				) : null}

				<div className="space-y-2">
					<p
						ref={headingRef}
						tabIndex={-1}
						className="text-sm font-medium outline-none"
					>
						People
					</p>
					{shown.length > 0 ? (
						<RowList>
							{shown.map((person) => (
								<RowListItem
									key={person.id}
									title={
										<>
											{person.name}
											{person.id === viewer.id ? (
												<span className="text-muted-foreground font-normal">
													{' '}
													(you)
												</span>
											) : null}
										</>
									}
									detail={person.email}
									aside={ROLE_LABELS[person.role]}
									menu={
										person.id === viewer.id ? null : (
											<Button
												type="button"
												variant="ghost"
												size="icon"
												className="tap-target relative -mr-2"
												aria-label={`Take ${person.name} off`}
												onClick={() => toggle(person)}
											>
												<X aria-hidden className="size-4" />
											</Button>
										)
									}
								/>
							))}
						</RowList>
					) : null}
					<p className="text-muted-foreground text-xs">
						{listNames(
							alwaysOpen.map(
								({ name, role }) =>
									`${name} (${ROLE_LABELS[role].toLowerCase()})`
							)
						)}{' '}
						can always open it.
					</p>
				</div>
			</div>

			<DrawerFooter className="flex-col-reverse border-t sm:flex-row sm:justify-end">
				<Button
					type="button"
					variant="outline"
					disabled={isBusy}
					onClick={onCancel}
				>
					Cancel
				</Button>
				<Button type="submit" disabled={isBusy || !hasChanges}>
					Save
				</Button>
			</DrawerFooter>
		</Form>
	)
}
