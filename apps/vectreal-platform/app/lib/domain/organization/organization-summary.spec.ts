import { describe, expect, it } from 'vitest'

import {
	describeExternalStay,
	describeOrganizationSize
} from './organization-summary'

describe('describeOrganizationSize', () => {
	it('names the people, the projects and the plan', () => {
		expect(
			describeOrganizationSize({ members: 1, projects: 2, plan: 'free' })
		).toBe('1 person • 2 projects • Free plan')
	})

	it('names only the projects to somebody who may not read the rest', () => {
		expect(
			describeOrganizationSize({ members: null, projects: 1, plan: null })
		).toBe('1 project')
	})
})

it.each([
	[2, ['Lena'], 'You work in 2 projects here'],
	[1, [], 'You work in 1 project here'],
	[0, ['Lena'], 'Lena is the owner'],
	[0, [null, 'Jonas'], 'Jonas is an owner'],
	[0, [null], '']
])(
	'an external person in %i projects of %j reads "%s"',
	(projects, owners, line) => {
		expect(describeExternalStay(projects, owners)).toBe(line)
	}
)
