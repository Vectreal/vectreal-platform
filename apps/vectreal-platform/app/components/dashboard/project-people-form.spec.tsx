// @vitest-environment jsdom
/**
 * The form about who can open a project: what it says before saving, and that
 * it posts what changed and nothing else.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import {
	ProjectPeopleForm,
	type ProjectPeopleFormProps
} from './project-people-form'

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}
Element.prototype.scrollIntoView ??= () => undefined

type Person = ProjectPeopleFormProps['people'][number]
const person = (name: string, more: Partial<Person> = {}): Person => ({
	id: name.toLowerCase(),
	name,
	email: `${name.toLowerCase()}@test.example`,
	role: 'member',
	isAdded: false,
	isCreator: false,
	...more
})

function show(props: Partial<ProjectPeopleFormProps> = {}) {
	const posted: Record<string, string[]>[] = []
	let refresh!: (next: Partial<ProjectPeopleFormProps>) => void
	const Drawer = () => {
		const [current, setCurrent] = useState(props)
		refresh = setCurrent
		return (
			<ProjectPeopleForm
				project={{ id: 'p', name: 'Chairs', access: 'organization' }}
				organization={{ name: 'Nordform' }}
				viewer={{ id: 'lena', role: 'owner' }}
				canShare
				alwaysOpen={[
					{
						id: 'lena',
						name: 'Lena',
						email: 'lena@test.example',
						role: 'owner'
					},
					{
						id: 'jonas',
						name: 'Jonas',
						email: 'jonas@test.example',
						role: 'admin'
					}
				]}
				people={[
					person('Aylin'),
					person('Mia', { isCreator: true }),
					person('Kranz', { role: 'external' })
				]}
				returnTo="/dashboard/projects/p"
				onCancel={() => undefined}
				{...current}
			/>
		)
	}
	render(
		<RouterProvider
			router={createMemoryRouter([
				{
					path: '/',
					element: <Drawer />,
					action: async ({ request }) => {
						const form = await request.formData()
						posted.push(
							Object.fromEntries(
								['access', 'add', 'remove', 'invite', 'withdraw']
									.map((key) => [key, form.getAll(key) as string[]] as const)
									.filter(
										([key, values]) =>
											values.length > 0 || !['invite', 'withdraw'].includes(key)
									)
							)
						)
						return null
					}
				}
			])}
		/>
	)
	return Object.assign(posted, {
		refresh: (next: Partial<ProjectPeopleFormProps>) => act(() => refresh(next))
	})
}

const press = (name: string | RegExp) =>
	fireEvent.click(screen.getByRole('button', { name }))
const makePrivate = () => press('Only people you choose')
const isOn = (name: string) =>
	screen.queryByRole('button', { name: `Take ${name} off` }) !== null
const save = async () => {
	await act(async () => press('Save'))
}
const add = async (name: string) => {
	fireEvent.click(screen.getByRole('combobox', { name: 'Add people' }))
	fireEvent.click(await screen.findByRole('option', { name: new RegExp(name) }))
}

describe('making a project private', () => {
	it('names who loses access, and keeps its creator', async () => {
		const posted = show()
		expect(
			screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')
		).toBe(true)
		makePrivate()

		expect(screen.getByText(/Aylin loses access when you save\./)).toBeTruthy()
		expect([isOn('Mia'), isOn('Aylin'), isOn('Kranz')]).toEqual([
			true,
			false,
			false
		])
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		// The server adds the creator, unless somebody took them off meanwhile.
		expect(posted[0]).toEqual({ access: ['private'], add: [], remove: [] })
	})

	it('says so when its creator is left out', async () => {
		const posted = show()
		makePrivate()
		press('Take Mia off')

		expect(
			screen.getByText(/Aylin and Mia lose access when you save\./)
		).toBeTruthy()
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({
			access: ['private'],
			add: [],
			remove: ['mia']
		})
	})

	it('drops a choice that no longer counts', async () => {
		const posted = show()
		makePrivate()
		await add('Aylin')
		expect(isOn('Aylin')).toBe(true)
		press('Take Mia off')
		press('Everyone in Nordform')
		// Members open it anyway, so none is listed or sent.
		expect(isOn('Aylin')).toBe(false)
		await add('Kranz')
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({ access: [], add: ['kranz'], remove: [] })
	})
})

describe('after a refusal', () => {
	const people = [
		person('Aylin'),
		person('Mia', { isCreator: true }),
		person('Kranz', { role: 'external' })
	]

	it('keeps the choices while the project is as it was', async () => {
		const posted = show({ people })
		await add('Kranz')
		posted.refresh({ error: 'Refused', people: structuredClone(people) })
		expect(screen.getByText('Refused')).toBeTruthy()
		expect(isOn('Kranz')).toBe(true)
	})

	it('starts anew from what somebody else changed, and undoes none of it', async () => {
		const posted = show({ people })
		makePrivate()
		press('Take Mia off')
		press('Everyone in Nordform')
		await add('Kranz')
		posted.refresh({
			error: 'Refused',
			project: { id: 'p', name: 'Chairs', access: 'private' },
			people: people.map((one) => ({ ...one, isAdded: one.role === 'member' }))
		})
		expect([isOn('Aylin'), isOn('Mia'), isOn('Kranz')]).toEqual([
			true,
			true,
			false
		])
		press('Take Aylin off')
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({ access: [], add: [], remove: ['aylin'] })
	})
})

it.each([
	[['A', 'B'], 'A and B lose access when you save.'],
	[['A', 'B', 'C'], 'A, B and C lose access when you save.'],
	[['A', 'B', 'C', 'D', 'E'], 'A, B and 3 others lose access when you save.']
])('says who of %j loses access', (names, sentence) => {
	show({ people: names.map((name) => person(name)) })
	makePrivate()
	expect(screen.getByText(new RegExp(sentence))).toBeTruthy()
})

describe('a private project', () => {
	const props: Partial<ProjectPeopleFormProps> = {
		project: { id: 'p', name: 'Chairs', access: 'private' },
		viewer: { id: 'mia', role: 'member' },
		people: [
			person('Aylin', { isAdded: true }),
			person('Mia', { isAdded: true, isCreator: true })
		]
	}

	it('sends who was taken off, and does not offer to take off yourself', async () => {
		const posted = show(props)
		expect(isOn('Mia')).toBe(false)
		expect(screen.getByText('(you)')).toBeTruthy()
		press('Take Aylin off')
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({ access: [], add: [], remove: ['aylin'] })
	})

	it.each([
		[true, () => screen.getByRole('combobox')],
		[false, () => screen.getByText('People')]
	])('keeps the focus near, with sharing on: %s', (canShare, target) => {
		show({ ...props, canShare })
		press('Take Aylin off')
		expect(document.activeElement).toBe(target())
	})

	it('forgets who was taken off once it is open to everyone', async () => {
		const posted = show({ ...props, viewer: { id: 'lena', role: 'owner' } })
		// It would end the creator's right for good, with nothing to show it.
		press('Take Mia off')
		press('Everyone in Nordform')
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({
			access: ['organization'],
			add: [],
			remove: []
		})
	})

	it('can still be opened, and people taken off, while sharing is off', () => {
		show({ ...props, canShare: false })
		expect(screen.queryByRole('combobox')).toBeNull()
		expect(isOn('Aylin')).toBe(true)
		press('Everyone in Nordform')
		expect(
			screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')
		).toBe(false)
	})
})

it('offers no private project while sharing is off', () => {
	show({ canShare: false })
	expect(screen.queryByText('Only people you choose')).toBeNull()
})

describe('inviting by address', () => {
	const NINA = 'nina@studio.example'
	const type = async (value: string) => {
		fireEvent.click(screen.getByRole('combobox', { name: 'Add people' }))
		fireEvent.change(
			await screen.findByPlaceholderText('Name or email address'),
			{ target: { value } }
		)
	}
	const invite = async (value = NINA) => {
		await type(value)
		fireEvent.click(await screen.findByRole('option', { name: /^Invite / }))
	}
	const offered = () => screen.queryByRole('option', { name: /^Invite / })
	const open: NonNullable<ProjectPeopleFormProps['invitations']>[number] = {
		id: 'invitation',
		email: NINA,
		role: 'external',
		state: 'open',
		emailFailed: false,
		expiresAt: new Date('2026-12-29T12:00:00Z')
	}

	it('sends the address once saved, and not before', async () => {
		const posted = show({ canInvite: true })
		await invite(' Nina@Studio.example ')
		expect(screen.getByText('Gets an invitation when you save')).toBeTruthy()
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({
			access: [],
			add: [],
			remove: [],
			invite: [NINA]
		})
	})

	it('can be taken off again before', async () => {
		show({ canInvite: true })
		await invite()
		press(`Take ${NINA} off`)
		expect(screen.queryByText(NINA)).toBeNull()
		expect(
			screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')
		).toBe(true)
	})

	it.each([
		['a part of an address', 'nina@studio', true],
		['one the server refuses', 'a..b@studio.example', true],
		['a member', 'aylin@test.example', true],
		['an owner', 'LENA@test.example', true],
		['an address invited already', NINA, true],
		['anybody, for who may not', 'new@studio.example', false]
	])('is not offered for %s', async (_, value, canInvite) => {
		show({ canInvite, invitations: [open] })
		await type(value)
		expect(offered()).toBeNull()
	})

	it('knows an invited member it does not list on an open project', async () => {
		show({ canInvite: true, invitations: [{ ...open, role: 'member' }] })
		expect(screen.queryByText(NINA)).toBeNull()
		await type(NINA)
		expect(offered()).toBeNull()
		expect(screen.getByText(/is here already/)).toBeTruthy()
	})

	it('forgets the search once closed', async () => {
		show({ canInvite: true })
		await type('kranz')
		fireEvent.keyDown(screen.getByPlaceholderText('Name or email address'), {
			key: 'Escape'
		})
		fireEvent.click(screen.getByRole('combobox', { name: 'Add people' }))
		expect(
			await screen.findByPlaceholderText('Name or email address')
		).toHaveProperty('value', '')
	})

	it('forgets the search once somebody was picked', async () => {
		show({ canInvite: true })
		await type('kranz')
		fireEvent.click(await screen.findByRole('option', { name: /Kranz/ }))
		fireEvent.click(screen.getByRole('combobox', { name: 'Add people' }))
		expect(
			await screen.findByPlaceholderText('Name or email address')
		).toHaveProperty('value', '')
	})

	it('lists an open invitation, and withdraws it', async () => {
		const posted = show({ canInvite: true, invitations: [open] })
		expect(screen.getByText('Invited, expires Dec 29')).toBeTruthy()
		press(`Withdraw the invitation of ${NINA}`)
		expect(screen.queryByText(NINA)).toBeNull()
		await save()
		await waitFor(() => expect(posted).toHaveLength(1))
		expect(posted[0]).toEqual({
			access: [],
			add: [],
			remove: [],
			withdraw: ['invitation']
		})
	})

	it('changes nothing when a withdrawn address is typed again', async () => {
		show({ canInvite: true, invitations: [open] })
		press(`Withdraw the invitation of ${NINA}`)
		await invite()
		expect(screen.getByText('Invited, expires Dec 29')).toBeTruthy()
		expect(
			screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')
		).toBe(true)
	})

	it('starts anew once the invitations changed', async () => {
		const posted = show({ canInvite: true })
		await invite()
		posted.refresh({
			canInvite: true,
			invitations: [open],
			error: 'Saved, but'
		})
		expect(screen.getAllByText(NINA)).toHaveLength(1)
		expect(screen.queryByText('Gets an invitation when you save')).toBeNull()
	})
})
