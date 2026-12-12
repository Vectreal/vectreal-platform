#!/usr/bin/env node
/**
 * UserPromptSubmit: keep the priorities and the unused skills in front of the
 * session.
 *
 * AGENTS.md (imported by CLAUDE.md) carries the skills table, but it is injected
 * once at session start and then competes with a growing context, which is
 * exactly when agents drift off it. The first prompt gets the table of skills
 * still missing; every later prompt gets one line: Now first, fix what the task
 * needs, and the names of skills not used yet. The table on every turn fired 43
 * times in one session while nothing ever mentioned the Now view.
 *
 * Fails open and silent: a hook that cannot run must never block or nag.
 */
import {
	SKILLS,
	assistantReplied,
	readPayload,
	reminderText,
	skillsInvoked,
} from './skills-invoked.mjs'

try {
	const payload = await readPayload()
	// Scan once. Calling this inside the filter re-read the whole transcript
	// per skill, on the hottest hook in the set.
	const used = skillsInvoked(payload.transcript_path) ?? new Set()
	const missing = Object.entries(SKILLS).filter(([name]) => !used.has(name))
	console.log(
		JSON.stringify({
			hookSpecificOutput: {
				hookEventName: 'UserPromptSubmit',
				additionalContext: reminderText(
					missing,
					assistantReplied(payload.transcript_path),
				),
			},
		}),
	)
} catch {
	// intentionally silent
}
