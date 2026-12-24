---
name: vectreal-extension-architecture
description: 'Use when extending the Vectreal platform: adding or changing routes, loaders, actions, resource routes, domain modules, repositories, services, permissions, or the client/server boundary in React Router v7 framework mode. Triggers: route, loader, action, fetcher, resource route, API endpoint, authorization, permission, role check, Drizzle, repository, service, .server.ts, RLS, client/server split, Nx target.'
---

# Vectreal Extension Architecture

## Authorization: read this before writing any access check

**Postgres RLS is inert for application traffic.** `app/db/client.ts` connects
with a plain `DATABASE_URL` and never issues `set local role`, so `auth.uid()`
is null on every app query and every policy is bypassed.

The policies are real. They are declared with `pgPolicy` across
`app/db/schema/**` and built from predicate helpers in `app/db/schema/rls.ts`:
`isUserSelf`, `isOrganizationMember`, `isOrganizationAdmin`, `canAccessProject`.
Those names read exactly like the authorization helpers you are looking for,
which is the trap. They compile to SQL that never runs for a request. Calling one
from application code produces a check that always passes.

An access check written against RLS is therefore not an access check. The single
authorization mechanism that runs is the role table in
`app/lib/domain/dashboard/dashboard-operations.ts`.

Server side, resolve the actor and assert:

```ts
const membership = await resolveSceneMembership(sceneId, user.id)  // .server.ts
assertDashboardPermission('scene:delete', membership)
```

`resolveProjectMembership`, `resolveSceneMembership` and
`resolveSceneFolderMembership` live in `dashboard-permissions.server.ts`
alongside `assertDashboardPermission`.

Which projects a person can open is decided in one place, `visibleProjects`
(`app/lib/domain/access/visible-projects.server.ts`). A query that lists
projects, or what is in them, for a person joins it on the project id. Never
join `organization_memberships` for that; `tests/table-access.spec.ts` fails.

Client side, `dashboard-operations.ts` is pure and client-safe, so components
call `canPerformDashboardOperation` directly to gate affordances. Loaders ship a
`DashboardCapabilityMap` built by `buildDashboardCapabilities`
(`dashboard-capabilities.ts`).

Adding an operation means adding it to the `DashboardOperation` union **and** to
`DASHBOARD_OPERATION_ROLES`. That map is a total `Record`, so a missing rule is a
compile error rather than a silent allow. Never hand-roll a role comparison.

**Report a non-member as 404, not 403,** on anything keyed by an id the actor
may not know. A 403 confirms the id exists, which turns the endpoint into an id
oracle. This is not yet uniform in the repo: `ApiResponse.forbidden` has 16 call
sites, correctly for CSRF and cross-origin rejection (which reveal no id) and
questionably on a few scene routes. Follow the rule on new code; do not copy the
nearest existing example.

## Non-negotiables

1. Server-only modules end in `.server.ts` and are never imported from a client
   component, a shared hook, or anything that reaches the browser bundle.
2. Drizzle queries live in repository modules. Cross-repository workflows live
   in services. Route modules stay thin: parse, authorize, call, respond.
3. Route composition follows access and layout boundaries first, file
   convenience second. Routes are declared in `app/routes.tsx`, not file-based.
4. Plan, entitlement, billing-state and consent identifiers come from
   `app/constants/plan-config.ts` (consent: `app/lib/consent/consent-cookie.ts`).
   Add to the owning type first so every missing case fails to compile.
5. Migrations come only from `pnpm nx run vectreal-platform:drizzle-generate`
   after a schema edit. Hand-authoring one desynchronizes the meta snapshot.

## Framework-mode traps that have cost real time here

**`fetcher.state === 'idle'` does not mean "finished".** It is also the state
before any request is dispatched. If dispatch happens in an effect, it never runs
during SSR, so a `loading` flag derived from `state` is false in the server HTML
and any "no results" branch behind it gets baked into the response. Derive
loaded-ness from the data instead:

```ts
const hasLoaded = fetcher.data !== undefined
```

This shipped three separate symptom fixes before the cause was found. When you
patch the same defect at a third call site, stop and find the cause.

**State that records a *choice* rarely answers whether that choice is in
effect.** `activeComposeTool` is never null and does not change when its panel
closes, so three call sites combined it with `showSidebar` by hand and a fourth
forgot - leaving an editing gizmo live after its tool had closed. Derive the
question once, and name the derivation for the question rather than the field.

**StrictMode double-invokes mount effects**, not update effects. A ref guard
around a load-once or submit-once effect exists for that reason alone. Say so in
a comment, or the next reader deletes it.

**A route module cannot be imported by a test.** `getDbClient()` runs at module
scope and throws `Missing DATABASE_URL`. Put logic a test needs to reach in a
pure module with no db import and no `.server` suffix, and have the route call
it. `app/lib/domain/scene/scene-route-params.ts` is the pattern.

