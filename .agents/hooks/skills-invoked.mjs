/**
 * What this session has actually done, read from the transcript.
 *
 * Read from the transcript rather than a state file. State on disk was the
 * source of every serious defect in the first version of these hooks: an
 * unwritable directory wedged the gate into a deny loop it could never satisfy,
 * ids collided after sanitizing, and files accumulated with no cleanup. The
 * transcript is already there, is ground truth about what executed rather than
 * what was typed, and costs nothing extra to read.
 *
 * Node, not jq: package.json requires node >=22.22.0, so it is the one
 * interpreter every contributor is guaranteed to have.
 */
import { readFileSync } from 'node:fs'

export const SKILLS = {
	'vectreal-extension-architecture':
		'routes, loaders, actions, domain modules, repositories, services, permissions, Drizzle, the client/server boundary',
	'vectreal-brand-ux-design':
		'anything a user can see, and any plan that decides a control: styling, layout, tokens, type, elevation, motion, empty/loading/error states, responsive, a11y',
	'vectreal-iterative-delivery':
		'scoping ambiguous or cross-cutting work, and shipping any PR (owns the review loop)',
}

// `/vectreal-iterative-delivery` loads the skill without ever producing a Skill
// tool_use, so counting only tool calls denied people who had read it.
const SLASH_COMMAND = /<command-name>\/?(vectreal-[a-z-]+)<\/command-name>/g

// Plan mode writes the plan through the Write tool into the plans directory,
// `~/.claude/plans/` unless `plansDirectory` moves it. Anything else under a
// `plans/` directory is treated the same, which is the one false positive this
// accepts: it is rare, and the section it asks for costs one line.
const PLAN_FILE = /\/plans\/[^/]+\.md$/

export const WORK_ITEMS_HEADING = /^#{1,6}[ \t]+work items\b/im
export const PLAN_REVIEW_HEADING = /^#{1,6}[ \t]+plan review\b/im
// The heading, and the first line under it that is not blank: the waiver
// (`none: …`) or the first control the plan checked. The line is read in a
// lookahead, so a heading straight under an empty section is still matched on
// its own. Used with `matchAll` only, which copies it, so its `lastIndex` never
// carries over.
const DESIGN_CHECK_HEADING =
	/^#{1,6}[ \t]+design checks?\b[^\n]*(?=(?:\n(?:[ \t]*\n)*([^\n]*))?)/gim
const DESIGN_CHECK_WAIVER = /^[ \t]*(?:[-*][ \t]+)?`?none`?[ \t]*:/i

function collectSlashCommands(text, into) {
	if (typeof text !== 'string') return
	for (const [, name] of text.matchAll(SLASH_COMMAND)) {
		if (Object.hasOwn(SKILLS, name)) into.add(name)
	}
}

/**
 * @returns the transcript's lines, or `null` when it cannot be read. `null`
 * means "cannot tell", which callers must not treat as "nothing happened": an
 * unreadable transcript would otherwise deny forever, and nothing the agent
 * does could clear it because the deny does not depend on the agent.
 */
function transcriptLines(transcriptPath) {
	if (!transcriptPath) return null
	try {
		return readFileSync(transcriptPath, 'utf8').split('\n')
	} catch {
		return null
	}
}

function parseRecord(line) {
	try {
		return JSON.parse(line)
	} catch {
		return null
	}
}

/**
 * Every content block in transcript order, from the lines that pass `keep`.
 * The cheap reject matters: transcripts reach megabytes, and the hooks that
 * call this run on every prompt.
 */
function* contentBlocks(lines, keep) {
	for (const line of lines) {
		if (!keep(line)) continue
		const content = parseRecord(line)?.message?.content
		if (typeof content === 'string') {
			yield { type: 'text', text: content }
			continue
		}
		if (!Array.isArray(content)) continue
		for (const block of content) {
			if (block && typeof block === 'object') yield block
		}
	}
}

/**
 * @returns a Set of skill names, or `null` when the transcript cannot be read.
 */
