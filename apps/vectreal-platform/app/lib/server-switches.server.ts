/**
 * Features that wait behind a setting of each environment's server.
 *
 * A setting rather than a PostHog flag: staging and production share one
 * PostHog project, so a flag turned on to try something on staging would turn
 * it on in production, before the servers of the release before are gone.
 *
 * A name added here goes into `FLY_SWITCHES` in `setup-fly-secrets.sh`,
 * `cd-platform-secrets.yaml` and `.env.development.example`;
 * `tests/server-switches.spec.ts` says which is missing.
 */
export const SERVER_SWITCHES = [
	/** Making a project private, and adding or inviting people to one. */
	'PROJECT_SHARING_ENABLED',
	/** Saving a live scene without its visitors seeing it until it is published. */
	'PRIVATE_SAVES_ENABLED'
] as const

export type ServerSwitch = (typeof SERVER_SWITCHES)[number]

/** Off unless it clearly says on: `true`, and nothing else. */
export function isServerSwitchOn(name: ServerSwitch): boolean {
	return process.env[name]?.trim() === 'true'
}