## Recipe: a new resource route

1. Register it in `app/routes.tsx` under the API block:
   `route('api/projects/:projectId/api-keys', './routes/api/projects.$projectId.api-keys.ts')`
2. Loader: `getAuthUser` or `loadAuthenticatedUser` → `resolveProjectMembership`
   → `canPerformDashboardOperation` / `assertDashboardPermission`.
3. Action: `ensureValidCsrfFormData` (`app/lib/http/csrf.server.ts`) before any
   mutation.
4. Respond through `ApiResponse.*` from `@shared/utils`. The envelope is
   `{ success: true, data }` or `{ success: false, error, quota? }`.
5. Do not write code to forward the session cookie. `sessionCookieMiddleware`
   (`app/lib/sessions/session-cookie-middleware.ts`) runs on root and puts every
   cookie Supabase wrote during the request on whatever response it ends with,
   resource routes and thrown errors included. Older routes still pass
   `getAuthUser`'s headers into a response; the middleware skips a cookie that
   is already present, so that is redundant, not a pattern to copy.

## Recipe: a dashboard mutation

Create, rename, move and delete for projects, folders and scenes already have a
home: `POST /api/dashboard/mutations`. The contract is in
`dashboard-mutations.ts`, execution in `dashboard-mutations.server.ts`, the
client hook is `useDashboardMutations`. The server recomputes the required tier
itself, so nothing client-supplied is trusted. Destructive confirmations come
from `planDeleteConfirmation` rendered by `ConfirmDestructiveDialog`.

Do not add a parallel endpoint for a fifth verb on these entities. Extend the
contract.

## Project manifests

Every project's `package.json` must declare what its own source imports, at the
installed version. pnpm resolves an undeclared import by walking up to the root
`node_modules`, so a wrong manifest still builds, which is how `@vctrl/core` came
to publish `three@^0.177.0` while the repo built against 0.185.1.

`@nx/dependency-checks` enforces this and `--fix` writes the correction,
including `catalog:`. Trust it over hand-editing. A package that deliberately
bundles a dependency declares that as an `ignoredDependencies` entry in
`eslint.config.mts` with a reason.

The build enforces the other direction. The published `@vctrl/*` configs never
list externals by hand: `manifestExternals` in `vite.library.mts` externalizes
exactly what `dependencies` and `peerDependencies` declare, subpaths included,
and fails the build when a declared package is inlined anyway. A hand-written
name list is how `@vctrl/viewer@1.0.0` shipped React's JSX runtime inlined:
`react/jsx-runtime` is not `react`. Declare a package to keep it out of the
build; anything undeclared, or only a `devDependency`, is bundled. `pnpm
publish` rewrites `workspace:` and `catalog:` ranges while packing, from the
directory each package names in `publishConfig.directory`.

## Billing flow

`orgSubscriptions` is the single source of truth for plan state, and
`syncSubscriptionFromStripe()` upserts it by `organizationId`.

- Checkout (`app/routes/api/billing/checkout.ts`) answers `{ redirectUrl }`. An
  org with `billingState === 'active'` and a `stripeSubscriptionId` is updated
  in place with `stripe.subscriptions.update()` (proration); anything else gets
  a Stripe Checkout session.
- The success page (`billing-upgrade-success.tsx`) takes `?session_id=` for the
  Checkout path, which calls `syncCompletedCheckout()`, or
  `?plan_id=&billing_period=&from_plan=` for the direct update, where the
  database is already synced.
- Webhooks arrive at `app/routes/api/billing/webhook.ts` and delegate to
  `processStripeWebhookEvent` in
  `app/lib/domain/billing/stripe-webhook-processor.server.ts`, as the async
  fallback.

## Plan limits: count the rows, never a usage counter

Enforce with `assertWithinQuota` (`app/lib/domain/billing/quota-enforcement.server.ts`),
which takes a `measure` callback and counts the rows the limit describes:

```ts
await assertWithinQuota({
	organizationId,
	limitKey: 'projects_total',
	measure: async () => {
		const [row] = await db
			.select({ total: count() })
			.from(projects)
			.where(eq(projects.organizationId, organizationId))
		return row?.total ?? 0
	},
	message: ({ limit }) => `Project limit reached for your plan (${limit}).`
})
```

`getQuotaLimit` is the half that always worked: it reads plan config and merges
`org_limit_overrides`, and a `null` result means unlimited. Only the usage side
was inert.

Three things the guards get wrong when written from memory:

1. **Measure the organization that will own the row**, not the caller's own.
   `targetProjectId` can name a project in an organization the caller was
   invited into.
