---
name: vectreal-iterative-delivery
description: 'Use when scoping ambiguous or cross-cutting Vectreal work, and when shipping any PR. Owns the mandatory review loop, the mutation gate for tests, and the git and worktree rules. Triggers: plan, scope, phased rollout, ship, PR, pull request, review, code review, verify, test coverage, commit, branch, worktree, done, ready to merge.'
---

# Vectreal Iterative Delivery

## Investigate before editing

Before the first edit to product code, write the root cause: what is broken,
where the rule governing it lives, and why the fix belongs there rather than at
the call site. It goes in the PR body under "Root cause".

This is deliberately aimed at the artifact rather than at a planning mode. A mode
binds one tool; a written root cause binds every contributor and can be checked
in review.

**Code is truth. Documentation is a hypothesis.** Verify any claim a doc makes
before planning on it. `publish-embed.mdx` listed `*.example.com` as a supported
allowed-domain pattern from the day the feature was written, and no wildcard
could be saved at all, so a plan built on that page was wrong before it started.
Stale docs are worse than absent docs because they read as authoritative.

**Two triggers.**

1. If the root cause will not fit in one sentence, you do not understand it yet.
   Keep investigating. This is the depth control: cost scales with the real
   difficulty of the problem, not with a fixed ceremony.
2. If the fix adds a check rather than removing a cause, go one level deeper. The
   wildcard fix is the positive case: the `try`/`catch` was being used as a branch
   for a case that never throws, so the branch was deleted rather than
   special-cased around.

**What this is not.** It is not a licence to investigate indefinitely. The
statement is the deliverable, and for most changes it is one line written in
seconds.

## Two dials, not one tradeoff

How to **cut** work and how much **effort** to spend on it are separate
decisions. Conflating them produces both failure modes: sprawling tasks that
need seven review rounds, and days spent perfecting something nobody depends on.

**Cut by concern. Always.** One concern per task, per PR, per subagent. Review
rounds track the number of concerns in a diff, not its size. Measured on this
workstream: #736 carried one concern across seven files and needed one round;
#735 carried six concerns across fourteen files and needed seven. Twenty files
with two concerns cost more rounds than seven files with one. Splitting is close
to free; mixing is not.

**Spend by tier.** Distance from the funnel sets depth, and only depth.

| Tier | What | Depth |
| --- | --- | --- |
| 1 | On the funnel: save a scene, publish it, mint a key, allow a domain, copy the snippet, authorize the request, serve the manifest and assets | Full loop. Mutation gate. A test of the invariant *between* contract halves, not each half. Integration coverage. |
| 2 | Supports the funnel: dashboard, billing, auth UI, publisher | One review pass. Escalate to the loop only if it finds something. |
| 3 | Off the funnel: marketing, docs, tooling, skills, this file | Gates green and one read-through. No loop. |

`apps/vectreal-platform/tests/critical-path.spec.ts` holds the funnel as data and
fails when a step loses its guard. It is the tier-1 list.

Below every tier: a change whose only purpose is to satisfy a mechanical gate -
lint, typecheck, formatting, a renamed import - is reviewed by that gate. One
pass that it is green and minimal, then ship. Running the loop there only grows
the diff, because each round has to find something and the only thing left is the
prose the last round wrote.

Hyperfixation is not caused by narrow scope. It is deep effort spent on a tier-3
concern. On 2026-08-22 three agent skill files were rewritten and verified with
tier-1 rigour while a tier-1 bug (`*.myshopify.com` could not be saved at all)
sat filed and untouched from the day before. Narrow was right; deep was wrong.

**Drift triggers.** Both are checkable mid-task:

1. **One PR, one sentence, no "and".** If the description needs a conjunction it
   is two PRs. #735's needed five.
2. **If the diff touches a file the scope line did not name**, stop and apply
   Fix or file (below). What this change caused or its scope promised is not
   drift: fix it and widen the scope line to say where it reached. Anything else
   is a row, and the file is left alone.

