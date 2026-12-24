import { getDbClient } from '../../../db/client'
import { reportServerError } from '../../observability/report-server-error.server'
import { deleteOldInvitations } from './invitation-rows.server'

const DAY = 24 * 60 * 60 * 1000

/**
 * Deletes old invitations when the server starts and once a day after that;
 * `server.mjs` calls it once the server listens. The privacy policy promises
 * the addresses are gone after about 30 days, so it cannot wait for somebody
 * to use invitations again. With more than one server, each does it.
 */
export function startInvitationCleanup(
	clean = () => deleteOldInvitations(getDbClient())
): () => void {
	const run = () => {
		clean().catch((error: unknown) => reportServerError(error))
	}

	run()
	const timer = setInterval(run, DAY)
	timer.unref()
	return () => clearInterval(timer)
}
