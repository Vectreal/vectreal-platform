import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
	planCarriesReview,
	planCarriesWorkItems,
	planDesignCheck,
	skillsInvoked
} from '../../../.agents/hooks/skills-invoked.mjs'

/**
 * The plan-mode gate reads the session transcript, so its parser is the whole
 * hook. Each case writes a transcript in the shape Claude Code records: one
 * JSON record per line, tool calls as `tool_use` blocks on assistant turns and
 * their outcome as `tool_result` blocks on the next user turn.
 */

type Block = Record<string, unknown>

function record(role: 'assistant' | 'user', content: Block[] | string) {
	return JSON.stringify({ type: role, message: { role, content } })
}

let counter = 0
function toolUse(name: string, input: Record<string, unknown>) {
	const id = `toolu_${++counter}`
	return { block: { type: 'tool_use', id, name, input }, id }
}

function rejected(id: string) {
	return record('user', [
		{ type: 'tool_result', tool_use_id: id, is_error: true }
	])
}

function transcript(lines: string[]) {
	const dir = mkdtempSync(join(tmpdir(), 'agent-hooks-'))
	const path = join(dir, 'transcript.jsonl')
	writeFileSync(path, lines.join('\n') + '\n')
	return path
}

const PLAN = '/home/someone/.claude/plans/quiet-otter.md'
const HEADED_PLAN = '# Plan\n\nSteps.\n\n## Work items\n\nnone\n'

describe('planCarriesWorkItems', () => {
	it('cannot tell without a transcript', () => {
		expect(planCarriesWorkItems(undefined)).toBeNull()
		expect(planCarriesWorkItems('/nowhere/transcript.jsonl')).toBeNull()
	})

	it('cannot tell when nothing under a plans directory was written', () => {
		const write = toolUse('Write', {
			file_path: '/repo/docs/notes.md',
			content: '# Notes\n\nno work items heading here'
		})
		expect(
			planCarriesWorkItems(transcript([record('assistant', [write.block])]))
		).toBeNull()
	})

	it('refuses a plan written without the section', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '# Plan\n\nSteps only.\n'
		})
		expect(
			planCarriesWorkItems(transcript([record('assistant', [write.block])]))
		).toBe(false)
	})

	it('accepts a plan written with the section', () => {
		const write = toolUse('Write', { file_path: PLAN, content: HEADED_PLAN })
		expect(
			planCarriesWorkItems(transcript([record('assistant', [write.block])]))
		).toBe(true)
	})

	it('accepts the section when a later Edit appends it', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '# Plan\n\nSteps.\n'
		})
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'Steps.\n',
			new_string: 'Steps.\n\n### Work items\n\n| Row | Now | After |\n'
		})
		const path = transcript([
			record('assistant', [write.block]),
			record('assistant', [edit.block])
		])
		expect(planCarriesWorkItems(path)).toBe(true)
	})

	it('refuses when a rewrite drops the section', () => {
		const first = toolUse('Write', { file_path: PLAN, content: HEADED_PLAN })
		const rewrite = toolUse('Write', {
			file_path: PLAN,
			content: '# Plan v2\n\nSteps.\n'
		})
		const path = transcript([
			record('assistant', [first.block]),
			record('assistant', [rewrite.block])
		])
		expect(planCarriesWorkItems(path)).toBe(false)
	})

	it('ignores an Edit the user rejected', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '# Plan\n\nSteps.\n'
		})
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'Steps.',
			new_string: '## Work items\nnone'
		})
		const path = transcript([
			record('assistant', [write.block]),
			record('assistant', [edit.block]),
			rejected(edit.id)
		])
		expect(planCarriesWorkItems(path)).toBe(false)
	})

	it('does not read the heading out of prose', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '# Plan\n\nThe work items table is filled in later.\n'
		})
		expect(
			planCarriesWorkItems(transcript([record('assistant', [write.block])]))
		).toBe(false)
	})
})

