# Vectreal Platform

[![Vectreal Platform Banner](/assets/vectreal-banner-l.webp)](https://vectreal.com)

_Deployment Actions_  
[![Staging Deployment](https://img.shields.io/github/actions/workflow/status/vectreal/vectreal-platform/cd-platform-staging.yaml?logo=github&label=Staging%20Deployment&color=fc6c18)](https://github.com/Vectreal/vectreal-platform/actions)
[![Production Deployment](https://img.shields.io/github/actions/workflow/status/vectreal/vectreal-platform/cd-platform-production.yaml?logo=github&label=Production%20Deployment&color=fc6c18)](https://github.com/Vectreal/vectreal-platform/actions)

_See the viewer_  
[![Storybook](https://img.shields.io/badge/Storybook-viewer-fc6c18?logo=storybook)](https://www.chromatic.com/library?appId=672b9522ee5bda25942a731c)

_NPM packages_  
[![NPM CORE](https://img.shields.io/npm/dm/%40vctrl%2Fcore?logo=npm&label=%40vctrl/core)](https://npmjs.com/package/@vctrl/core)
[![NPM Hooks](https://img.shields.io/npm/dm/%40vctrl%2Fhooks?logo=npm&label=%40vctrl/hooks)](https://npmjs.com/package/@vctrl/hooks)
[![NPM Viewer](https://img.shields.io/npm/dm/%40vctrl%2Fviewer?logo=npm&label=%40vctrl/viewer)](https://npmjs.com/package/@vctrl/viewer)
[![NPM Embed](https://img.shields.io/npm/dm/%40vctrl%2Fembed?logo=npm&label=%40vctrl/embed)](https://npmjs.com/package/@vctrl/embed)

---

Vectreal is an open platform for preparing, managing, and publishing 3D content for the web.

This monorepo contains the full platform app, reusable React packages, shared libraries, and infrastructure code used to run Vectreal in production.

[![Vectreal Platform Publisher Demo](/assets/publisher-demo.gif)](https://vectreal.com)

Built on [Three.js](https://github.com/mrdoob/three.js), [React Three Fiber](https://github.com/pmndrs/react-three-fiber), [glTF-Transform](https://gltf-transform.dev), [Supabase](https://supabase.com), and [Nx](https://nx.dev).

## Quick Links (External)

- [Documentation](https://vectreal.com/docs)
- [Getting Started](https://vectreal.com/docs/getting-started)
- [Open Publisher](https://vectreal.com/publisher)
- [Storybook](https://www.chromatic.com/library?appId=672b9522ee5bda25942a731c)
- [Discord community](https://discord.gg/A9a3nPkZw7)
- [Changelog](https://github.com/Vectreal/vectreal-platform/blob/main/CHANGELOG.md)

## What Is In This Repo

| Area             | Path                      | Purpose                                                                                 |
| ---------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| Platform app     | `apps/vectreal-platform/` | Full-stack React Router v7 app with SSR, auth, dashboard, publisher, and preview routes |
| Viewer package   | `packages/viewer/`        | `@vctrl/viewer` React 3D viewer component                                               |
| Hooks package    | `packages/hooks/`         | `@vctrl/hooks` browser-side loading, optimization, and export hooks                     |
| Core package     | `packages/core/`          | `@vctrl/core` isomorphic model processing pipeline (Node.js, browser, Web Worker)       |
| Embed package    | `packages/embed/`         | `@vctrl/embed` framework-agnostic SDK for controlling embedded 3D scenes                 |
| SDK package      | `packages/sdk/`           | `@vctrl/sdk` typed client and zod schemas for the `/api/v1` agent API                   |
| CLI package      | `packages/cli/`           | `@vctrl/cli` the `vectreal` command and its MCP server for agents                       |
| Claude Code plugin | `plugins/vectreal/`     | The `vectreal` plugin customers install with `claude plugin marketplace add Vectreal/vectreal-platform`: the `@vctrl/cli` MCP server and a publishing skill. `.claude-plugin/marketplace.json` lists it |
| Shared libraries | `shared/`                 | Shared UI components and utilities                                                      |
| Infrastructure   | `terraform/`              | Cloudflare DNS, Turnstile widgets, and Fly.io secret sync scripts                       |

## Documentation Map

| Section                                                        | What you will find                                              |
| -------------------------------------------------------------- | --------------------------------------------------------------- |
| [Getting Started](https://vectreal.com/docs/getting-started)   | Your first model in the publisher, with no install or account   |
| [Guides](https://vectreal.com/docs/guides/upload)              | Upload, optimize, publish, and embed workflows                  |
| [Package Reference](https://vectreal.com/docs/packages/viewer) | API docs for `@vctrl/viewer`, `@vctrl/hooks`, `@vctrl/core`, and `@vctrl/embed` |
| [Run It Yourself](https://vectreal.com/docs/self-hosting)      | Local setup, Fly.io deployment, Terraform, and CI/CD             |
| [Contributing](https://vectreal.com/docs/contributing)         | Branching, commits, testing, and PR process                     |

## Workflows And Package Reference

Use these links to move between product workflows and the package APIs behind them.

| Workflow guide                                                           | Package reference                                                                                                    | Source README                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Uploading Models](https://vectreal.com/docs/guides/upload)              | [@vctrl/hooks](https://vectreal.com/docs/packages/hooks)                                                             | [packages/hooks/README.md](https://github.com/Vectreal/vectreal-platform/blob/main/packages/hooks/README.md)                                                                                                                 |
| [Optimizing & Configuring](https://vectreal.com/docs/guides/optimize)    | [@vctrl/hooks](https://vectreal.com/docs/packages/hooks), [@vctrl/viewer](https://vectreal.com/docs/packages/viewer) | [packages/hooks/README.md](https://github.com/Vectreal/vectreal-platform/blob/main/packages/hooks/README.md), [packages/viewer/README.md](https://github.com/Vectreal/vectreal-platform/blob/main/packages/viewer/README.md) |
| [Publishing & Embedding](https://vectreal.com/docs/guides/publish-embed) | [@vctrl/viewer](https://vectreal.com/docs/packages/viewer), [@vctrl/core](https://vectreal.com/docs/packages/core)   | [packages/viewer/README.md](https://github.com/Vectreal/vectreal-platform/blob/main/packages/viewer/README.md), [packages/core/README.md](https://github.com/Vectreal/vectreal-platform/blob/main/packages/core/README.md)   |
| [Deployment](https://vectreal.com/docs/self-hosting/deployment)            | [@vctrl/core](https://vectreal.com/docs/packages/core)                                                               | [app/routes/docs/self-hosting/deployment.mdx](https://github.com/Vectreal/vectreal-platform/blob/main/apps/vectreal-platform/app/routes/docs/self-hosting/deployment.mdx)                                                        |

## Local Development

The local setup below matches the platform documentation in [Installation](https://vectreal.com/docs/self-hosting/installation).

### 1. Clone the repository

```bash
git clone https://github.com/Vectreal/vectreal-platform.git
cd vectreal-platform
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment variables

```bash
cp .env.development.example .env.development
```

The main variables required for local development are:

| Variable             | Description                                                  |
| -------------------- | ------------------------------------------------------------ |
| `SUPABASE_URL`       | Local Supabase API URL, usually `http://localhost:54321`     |
| `SUPABASE_KEY`       | Supabase anon key from `supabase status`                     |
| `SUPABASE_SECRET_KEY`| Supabase service-role key, used server-side for asset storage |
| `DATABASE_URL`       | PostgreSQL connection string for the local Supabase database |
| `SEND_EMAIL_HOOK_SECRET` | Auth email hook secret. Ships blank in the example file and Supabase will not start without it |

`CSRF_SECRET` is not in the example file and is optional locally: outside production the app falls back to a development value. Set it in production.

Model assets are stored in Supabase Storage (the `assets` bucket), which is created automatically on first upload. `SUPABASE_URL`, `SUPABASE_KEY` and `SUPABASE_SECRET_KEY` are printed by the `supabase-start` target in the next step.

### 4. Start the local Supabase stack

```bash
pnpm nx run vectreal-platform:supabase-start
pnpm nx run vectreal-platform:supabase-db-reset
```

This starts local Postgres, Auth, Storage, and Studio, then applies the baseline schema.

The Supabase project lives at `apps/vectreal-platform/supabase/`, so go through the Nx target rather than calling the CLI from the repo root, where it would not find `config.toml`.

### 5. Start the platform app

```bash
pnpm nx dev vectreal-platform
```

Open [http://localhost:4200](http://localhost:4200).

### 6. Verify the setup

1. Open the home page.
2. Create an account at `/sign-up`.
3. Complete onboarding and confirm you land in the dashboard.
4. Upload a model in the Publisher to verify the full asset pipeline.

## Your First Model

The documented end-to-end workflow is:

1. Open the Publisher at [https://vectreal.com/publisher](https://vectreal.com/publisher).
2. Upload a model: GLB, a glTF bundle, STL, FBX, or an OBJ with its `.mtl` and textures.
3. Adjust quality, lighting, and camera settings.
4. Save the scene to your account.
5. Publish it to generate a stable embed URL.
6. Copy the iframe snippet into your application.

Full walkthrough: [Your First Model](https://vectreal.com/docs/getting-started).

## Architecture Overview

The monorepo is organized into three layers:

```text
vectreal-platform/
├── apps/vectreal-platform/   # Full-stack React Router v7 app (this site)
├── packages/
│   ├── viewer/               # @vctrl/viewer: React 3D viewer component
│   ├── hooks/                # @vctrl/hooks: browser-side loading and optimization hooks
│   ├── core/                 # @vctrl/core: isomorphic model processing
│   └── embed/                # @vctrl/embed: SDK for controlling embedded scenes
├── shared/
│   ├── components/           # Shared Radix UI component library
│   └── utils/                # Shared utility functions
└── terraform/                # Cloudflare DNS + Turnstile, Fly.io secret sync
```

The platform app uses:

- React Router v7 in framework mode with SSR
- Supabase for authentication, database, and asset storage
- Drizzle ORM for type-safe SQL access
- `@vctrl/viewer` and `@vctrl/hooks` for the in-browser 3D pipeline

## Package Overview

| Package         | Description                                                      | Docs                                                     |
| --------------- | ---------------------------------------------------------------- | -------------------------------------------------------- |
| `@vctrl/viewer` | Ready-to-use React 3D viewer component                           | [Viewer docs](https://vectreal.com/docs/packages/viewer) |
| `@vctrl/hooks`  | Browser-side hooks for loading, optimizing, and exporting models | [Hooks docs](https://vectreal.com/docs/packages/hooks)   |
| `@vctrl/core`   | Isomorphic (Node.js + browser) loading, optimization, and export utilities | [Core docs](https://vectreal.com/docs/packages/core)     |
| `@vctrl/embed`  | Framework-agnostic SDK for controlling embedded 3D scenes         | [Embed docs](https://vectreal.com/docs/packages/embed)   |
| `@vctrl/sdk`    | Typed client and zod schemas for the `/api/v1` agent API          | [SDK docs](https://vectreal.com/docs/packages/sdk)       |
| `@vctrl/cli`    | The `vectreal` command and its MCP server for Claude Code, Cursor and VS Code | [CLI docs](https://vectreal.com/docs/agents/cli) |

## Deployment

Vectreal is deployed on [Fly.io](https://fly.io) (region `fra`) via GitHub Actions, which builds a Docker image and deploys it with `flyctl`. Cloudflare fronts DNS, caching, and Turnstile bot protection; Terraform manages the Cloudflare configuration. Application secrets are synced to Fly.io from your local `.env.development`.

Cloudflare infrastructure and Fly.io secret setup:

```bash
cd terraform
./scripts/apply-infrastructure.sh          # apply Cloudflare DNS + Turnstile config
./scripts/setup-fly-secrets.sh --env prod  # sync Fly.io app secrets
```

Database migration flow:

```bash
pnpm nx run vectreal-platform:drizzle-generate
pnpm nx run vectreal-platform:supabase-db-push-staging
pnpm nx run vectreal-platform:supabase-db-push-prod
```

High-level deployment docs: [https://vectreal.com/docs/self-hosting/deployment](https://vectreal.com/docs/self-hosting/deployment)  
Canonical infrastructure details: [terraform/README.md](https://github.com/Vectreal/vectreal-platform/blob/main/terraform/README.md)

## Contributing

We welcome contributions across code, docs, fixes, and performance improvements.

- Start with [Contributing](https://vectreal.com/docs/contributing)
- Read [CONTRIBUTING.md](https://github.com/Vectreal/vectreal-platform/blob/main/CONTRIBUTING.md)
- Follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
- Update docs whenever you change a public API, route, or environment variable

Useful development commands:

```bash
pnpm nx affected --target=lint
pnpm nx affected --target=test
pnpm nx test vectreal-platform
```

## Community

- Website: [https://vectreal.com](https://vectreal.com)
- Discord: [https://discord.gg/A9a3nPkZw7](https://discord.gg/A9a3nPkZw7)
- GitHub Discussions: [https://github.com/Vectreal/vectreal-platform/discussions](https://github.com/Vectreal/vectreal-platform/discussions)
- GitHub Issues: [https://github.com/Vectreal/vectreal-platform/issues](https://github.com/Vectreal/vectreal-platform/issues)
- X: [https://x.com/vectreal](https://x.com/vectreal)
- Email: [info@vectreal.com](mailto:info@vectreal.com)

## License

GNU Affero General Public License v3.0.

See [LICENSE.md](https://github.com/Vectreal/vectreal-platform/blob/main/LICENSE.md).
