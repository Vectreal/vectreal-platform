import { describe, expect, it } from 'vitest'

import {
	describeMembership,
	invitationHeading,
	nameProjects
} from './invitation-copy'

const lena = { inviter: 'Lena Hoff', organization: 'Nordform' }

describe('nameProjects', () => {
	it.each([
		[['Chairs'], 'Chairs'],
		[['Chairs', 'Spring'], 'Chairs and Spring'],
		[['Chairs', 'Spring', 'Lamps'], 'Chairs, Spring, and Lamps'],
		[['Chairs', 'Spring', 'Lamps', 'Sofas'], 'Chairs, Spring, and 2 more']
	])('%j', (projects, words) => {
		expect(nameProjects(projects)).toBe(words)
	})
})

describe('invitationHeading', () => {
	it('names a single project, and counts several', () => {
		const heading = (projects: string[]) =>
			invitationHeading({ ...lena, role: 'external', projects })

		expect(heading(['Chairs'])).toBe('Lena Hoff invited you to Chairs')
		expect(heading(['Chairs', 'Spring'])).toBe(
			'Lena Hoff invited you to 2 projects'
		)
	})

	it('names the organization for a member', () => {
		expect(invitationHeading({ ...lena, role: 'member' })).toBe(
			'Lena Hoff invited you to Nordform'
		)
	})
})

describe('describeMembership', () => {
	it('tells an admin more than a member', () => {
		expect(describeMembership({ ...lena, role: 'member' })).not.toContain(
			'billing'
		)
		expect(describeMembership({ ...lena, role: 'admin' })).toContain('billing')
	})
})
