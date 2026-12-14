# CLAUDE.md

@AGENTS.md

## Claude Code only

`.claude/skills/` symlinks the skills in `.agents/skills/`. One hook,
`.agents/hooks/skills-plan-gate.mjs` wired from `.claude/settings.json`, refuses
`ExitPlanMode` until `vectreal-iterative-delivery` has run and the plan carries a
`## Work items` and a `## Plan review` heading. It cannot block on an error: an unreadable transcript
or a bad payload lets work continue.