describe('planCarriesReview', () => {
	it('cannot tell without a plan', () => {
		expect(planCarriesReview(undefined)).toBeNull()
	})

	it('refuses a plan that carries work items but no review', () => {
		const write = toolUse('Write', { file_path: PLAN, content: HEADED_PLAN })
		expect(
			planCarriesReview(transcript([record('assistant', [write.block])]))
		).toBe(false)
	})

	it('accepts a review section, including the one-line waiver', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: `${HEADED_PLAN}\n## Plan review\n\nnone: one-line typo fix\n`
		})
		expect(
			planCarriesReview(transcript([record('assistant', [write.block])]))
		).toBe(true)
	})

	it('does not read the heading out of prose', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '# Plan\n\nThe plan review happens later.\n'
		})
		expect(
			planCarriesReview(transcript([record('assistant', [write.block])]))
		).toBe(false)
	})
})

describe('planDesignCheck', () => {
	const check = (content: string) =>
		planDesignCheck(
			transcript([
				record('assistant', [
					toolUse('Write', { file_path: PLAN, content }).block
				])
			])
		)

	it('cannot tell without a plan', () => {
		expect(planDesignCheck(undefined)).toBeNull()
	})

	it('finds no section in a plan without one', () => {
		expect(check(HEADED_PLAN)).toBe('missing')
	})

	it('does not read the heading out of prose', () => {
		expect(check('# Plan\n\nThe design check happens later.\n')).toBe('missing')
	})

	it('reads the one-line waiver, after blank lines or as a bullet', () => {
		expect(check('## Design check\n\nnone: no visible change\n')).toBe('none')
		expect(check('## Design check\n- `none`: a core fix\n')).toBe('none')
	})

	it('reads anything else as a check of visible controls', () => {
		expect(
			check(
				'## Design check\n\n- List item: follows `choice-list.tsx`\n\nnone: of it departs\n'
			)
		).toBe('controls')
		expect(
			check('## Design check\n\nNone of the rows change; the switch moves in\n')
		).toBe('controls')
	})

	it('finds nothing in an empty section', () => {
		expect(check('## Design check')).toBe('missing')
		expect(check('## Design check\n\n## Risks\n\nnone: yet\n')).toBe('missing')
	})

	it('reads a waiver under CRLF line endings and a plural heading', () => {
		expect(check('## Design check\r\n\r\nnone: no visible change\r\n')).toBe(
			'none'
		)
		expect(check('### Design checks\nnone: a core fix\n')).toBe('none')
	})

	it('reads a line an Edit changed under the heading', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '## Design check\n\nnone: no visible change\n'
		})
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'none: no visible change',
			new_string: '- The row follows `choice-list.tsx`'
		})
		expect(
			planDesignCheck(
				transcript([
					record('assistant', [write.block]),
					record('assistant', [edit.block])
				])
			)
		).toBe('controls')
	})

	it('cannot tell from an Edit with no Write before it', () => {
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'x',
			new_string: '## Design check\n\nnone: no visible change'
		})
		expect(
			planDesignCheck(transcript([record('assistant', [edit.block])]))
		).toBeNull()
	})

	it('replaces every match literally, $ patterns included', () => {
		// As a replacement string, $` would paste the heading back in below the
		// line and leave an empty last section.
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '## Design check\n\nTBD\n'
		})
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'TBD',
			new_string: '- The row follows `choice-list.tsx`\n$`',
			replace_all: true
		})
		expect(
			planDesignCheck(
				transcript([
					record('assistant', [write.block]),
					record('assistant', [edit.block])
				])
			)
		).toBe('controls')
	})

	it('reads the plan written last, edited after another', () => {
		const first = toolUse('Write', {
			file_path: PLAN,
			content: '## Design check\n\nTBD\n'
		})
		const other = toolUse('Write', {
			file_path: '/home/someone/.claude/plans/other.md',
			content: '## Design check\n\nnone: core only\n'
		})
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'TBD',
			new_string: '- The row follows `choice-list.tsx`'
		})
		expect(
			planDesignCheck(
				transcript([
					record('assistant', [first.block]),
					record('assistant', [other.block]),
					record('assistant', [edit.block])
				])
			)
		).toBe('controls')
	})

	it('reads a section that follows an empty one', () => {
		expect(
			check('## Design check\n\n## Design check\n\nnone: no visible change\n')
		).toBe('none')
	})

	it('reads the last section once an Edit appends a new one', () => {
		const write = toolUse('Write', {
			file_path: PLAN,
			content: '## Design check\n\nnone: no visible change\n'
		})
		const edit = toolUse('Edit', {
			file_path: PLAN,
			old_string: 'none: no visible change',
			new_string: '## Design check\n\n- The row follows `choice-list.tsx`'
		})
		expect(
			planDesignCheck(
				transcript([
					record('assistant', [write.block]),
					record('assistant', [edit.block])
				])
			)
		).toBe('controls')
	})
})

