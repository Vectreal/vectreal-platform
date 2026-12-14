---
name: vectreal-iterative-delivery
description: 'Use when scoping ambiguous or cross-cutting Vectreal work, for any bug, and when shipping any PR. The Vectreal layer on the general delivery method: the funnel tiers, the gates, the Work Items rules and the PR shape. Triggers: plan, scope, bug, ship, PR, pull request, review, verify, test coverage, commit, branch, worktree, done, ready to merge.'
---

# Vectreal Iterative Delivery

The method (root cause first, cut by concern, Fix or file, the review loop, the
mutation gate, git, the evidence block) is the `delivery` skill; tracking is the
`work-items` skill. Invoke both. This file adds only what is specific to Vectreal.

## Tiers

| Tier | Vectreal surfaces |
| --- | --- |
| 1 | The funnel: save a scene, publish it, mint a key, allow a domain, copy the snippet, authorize the request, serve the manifest and assets |
| 2 | Dashboard, billing, auth UI, the Publisher |
| 3 | Marketing, docs, tooling, skills and agent instructions |

`apps/vectreal-platform/tests/critical-path.spec.ts` holds the funnel as data and
fails when a step loses its guard. It is the tier-1 list.

## Bugs

The PR template's Root cause section has three lines: why it existed (the design
gap, not the line), what shares the cause, and the test that fails before the
fix. Before editing, query the open Work Items for rows in the same area or with
the same `Cause`. The report names a cause tag, reusing an existing `Cause`
value when one fits; the lead sets the field, sessions do not.

## Work Items

The catalogue is the Notion **Vectreal Work Items** database, data source
`collection://0d587ec5-ca95-4bd0-91c4-2dc25560ec14`. Moritz owns priority and
rank. `skills-plan-gate.mjs` refuses `ExitPlanMode` until this skill has run and
the plan carries a `## Work items` heading.

## Plan review

The method is the `delivery` skill's Plan review. `skills-plan-gate.mjs` also
refuses `ExitPlanMode` until the plan carries a `## Plan review` heading. Under
that heading, list what the review changed and what was rejected and why, or
write the one line `none: <reason>` for a fix too small to need a review.

The prior art to name in the reviewer brief, by area:

| Area | Compare with |
| --- | --- |
| Editing a model in the Publisher | Sketchfab 3D settings, Babylon.js Inspector, PlayCanvas editor, three.js editor, Spline, Unreal material instances, USD layering |
| Baking, lighting, shadows | Unity Progressive Lightmapper, Unreal GPU Lightmass, Blender Cycles bake, Bakery, three.js ProgressiveLightMap |
| Optimizing and delivering models | glTF-Transform, gltfpack, Khronos glTF validator, model-viewer |
| Editor interaction | Figma and Linear: undo, keyboard, instant feedback |

## Gates

Run before pushing, from the repository root:

```bash
git fetch origin main
pnpm nx format:check --base=origin/main
pnpm nx affected -t lint,typecheck,test --base=origin/main
```

The gate runs what the diff can reach, by the project graph and each target's
declared inputs, and takes everything else from the Nx cache. A second round
after a small fix costs seconds, not the whole suite.

- **While iterating,** run the narrowest check: one spec with
  `pnpm test:brief <path>`, or one project with `pnpm nx test <project>`. The
  gate runs before each push.
- **Format** checks changed, uncommitted and untracked files. CI checks the whole
  tree (`.github/workflows/ci-quality.yaml`), so run `npx prettier --check .`
  after changing `.prettierrc*` or `.prettierignore`, or bumping prettier or a
  prettier plugin: those reformat files the diff never touched.
- **A spec that reads a file outside its project** needs that file declared as
  an input (`repoContracts` in `nx.json`), or `nx affected` never reruns it.
  `tests/repo-contract-inputs.spec.ts` fails when an app spec reads an
  undeclared repo file. The nightly CI run, uncached and over everything, is the
  backstop for what that spec cannot see.
- **Never `nx reset` to fix a test.** Every worktree shares one Nx cache, and a
  reset empties it for all of them. For a dependency bug, `pnpm install`, then
  the one target with `--skip-nx-cache`. Reset only when the project graph
  itself fails to build.
- **Coverage runs in CI only.** A failure that shows only there (a 5 s timeout,
  a reporter crash) reproduces locally with `--coverage.enabled=true` on that
  spec or project.
- **The Python runtime** (`img-to-3d-runtime`) is in scope whenever shared
  config changes, and its tests need `uv`. Without it, add
  `--exclude=img-to-3d-runtime` and say so in the PR; CI runs it.
- **CI builds `build-ci`, not `build`**, with job-level env vars, and runs
  `check-size`. Run them locally only when the change touches a bundle or a
  budget.
- **Integration tests** need `pnpm nx run vectreal-platform:supabase-start`, then
  `pnpm nx run vectreal-platform:test-integration`.

After the PR is open, check its diff holds only the files this step names and CI
is green on the actual head.

## Verified claims

Executed by `apps/vectreal-platform/tests/documented-claims.spec.ts` on every
CI run.

```claims
present  .github/workflows/ci-quality.yaml                    prettier --check
present  .github/workflows/ci-quality.yaml                     build-ci
present  .github/workflows/ci-quality.yaml                    nx affected -t lint,typecheck,test
present  nx.json                                              "repoContracts"
exists   apps/vectreal-platform/tests/repo-contract-inputs.spec.ts
exists   .agents/hooks/skills-plan-gate.mjs
present  .agents/hooks/skills-plan-gate.mjs                   planCarriesWorkItems
present  .agents/hooks/skills-invoked.mjs                     export function planCarriesWorkItems
present  .agents/hooks/skills-plan-gate.mjs                   planCarriesReview
present  .agents/hooks/skills-invoked.mjs                     export function planCarriesReview
present  .claude/settings.json                                  skills-plan-gate.mjs
exists   apps/vectreal-platform/tests/agent-hooks.spec.ts
exists   apps/vectreal-platform/tests/critical-path.spec.ts
present  .github/pull_request_template.md                     ## Work items
present  .github/pull_request_template.md                       Root cause
present  package.json                                          "test:brief"
exists   apps/vectreal-platform/vitest.integration.config.ts
exists   .agents/skills/vectreal-extension-architecture/SKILL.md
exists   .agents/skills/vectreal-brand-ux-design/SKILL.md
```
