import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	deleteIntakeByReference,
	purgeIntakes
} from './model-intake-deletion.server'

const { calls, scopes, rows, folders, storage } = vi.hoisted(() => {
	const calls: string[] = []
	return {
		calls,
		/** The scope each repository read was asked for. */
		scopes: [] as unknown[],
		/** Requests with a row, and the request folders in the bucket. */
		rows: new Set<string>(),
		folders: new Set<string>(),
		storage: {
			deleteIntakeFolder: vi.fn(async (id: string) => {
				calls.push(`folder ${id}`)
			}),
			listIntakeFolderIds: async () => [] as string[]
		}
	}
})

vi.mock('./model-intake-storage.server', () => ({
	deleteIntakeFolder: (id: string) => storage.deleteIntakeFolder(id),
	listIntakeFolderIds: () => storage.listIntakeFolderIds()
}))
vi.mock('./model-intake-repository.server', () => ({
	selectPurgedIntakes: async (scope: unknown) => {
		scopes.push(scope)
		return [{ id: 'req-1', referenceCode: 'VCTR-1', photoPaths: [] }]
	},
	deleteIntakeRow: async (id: string) => {
		calls.push(`row ${id}`)
		rows.delete(id)
	},
	findExistingIntakeIds: async (ids: string[]) =>
		new Set(ids.filter((id) => rows.has(id))),
	deletePurgedIntakeLetters: async (scope: unknown) => {
		scopes.push(scope)
		return []
	},
	findIntakeByReference: async (reference: string) =>
		reference === 'VCTR-1'
			? { id: 'req-1', photoPaths: ['req-1/1.jpg'] }
			: null,
	selectPurgedIntakeLetters: async () => []
}))

const DUE = { kind: 'due', now: new Date('2027-01-01') } as const

beforeEach(() => {
	calls.length = 0
	scopes.length = 0
	storage.deleteIntakeFolder.mockClear()
	rows.clear()
	folders.clear()
	storage.listIntakeFolderIds = async () => [...folders]
})

describe('deleting a request', () => {
	it('the purge removes the whole folder, then the row', async () => {
		await purgeIntakes(DUE)
		expect(calls).toEqual(['folder req-1', 'row req-1'])
	})

	it('then sweeps a folder whose request is gone, and leaves a kept request alone', async () => {
		rows.add('req-1').add('req-2')
		folders.add('req-2').add('orphan-9')
		const purged = await purgeIntakes(DUE)
		expect(calls).toEqual(['folder req-1', 'row req-1', 'folder orphan-9'])
		expect(purged.orphans).toEqual(['orphan-9'])
	})

	it("a brand's deletion request by reference does the same", async () => {
		expect(await deleteIntakeByReference('VCTR-1')).toBe(true)
		expect(calls).toEqual(['folder req-1', 'row req-1'])
	})

	it('keeps the row when the folder cannot be removed, so the next run retries', async () => {
		storage.deleteIntakeFolder.mockRejectedValueOnce(new Error('storage down'))
		await expect(purgeIntakes(DUE)).rejects.toThrow('storage down')
		expect(calls).not.toContain('row req-1')
	})

	it('asks the repository for everything when the scope is all, then sweeps every folder left', async () => {
		folders.add('orphan-9')
		const purged = await purgeIntakes({ kind: 'all' })
		expect(scopes).toEqual([{ kind: 'all' }, { kind: 'all' }])
		expect(calls).toEqual(['folder req-1', 'row req-1', 'folder orphan-9'])
		expect(purged.orphans).toEqual(['orphan-9'])
	})
})
