import { describe, expect, it } from 'vitest'

import { describeOrganizationSize } from './organization-summary'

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
