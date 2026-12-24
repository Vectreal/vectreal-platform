import { describe, expect, it } from 'vitest'

import {
	describeOrganizationsWithoutOwner,
	planAccountDeletionConfirmation
} from './account-deletion-confirmation'

const acme = { id: '1', name: 'Acme' }
const studio = { id: '2', name: 'Studio' }
const lamps = { id: '3', name: 'Lamps' }

describe('planAccountDeletionConfirmation', () => {
	it('names what goes and what stays', () => {
		expect(
			planAccountDeletionConfirmation({
				ends: [acme],
				stays: [studio, lamps],
				needsOwner: [],
				cancelsSubscription: true
			})
		).toMatchObject({
			tier: 'typed',
			token: 'DELETE MY ACCOUNT',
			consequences: [
				'"Acme" is deleted, with every project and scene inside, and its embeds stop loading',
				'Its paid subscription is canceled immediately',
				'"Studio" and "Lamps" stay, with everything you made there, and you lose access',
				'This cannot be undone'
			]
		})
	})

	it('speaks of several deleted organizations and one that stays', () => {
		expect(
			planAccountDeletionConfirmation({
				ends: [acme, studio, lamps],
				stays: [{ id: '4', name: 'Atrium' }],
				needsOwner: [],
				cancelsSubscription: true
			}).consequences
		).toEqual([
			'"Acme", "Studio" and "Lamps" are deleted, with every project and scene inside, and their embeds stop loading',
			'Any paid subscription they have is canceled immediately',
			'"Atrium" stays, with everything you made there, and you lose access',
			'This cannot be undone'
		])
	})

	it('names every one that goes or needs an owner, and cuts short the rest', () => {
		const many = (count: number) =>
			Array.from({ length: count }, (_, index) => ({
				id: `${index}`,
				name: `Org ${index + 1}`
			}))
		const names = many(40).map(({ name }) => name)

		expect(
			planAccountDeletionConfirmation({
				ends: many(40),
				stays: many(15),
				needsOwner: many(40),
				cancelsSubscription: true
			}).consequences
		).toEqual([
			{ text: '40 organizations need another owner first', names },
			{
				text: '40 organizations are deleted, with every project and scene inside, and their embeds stop loading',
				names
			},
			'Any paid subscription they have is canceled immediately',
			'"Org 1", "Org 2", "Org 3" and 12 more stay, with everything you made there, and you lose access',
			'This cannot be undone'
		])
		expect(describeOrganizationsWithoutOwner(many(40))).toContain(
			'the only owner of "Org 1", "Org 2", "Org 3" and 37 more.'
		)
	})

	it('speaks of a subscription only where there is one', () => {
		const { consequences } = planAccountDeletionConfirmation({
			ends: [acme],
			stays: [],
			needsOwner: [],
			cancelsSubscription: false
		})

		expect(consequences.join()).not.toMatch(/subscription/)
	})

	it('says nothing about organizations or billing when none goes', () => {
		expect(
			planAccountDeletionConfirmation({
				ends: [],
				stays: [],
				needsOwner: [],
				cancelsSubscription: false
			}).consequences
		).toEqual(['This cannot be undone'])
	})
})

describe('describeOrganizationsWithoutOwner', () => {
	it('names each organization and what to do', () => {
		expect(describeOrganizationsWithoutOwner([acme, studio])).toBe(
			'You are the only owner of "Acme" and "Studio". Make someone else the owner or remove the other members, then delete your account.'
		)
	})
})