export function skillsInvoked(transcriptPath) {
	const lines = transcriptLines(transcriptPath)
	if (!lines) return null

	// A tool_use block is written before the tool runs; failure shows up later as
	// a separate tool_result with is_error. Pair them, or a Skill call the user
	// rejected would satisfy the gate. `is_error` has to survive the cheap
	// reject for the same reason.
	const attempted = new Map()
	const failed = new Set()
	const used = new Set()

	const blocks = contentBlocks(
		lines,
		(line) =>
			line.includes('"Skill"') ||
			line.includes('<command-name>') ||
			line.includes('is_error'),
	)
	for (const block of blocks) {
		if (block.type === 'tool_use' && block.name === 'Skill') {
			// Exact match on the bare name. Taking the last `:` segment would
			// have let any plugin shipping `anything:vectreal-…` satisfy this.
			const skill = block.input?.skill
			if (typeof skill === 'string' && Object.hasOwn(SKILLS, skill)) {
				attempted.set(block.id, skill)
			}
		} else if (block.type === 'tool_result' && block.is_error) {
			failed.add(block.tool_use_id)
		} else if (block.type === 'text') {
			collectSlashCommands(block.text, used)
		}
	}

	for (const [id, skill] of attempted) if (!failed.has(id)) used.add(skill)
	return used
}

/**
 * The text of the plan written this session.
 *
 * Reconstructs the plan file from its Write and Edit calls, since the file
 * itself lives outside the repository and its path is not in the hook payload.
 * A Write replaces the text and an Edit is applied to it, skipping any call
 * that failed or was rejected, so a section added after the first draft counts,
 * one dropped by a rewrite does not, and a line changed under a heading reads
 * as changed. An Edit whose `old_string` is not in the text (the file was
 * changed by something this cannot see) is appended instead, so its sections
 * still count.
 *
 * @returns the text for the plan file written last, or `null` when no plan
 * file write was found: no plan yet, an unreadable transcript, or a plans
 * directory this cannot recognise. `null` is "cannot tell" and must not deny.
 */
function planText(transcriptPath) {
	const lines = transcriptLines(transcriptPath)
	if (!lines) return null

	const calls = []
	const failed = new Set()
	const blocks = contentBlocks(
		lines,
		(line) => line.includes('"file_path"') || line.includes('is_error'),
	)
	for (const block of blocks) {
		if (block.type === 'tool_result' && block.is_error) {
			failed.add(block.tool_use_id)
		} else if (
			block.type === 'tool_use' &&
			typeof block.input?.file_path === 'string' &&
			PLAN_FILE.test(block.input.file_path)
		) {
			calls.push(block)
		}
	}

	const text = new Map()
	let latest = null
	for (const { id, name, input } of calls) {
		if (failed.has(id)) continue
		const path = input.file_path
		if (name === 'Write' && typeof input.content === 'string') {
			text.set(path, input.content)
			latest = path
		} else if (
			name === 'Edit' &&
			typeof input.new_string === 'string' &&
			text.has(path)
		) {
			const before = text.get(path)
			const old = input.old_string
			text.set(
				path,
				typeof old === 'string' && old && before.includes(old)
					? input.replace_all
						? before.replaceAll(old, () => input.new_string)
						: before.replace(old, () => input.new_string)
					: `${before}\n${input.new_string}`,
			)
			latest = path
		}
	}
	return latest && text.get(latest)
}

/** Whether the plan carries a "Work items" section; `null` when it cannot tell. */
export function planCarriesWorkItems(transcriptPath) {
	const text = planText(transcriptPath)
	return text === null ? null : WORK_ITEMS_HEADING.test(text)
}

/** Whether the plan carries a "Plan review" section; `null` when it cannot tell. */
export function planCarriesReview(transcriptPath) {
	const text = planText(transcriptPath)
	return text === null ? null : PLAN_REVIEW_HEADING.test(text)
}

/**
 * What the plan's last "Design check" section says: `'missing'` without one
 * or with nothing under it,
 * `'none'` when it waives the check (`none: no visible change`), `'controls'`
 * when it checks something a user can see. `null` when it cannot tell.
 */
export function planDesignCheck(transcriptPath) {
	const text = planText(transcriptPath)
	if (text === null) return null
	const sections = [...text.replace(/\r\n?/g, '\n').matchAll(DESIGN_CHECK_HEADING)]
	const first = sections.at(-1)?.[1]?.trim()
	// An empty section, or one that runs straight into the next heading, has
	// checked nothing.
	if (!first || first.startsWith('#')) return 'missing'
	return DESIGN_CHECK_WAIVER.test(first) ? 'none' : 'controls'
}

/** Read one JSON payload from stdin. */
export async function readPayload() {
	let data = ''
	for await (const chunk of process.stdin) data += chunk
	return JSON.parse(data)
}