2. **Filter what the limit means.** `api_keys_per_org` counts keys where
   `revoked_at is null`, or an organization stays at its ceiling forever after a
   rotation.
3. **The guard and the meter must run the same query.** `folders_total` counts
   `scene_folders`; the storage sum walks `folders`. Two tables, one word apart.

None of these guards shares a transaction with the insert it protects, so a test
that only asserts the thrown message passes just as happily when the row was
written anyway. Assert the count too.

**A guard that starts working needs its caller checked.** `QuotaExceededError`
was unthrowable while the guards ran on `checkQuota`, so callers were written
without a branch for it and nothing noticed. When `org_seats` began counting
rows, the invite route's catch fell through to its generic handler and answered
a seat refusal with 500 and no upgrade path. Any route that reaches a guard has
to map the refusal: `ApiResponse.quotaExceeded` on an API route, a 403 with the
quota fields on a page action.

## Anti-patterns

| Anti-pattern | Replacement |
| --- | --- |
| Access check that relies on RLS, `auth.uid()`, or a hand-written role comparison | `assertDashboardPermission` against the operation table |
| Quota guard reading a usage counter rather than the rows | `assertWithinQuota`, counting the rows the limit describes |
| 403 for a resource the actor cannot see | 404, so ids cannot be enumerated |
| Drizzle query inside a route module | Repository function, called through a service when it spans repositories |
| Shared abstraction created for one current caller | Explicit local code until a second caller exists |
| `loading` derived from `fetcher.state` | `hasLoaded` derived from `fetcher.data !== undefined` |
| Logic a test needs, placed in a route or `.server.ts` module | Pure module with no db import |
| New endpoint for an entity `/api/dashboard/mutations` already owns | Extend the mutation contract |

## Gates

`vectreal-iterative-delivery` owns them, including the trap: a project name
matching nothing still exits 0, so a typo turns a gate into a silent pass.

## Source of truth

- `AGENTS.md`
- `apps/vectreal-platform/app/routes.tsx`
- `apps/vectreal-platform/app/lib/domain/dashboard/dashboard-operations.ts`
- `apps/vectreal-platform/app/lib/domain/dashboard/dashboard-permissions.server.ts`
- `apps/vectreal-platform/app/constants/plan-config.ts`
- `apps/vectreal-platform/app/db/client.ts` (read it before trusting any claim
  about RLS)

## Verified claims

Executed by `apps/vectreal-platform/tests/documented-claims.spec.ts` on every
CI run. If one fails, either the code moved and this skill is now lying, or the
invariant genuinely broke. Both need a human.

```claims
absent   apps/vectreal-platform/app/db/client.ts                                            set local role
present  apps/vectreal-platform/app/db/client.ts                                            Missing DATABASE_URL
present  apps/vectreal-platform/app/db/schema/rls.ts                                        isOrganizationMember
present  apps/vectreal-platform/app/db/schema/rls.ts                                        canAccessProject
present  apps/vectreal-platform/app/lib/domain/access/visible-projects.server.ts            export function visibleProjects
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-permissions.server.ts    assertDashboardPermission
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-permissions.server.ts    resolveProjectMembership
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-permissions.server.ts    resolveSceneMembership
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-permissions.server.ts    resolveSceneFolderMembership
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-operations.ts            canPerformDashboardOperation
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-operations.ts            DASHBOARD_OPERATION_ROLES
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-capabilities.ts          buildDashboardCapabilities
present  apps/vectreal-platform/app/lib/domain/dashboard/dashboard-capabilities.ts          DashboardCapabilityMap
present  apps/vectreal-platform/app/lib/http/csrf.server.ts                                 ensureValidCsrfFormData
present  apps/vectreal-platform/app/root.tsx                                                 sessionCookieMiddleware,
present  shared/utils/src/lib/api.utils.ts                                                  success: true, data
exists   apps/vectreal-platform/app/lib/domain/scene/scene-route-params.ts
present  apps/vectreal-platform/app/routes.tsx                                              api/dashboard/mutations
present  eslint.config.mts                                                                  dependency-checks
present  apps/vectreal-platform/app/lib/domain/billing/quota-enforcement.server.ts        export async function assertWithinQuota
present  apps/vectreal-platform/app/lib/domain/scene/server/scene-folder-repository.server.ts  assertFolderQuota
present  apps/vectreal-platform/app/lib/domain/project/project-repository.server.ts       limitKey: 'projects_total'
present  apps/vectreal-platform/app/lib/domain/organization/organization-repository.server.ts  limitKey: 'org_seats'
present  apps/vectreal-platform/app/lib/domain/scene/server/scene-upload.operations.server.ts    limitKey: 'scenes_total'
present  apps/vectreal-platform/app/routes/dashboard-page/organizations.$organizationId.tsx  error instanceof QuotaExceededError
```