describe('skillsInvoked', () => {
	it('counts a Skill call once its result is not an error', () => {
		const ok = toolUse('Skill', { skill: 'vectreal-iterative-delivery' })
		const denied = toolUse('Skill', { skill: 'vectreal-brand-ux-design' })
		const path = transcript([
			record('assistant', [ok.block]),
			record('assistant', [denied.block]),
			rejected(denied.id),
			record(
				'user',
				'<command-name>/vectreal-extension-architecture</command-name>'
			)
		])
		expect(skillsInvoked(path)).toEqual(
			new Set([
				'vectreal-iterative-delivery',
				'vectreal-extension-architecture'
			])
		)
	})
})

describe('skills-plan-gate', () => {
	const gate = resolve(__dirname, '../../../.agents/hooks/skills-plan-gate.mjs')
	const run = (transcript_path: string) =>
		spawnSync('node', [gate], {
			input: JSON.stringify({ tool_name: 'ExitPlanMode', transcript_path }),
			encoding: 'utf8'
		}).stdout
	const leavePlanMode = (
		plan: string,
		skills: string[] = ['vectreal-iterative-delivery']
	) =>
		run(
			transcript([
				...skills.map((skill) =>
					record('assistant', [toolUse('Skill', { skill }).block])
				),
				record('assistant', [
					toolUse('Write', { file_path: PLAN, content: plan }).block
				])
			])
		)
	const denial = (stdout: string) =>
		JSON.parse(stdout).hookSpecificOutput as {
			permissionDecision: string
			permissionDecisionReason: string
		}

	const REVIEWED_PLAN = `${HEADED_PLAN}\n## Plan review\n\nnone: typo fix\n`
	const CONTROL_CHECK =
		'\n## Design check\n\n- The row follows `choice-list.tsx`\n'

	it('denies a plan without a review section', () => {
		const { permissionDecision, permissionDecisionReason } = denial(
			leavePlanMode(HEADED_PLAN)
		)
		expect(permissionDecision).toBe('deny')
		expect(permissionDecisionReason).toContain('"Plan review" section')
	})

	it('denies a reviewed plan without a design check', () => {
		const { permissionDecision, permissionDecisionReason } = denial(
			leavePlanMode(REVIEWED_PLAN)
		)
		expect(permissionDecision).toBe('deny')
		expect(permissionDecisionReason).toContain('"Design check" section')
	})

	it('lets a plan through that waives the design check', () => {
		expect(
			leavePlanMode(
				`${REVIEWED_PLAN}\n## Design check\n\nnone: no visible change\n`
			)
		).toBe('')
	})

	it('denies a design check made without the design skill', () => {
		const { permissionDecision, permissionDecisionReason } = denial(
			leavePlanMode(`${REVIEWED_PLAN}${CONTROL_CHECK}`)
		)
		expect(permissionDecision).toBe('deny')
		expect(permissionDecisionReason).toContain(
			'Skill(skill: "vectreal-brand-ux-design")'
		)
	})

	it('lets a design check through once the design skill has run', () => {
		expect(
			leavePlanMode(`${REVIEWED_PLAN}${CONTROL_CHECK}`, [
				'vectreal-iterative-delivery',
				'vectreal-brand-ux-design'
			])
		).toBe('')
	})

	it('fails open on a transcript it cannot read', () => {
		expect(run(join(tmpdir(), 'agent-hooks-missing', 'gone.jsonl'))).toBe('')
	})
})
