import { describe, expect, it } from 'vitest'

import {
	givenOrganizationName,
	givenProjectName,
	personalName
} from './given-names'

describe('given names', () => {
	it.each([
		['Lena Hoff', "Lena's organization", "Lena's project"],
		['  Jonas ', "Jonas's organization", "Jonas's project"],
		// Only an address is known, and an address is not a name.
		['lena.hoff@nordform.example', 'My Organization', 'My Project'],
		['User', 'My Organization', 'My Project'],
		['  ', 'My Organization', 'My Project'],
		[null, 'My Organization', 'My Project']
	])('%j: %s, %s', (name, organization, project) => {
		expect(givenOrganizationName(name)).toBe(organization)
		expect(givenProjectName(name)).toBe(project)
	})

	it('knows a name from an address', () => {
		expect(personalName(' Lena Hoff ')).toBe('Lena Hoff')
		expect(personalName('lena@nordform.example')).toBeNull()
	})
})
