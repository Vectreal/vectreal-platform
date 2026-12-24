import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { startInvitationCleanup } from './invitation-cleanup.server'

const { reportServerError } = vi.hoisted(() => ({ reportServerError: vi.fn() }))
vi.mock('../../observability/report-server-error.server', () => ({
	reportServerError
}))
vi.mock('../../../db/client', () => ({ getDbClient: vi.fn() }))

beforeEach(() => {
	vi.useFakeTimers()
})
afterEach(() => {
	vi.useRealTimers()
})

describe('the cleanup of old invitations', () => {
	it('runs at the start and every day, also after one that failed', async () => {
		const failure = new Error('connection lost')
		const clean = vi.fn(async () => {}).mockRejectedValueOnce(failure)
		const stop = startInvitationCleanup(clean)

		await vi.advanceTimersByTimeAsync(2 * 24 * 60 * 60 * 1000)
		expect(clean).toHaveBeenCalledTimes(3)
		expect(reportServerError).toHaveBeenCalledExactlyOnceWith(failure)

		stop()
		await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
		expect(clean).toHaveBeenCalledTimes(3)
	})
})