## The loop, which is never skipped

Findings are not the deliverable. **A clean review round is.**

**What counts as a finding.** Something that changes what the code does, changes
what a test can catch, or would lead the next reader to make a wrong change. That
is the whole list. A comment that is merely less precise than it could be is not
a finding - leave it. Reviewers asked to audit prose will always return
something, so the loop only terminates if the bar is behavior.

**Every finding goes through Fix or file** (below): a round fixes what the
change caused and files only the rest. A fix admitted this way is read by the
next round like any other line.

**Two consecutive rounds that produce only comment rewrites means stop.** That is
the signature of reviewing your own writing rather than the code, and it does not
converge. Fix what the change caused, then ship.

1. **Review** - several subagents in parallel, each on one distinct dimension.
   A bug fix always gets a **cause** dimension, given the PR's Root cause
   section along with the diff: does the fix land where the rule is owned, would
   the same cause produce another symptom elsewhere, and does the named test
   fail with the fix reverted. A fix that is right but sits at the symptom is a
   finding.
2. **Map** - one subagent consolidates into a fix spec: dedupe, decide, and name
   the single owner of each rule.
3. **Fix** - subagents implement the spec on disjoint files so they cannot
   collide.
4. **Verify** - the Nx gates below, plus live verification in the surface that
   changed.
5. **Repeat from 1** until a round comes back with nothing.

**Phases are barriers.** Readers and writers never run at the same time. Every
agent in a phase finishes before the next starts. A reviewer reading a tree a
fixer is mid-edit reports against a state that never existed. Parallelism lives
inside a phase, never across one.

Serial single-resource work stays with the main agent: the browser pane, the dev
server, the local database. Only reading, mapping and editing fan out.

Subagent reports are evidence, not verdicts. They are confidently wrong often
enough that a finding gets checked against the code before it becomes a fix.

## The mutation gate

**For every guard you add, mutate the production line and confirm a test goes
red.** Run this while implementing, not after review asks for it.

The mutation names what you actually verified, and whatever survives it was never
covered however green the suite. On PR #735 three separate review rounds each
found a test of mine that could not fail; every one would have died to a
five-second mutation instead of a round.

So mutate the line that would really break:

- **The call, not only the rule.** Tests cluster around the interesting logic,
  which is exactly where the wiring is not, so a well-tested module that nothing
  reaches type-checks cleanly and breaks no suite. #755 shipped a complete
  renderer no surface called.
- **The guard itself.** Delete it; a still-green suite was never testing it.
- **The assertion's shape.** `[^"]*` cannot contain a quote, so a regex built on
  it passes for reasons unrelated to the behaviour. Assert a parsed result.
- **The defect, before the fix.** Watch the test fail for the stated reason.

Environments ask the same question and cannot automate it: a check that only ever
ran on your machine has not been run. When the surface will not run locally, show
the obstacle is not yours (try `main`), move the proof into a gate that runs
without you, and name what stayed unverified.

## Stop symptom-patching

When you fix what looks like the same defect at a **third** call site, stop and
find the cause. "Zero results means confirmed empty" was patched in three places
before round six found the real cause: a `loading` flag derived from
`fetcher.state`, which reads `idle` before dispatch too, and dispatch is an effect
that never runs during SSR, so both empty-state claims were baked into the server
HTML.

Two patches of one symptom is a coincidence. Three is a missing root cause.
Count shapes rather than files: a guard you keep re-applying somewhere new is
itself the symptom.

## Bug work

A bug is evidence about the design, not only about the line it shows up on.
Small fixes that each make sense on their own pile up into a net of patches that
hides the cause, and that cause - a rule with no single owner, a decision made
in two layers, a pattern the design system never settled - is what limits the
next feature. So every bug answers *why the design let it happen* before any
edit.

**One bug.**

1. Trace the code path to where the wrong value is decided, not where it shows.
2. Name the decision model behind the symptom: which rule governs it, and
   whether that rule has exactly one owner. If two places decide it, the fix
   makes one of them the source of truth. One source of truth beats one more
   flag, guard or special case.
