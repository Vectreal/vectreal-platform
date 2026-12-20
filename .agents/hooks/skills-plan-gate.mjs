#!/usr/bin/env node
/**
 * PreToolUse(ExitPlanMode): a plan is not finished until the skill that owns
 * scoping has been read and the plan says which catalogue rows it moves.
 *
 * This is the only edit-blocking rule kept in the repo. Per-file gating was
 * tried and reverted: matching by top-level directory covered 1027 of 1109
 * tracked files, demanding a routing skill to fix a typo in a docs page while
 * leaving routes.tsx unguarded. Leaving plan mode is once per session and has
 * no false positives, so it is the one place a hard gate pays for itself.
 *
 * The work-items check exists because rows in Notion Vectreal Work Items stayed
 * open after their PR merged: nothing in the loop owned the close, so on
 * 2026-09-13 the sellable-artifact lane carried eight rows whose PRs had been on
 * main for a week. A plan that names its rows up front gives the close an owner.
 *
 * The plan-review check exists because the first draft of a plan is anchored
 * on its author's reading. On 2026-12-14 one devil's-advocate pass over the
 * material-tool plan found missing undo, a preview that was not what publishes,
 * a re-bake on every edit and a wrong claim about bake sizes, before any code.
 *
 * The design check exists because a control's anatomy is decided in the plan,
 * long before the PR that used to be the first place the design skill was
 * read. On 2026-12-20 a plan prescribed the Publisher's shared list row with
 * its controls beside the pressable area, citing Gmail and Google Photos; the
 * survey, the approval, the build and four review rounds all checked the row
 * against that plan, and none against the Publisher's own controls.
 */
import {
	planCarriesReview,
	planDesignCheck,
	planCarriesWorkItems,
	skillsInvoked,
	readPayload,
} from './skills-invoked.mjs'

const REQUIRED = 'vectreal-iterative-delivery'
const DESIGN = 'vectreal-brand-ux-design'

function deny(lines) {
	console.log(
		JSON.stringify({
			hookSpecificOutput: {
				hookEventName: 'PreToolUse',
				permissionDecision: 'deny',
				permissionDecisionReason: lines.join('\n'),
			},
		}),
	)
}

try {
	const payload = await readPayload()
	if (payload.tool_name === 'ExitPlanMode') {
		// `null` means the transcript could not be read, which is not the same as
		// "no skill invoked". Denying on it would be unescapable.
		const used = skillsInvoked(payload.transcript_path)
		if (used && !used.has(REQUIRED)) {
			deny([
				`Blocked: plans are scoped through ${REQUIRED}, which owns scoping,`,
				'the tier model that sets how much effort a change deserves, and the',
				'review loop the plan has to end in.',
				'',
				`Invoke it first: Skill(skill: "${REQUIRED}"), then present the plan.`,
			])
		} else if (planCarriesWorkItems(payload.transcript_path) === false) {
			deny([
				'Blocked: the plan has no "Work items" section. Every plan names the',
				'Notion Vectreal Work Items rows it moves, so the close has an owner',
				'once the review loop passes.',
				'',
				'Add a `## Work items` heading with one table row per catalogue row',
				'the scope implements or touches (link, status now, status after this',
				'PR), or the single line `none` when no open row matches. The Work',
				`items section of ${REQUIRED} has the query and the table shape.`,
			])
		} else if (planCarriesReview(payload.transcript_path) === false) {
			deny([
				'Blocked: the plan has no "Plan review" section. A plan is challenged',
				'by one fresh devil\'s-advocate reviewer before it is presented, so the',
				'first draft is not also the last.',
				'',
				'Run the review, verify its findings against the code, fold in what',
				'holds up, then add a `## Plan review` heading listing what changed and',
				'what was rejected and why, or the single line `none: <reason>` for a',
				'change too small to need one. The Plan review section of',
				`${REQUIRED} has the reviewer brief and the prior art.`,
			])
		} else {
			const design = planDesignCheck(payload.transcript_path)
			if (design === 'missing') {
				deny([
					'Blocked: the plan has no "Design check" section. A control\'s',
					'anatomy is decided in the plan, so the plan is where it is checked',
					'against the controls that already exist.',
					'',
					'Add a `## Design check` heading with one line per new or changed',
					'control: the in-house control it follows (its file), the owner\'s',
					'words it implements, quoted, and any departure marked `-> Moritz`.',
					'Or the single line `none: no visible change`. The control language',
					`and the inventory are in ${DESIGN}'s references/controls.md.`,
				])
			} else if (design === 'controls' && used && !used.has(DESIGN)) {
				deny([
					`Blocked: the plan checks a visible control, so ${DESIGN} has to`,
					'have been read for it. Its references/controls.md holds the control',
					'language and the controls to reuse first.',
					'',
					`Invoke it: Skill(skill: "${DESIGN}"), check the plan against it,`,
					'then present the plan.',
				])
			}
		}
	}
} catch {
	// Fail open: never let a broken hook trap someone in plan mode.
}