3. Before editing, query the open Work Items (the query under Work items below)
   for rows in the same area or with the same `Cause`, and read the ones that
   might share it.
4. Fix it where the cause lives, with a test that fails before the fix for the
   stated reason (the mutation gate, required for every bug fix).
5. The PR's Root cause section says what the cause was, why it existed (the
   design gap, not just the line) and what else shares it, or where you looked
   and found nothing.
6. The report names a **cause tag**: a few words for the cause (for example
   "fetcher state read as arrival"), reusing an existing `Cause` value from
   Work Items when one fits. The lead sets the `Cause` field from it; sessions
   do not write that field themselves.

**Several bugs** - a backlog pass, or a brief that names more than one:

1. **Survey.** For each, find the code path and why it exists, as above.
2. **Group.** Cluster by shared cause, not by symptom or file. File any new bug
   the survey turns up as its own row.
3. **Report, then wait.** Send the clusters, the cause tag of each, and the fix you
   propose at the level of the cause. A question about a pattern - the design
   system, a UX pattern, how a layer is built - goes to Moritz before any code.
4. **Fix** one cluster per PR once the report is answered.

A bug whose cause turns out to be a product or pattern decision is not fixed by
the session that found it: it becomes a catalogue row naming the decision, and
the symptom fix, if one ships at all, says in its PR that it is a stopgap and
links that row.

## Fix or file

This is the one rule for every finding, from a review round, a drift stop or a
look around while working. Ask first: **would Moritz call this task done
without it?** If not, it is the task. Fix it now, in this diff.

The test behind that question is authorship, not file membership and not size.

| Finding | What happens |
| --- | --- |
| This change introduced it, made it reachable, or its scope promised it and it is not done | Fix it. Which file the fix lands in, and how big it is, does not matter |
| It predates this change: an old gap, an untested branch, code already reviewed | Catalogue row, even when it sits in a file the diff already edits |
| It is a decision or a capability: a product call, a new format, behavior the scope never promised | Catalogue row, even when this change is what raised the question |

Authorship terminates. The set of faults one change introduced is finite and
shrinks every round, so admitting them converges; pre-existing work and new
capability are unbounded, and that is what filing protects against. A fault of
our own making filed as a row is a bug shipped with paperwork attached, and a
one-line fault of our own making is the cheapest edit that will ever exist.

**More than a handful of filed items means misclassification.** Twenty-five
filed items is the signature of file membership or size deciding again. Read the
list back and ask of each whether this change caused it.

What is filed becomes a catalogue row (Work items, below) or a GitHub issue,
never lines in the diff and never a report handed back for triage. The PR says
what was filed and why this change did not cause it.

Deliver the whole scope that was asked for. If part is blocked, finish everything
else in full and say what was left out. Scaling the work down is the user's call.

## Work items

The catalogue is Notion **Vectreal Work Items**, data source
`collection://0d587ec5-ca95-4bd0-91c4-2dc25560ec14`. A row's Status is a claim
about `main`, and only `main` moves it: In review means the PR is open, Shipped
means the merge commit exists. A green suite is neither.

Nothing in the loop owned the close until 2026-09-13, when eight rows in the
sellable-artifact lane still read In review a week after their PRs merged, and
the lane read as a backlog it was not. The fix is the same one the root cause
gets: the state lives in an artifact the loop already produces, the plan, and
the gate that ends plan mode checks for it.

**Plan.** Before presenting a plan, query the open rows and match them against
the scope. Now comes first: work that is not in Now waits unless Moritz moved
it there.

```
SELECT url, Name, Status, Priority, Track, Link
FROM "collection://0d587ec5-ca95-4bd0-91c4-2dc25560ec14"
WHERE Status NOT IN ('Shipped', 'Dropped')
ORDER BY Priority = 'Now' DESC, Rank
```

Read every row the scope names or overlaps, and verify its claim against `main`
before planning on it. A row `main` has already answered is closed on the spot:
Status Shipped, Evidence naming the file and the PR that did it. That is the
cheapest close there is and the one most often skipped, which is how the lane
grew.

The plan ends with a `## Work items` table. `skills-plan-gate.mjs` refuses
`ExitPlanMode` while the plan file has no such heading; a scope with no matching
row writes the heading over the single line `none`.

| Row | Now | After this PR |
| --- | --- | --- |
| [The publisher accepts a hotspot asset URL the server will reject](https://app.notion.com/3d0384e63e678199b234e6d041bcaf9f) | Next / Not started | Shipped |
| [Restrict hotspot payloadUrl to assets the platform serves](https://app.notion.com/3d0384e63e67816e885ae29b33e839bf) | Later / Not started | untouched, named because it shares the parser |

**Start.** On the first edit, rows the plan will implement move to In progress
with the branch URL in Link.

**Close.** When the loop returns clean and the PR is open, every row the diff
implements moves to In review with Link set to the PR and Evidence written in
the catalogue's own form, `Shipped in PR #NNN (sha), D Mon YYYY.` followed by
the file, symbol or test that proves it. Prepend to the existing Evidence
rather than replacing it; the reasoning the row accumulated is why it was
filed. On merge the row moves to Shipped. A row the PR implements only partly
stays open, and its Evidence says what landed and what did not.

The PR body carries the same table under "Work items" with the final state, so
review reads rows and diff together.

**File.** A finding Fix or file sends here becomes a new row with Surface, Track,
Priority and Effort set, and an Evidence sentence naming the PR it was found in
and the file that shows it. Search the open rows first: the second row for one
defect is the cost the plan step exists to avoid.

The status sequence, and what each step needs:

```
plan  ──▶  In progress  ──▶  In review  ──▶  Shipped
 table      first edit,      loop clean,      merge commit,
 in plan    Link = branch    Link = PR,       Evidence names it
                             Evidence written
```

## Git rules

- **Never write git history unless asked.** Commit, push, merge, rebase and tag
  all count. A plan that authorizes PRs for named phases authorizes those phases
  and nothing else. A brief from the lead session that asks for a PR counts as
  asked for that PR's branch, commits and pushes; `vectreal-session` says what
  such a brief does and does not cover.
- **No self-attribution anywhere.** Not in commit messages, not in PR titles or
  bodies, not in branch names. Branches take a conventional prefix describing the
  change: `feat/`, `fix/`, `chore/`, `test/`, `docs/`, `refactor/`, `perf/`,
  `ci/`. A `PreToolUse` hook blocks the common cases, but the hook is a backstop,
  not the rule.
- **Use `git -C <path>` on every git call. Never `cd`.** A `git checkout -b` that
  ran in a worktree while the edits sat in the main repo put a commit on an
  unrelated branch, and it was caught only because `gh pr create` failed.
- **Conventional Commits** for messages. Versioning is Release Please; never
  `nx release`.

## Worktree rules

Worktrees keep pre-bump `node_modules` that disagree with `pnpm-lock.yaml`.
Reinstall before trusting any test result on a dependency-regression bug.

## Merge-order and staleness

- To test whether a branch still holds unique work, use `git merge-tree
  --write-tree` plus GitHub's merged-PR head-ref list. `git diff main...branch`
  is three-dot and measures from the merge base, so it reports every
  squash-merged branch as full of unique work.
- Stacked PRs: merge the base, rebase the child, then merge the child. Merging
  both back to back conflicts.

## Gates

Formatting is a gate and it is the one most often missed, because nothing local
prompts for it:

```bash
npx prettier --check .
```

CI runs exactly that, repo-wide, at `.github/workflows/ci-quality.yaml`. It has
failed a branch nine files at a time after a session of otherwise-green
typecheck, lint and test runs - a class-string edit reorders under the Tailwind
plugin, and nothing else notices.

```bash
pnpm nx run-many --target=typecheck,lint -p vctrl/core,vctrl/hooks,vctrl/viewer,vectreal-platform,shared/utils,shared/components
```

**Six projects, not four.** `shared/utils` and `shared/components` lint on their
own and are missing from the obvious command; an import-order error in a spec
under `shared/` passed a four-project run and failed CI.

```bash
npx vitest run --root .
```

Integration tests need `pnpm nx run vectreal-platform:supabase-start` first, then
`pnpm nx run vectreal-platform:test-integration`.

CI runs `build-ci`, not `build`, plus job-level env vars, so `nx build` passing
locally is not the gate.

**`nx run-many -p <name>` exits 0 when the name matches nothing.** It prints
"No tasks were run" and succeeds, so a typo turns a gate into a no-op that reads
as a pass. The project names are `vectreal-platform`, `shared/components`,
`shared/utils`, `vctrl/core`, `vctrl/hooks`, `vctrl/viewer`, `vctrl/embed`,
`storybook`, `terraform`. Note the slashes: `shared-components` is not a project
and silently covers nothing. Check the task count in the summary against the
number of projects times targets.

After the PR is open, verify the PR and not just the working tree: the diff
contains only the files this step names, and CI is green on the actual PR head.

## Evidence block

Any claim that a phase is done carries:

1. Commands run, with their result.
2. Surfaces validated, including the failure path exercised.
3. What could not be verified, and what stands in for it.
4. What was filed, and why this change did not cause it.
5. Residual risk.

If the evidence is incomplete, report in progress. Report outcomes faithfully: if
tests fail, say so with the output; if a step was skipped, say that.

## Anti-patterns

| Anti-pattern | Replacement |
| --- | --- |
| Review round skipped because the change looks small | Run the loop; #735's worst defect was in a 3-line hook |
| The loop run on a change with no behavior in question | The gate is the review; one pass, then ship |
| A round's findings are rewrites of the previous round's comments | Stop. Prose has no clean state; only behavior does |
| A round fixes a pre-existing gap it happened to notice | Catalogue row. The change did not cause it |
| A fault the change caused, filed because the fix needs an untouched file or looks big | Fix it. Authorship decides, not file membership or size |
| A round files twenty-five items | Re-read them asking what caused each; most are ours |
| Test written after the guard, never mutated | Mutate the line, watch it go red |
| Third patch of one symptom | Find the cause |
| A bug patched where it shows, with no answer to why the design allowed it | Bug work: name the rule's owner first, fix it there |
| A batch of bugs fixed one by one as found | Survey, group by cause, report, then wait |
| Reviewers and fixers running concurrently | Phase barrier |
| Subagent finding applied without checking the code | Verify, then fix |
| Done declared from a green suite | Evidence it is reached, and runs where it ships |
| Out-of-scope fix folded into the diff | Catalogue row, named in the PR |

## Verified claims

Executed by `apps/vectreal-platform/tests/documented-claims.spec.ts` on every
CI run.

```claims
present  .github/workflows/ci-quality.yaml                    prettier --check
exists   .agents/hooks/skills-plan-gate.mjs
present  .agents/hooks/skills-plan-gate.mjs                   planCarriesWorkItems
present  .agents/hooks/skills-invoked.mjs                     export function planCarriesWorkItems
present  .github/pull_request_template.md                     ## Work items
exists   apps/vectreal-platform/tests/agent-hooks.spec.ts
present  .claude/settings.json                                  skills-plan-gate.mjs
present  .github/workflows/ci-quality.yaml                     build-ci
present  .github/pull_request_template.md                       Root cause
present  apps/vectreal-platform/vitest.config.ts               tests/**/*.spec.{ts,tsx}
exists   apps/vectreal-platform/vitest.integration.config.ts
exists   .agents/skills/vectreal-extension-architecture/SKILL.md
exists   .agents/skills/vectreal-brand-ux-design/SKILL.md
```
