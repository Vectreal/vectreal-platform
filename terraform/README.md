# Vectreal Platform - Infrastructure as Code

This directory contains the Terraform configuration for the Vectreal Platform. Terraform manages the **Cloudflare** side of the stack; the application itself runs on **Fly.io** and its data/storage lives in **Supabase**.

## What Terraform manages

All resources live in `cloudflare.tf` and are gated behind the `enable_cloudflare` flag (set `cloudflare_account_id` and a valid `cloudflare_api_token` to enable):

| Resource              | Purpose                                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Turnstile widgets** | Bot-protection widgets for production and staging (`cloudflare_turnstile_widget`)                                                                                                                                                    |
| **DNS records**       | CNAMEs pointing `vectreal.com`, `www`, and `staging` at the Fly.io apps; MX records (Google Workspace + SES); SPF/DKIM/DMARC and verification TXT records; Fly.io `_acme-challenge` / `_fly-ownership` records for custom-domain TLS |
| **Cache rules**       | Edge caching ruleset - immutable `/assets/*` cached for 1 year, anonymous public SSR pages respect origin cache headers, all app/auth routes fail-closed                                                                             |
| **Legacy redirect**   | `core.vectreal.com` → `vectreal.com` (301)                                                                                                                                                                                           |

DNS records additionally require `cloudflare_zone_id` to be set.

### What Terraform does NOT manage

- Fly.io apps and deployments (see `apps/vectreal-platform/fly.toml` and the [Deployment docs](https://vectreal.com/docs/self-hosting/deployment))
- Supabase project, database, and storage
- Application secrets (synced to Fly.io by `scripts/setup-fly-secrets.sh`)
- The public GCS bucket `environment-maps`, which hosts the HDR environment maps every scene loads. Its objects' encoding and caching are set by `scripts/compress-environment-maps.sh`

There are no GCP resources (Cloud Run, GCS buckets, Artifact Registry, IAM, service accounts) provisioned by this configuration.

## Quick Start

### Prerequisites

- [Terraform](https://www.terraform.io/downloads.html) >= 1.0
- A Cloudflare account managing the `vectreal.com` zone, with an API token that can edit Turnstile, DNS, zone rulesets (the cache ruleset), and page rules
- A populated `.env.development` at the repo root (for the Fly.io secret sync)

### 1. Configure variables

```bash
cp terraform.tfvars.example terraform.tfvars
# Fill in:
#   cloudflare_account_id
#   cloudflare_api_token
#   cloudflare_zone_id     (required for DNS records)
```

### 2. Apply the Cloudflare configuration

```bash
pnpm nx run terraform:plan-infrastructure    # init + validate + plan
pnpm nx run terraform:apply-infrastructure   # runs scripts/apply-infrastructure.sh
```

### 3. Sync Fly.io app secrets and the Supabase auth hooks

`scripts/setup-fly-secrets.sh` (a) sets Fly.io app secrets via `fly secrets set`
and (b) syncs both Supabase auth hooks through the Management API: the
`send_email` hook URI and signing secret, and the `custom_access_token` hook
(the Postgres function from migration 0028). The token hook is switched on only
where that function exists, because Auth fails every token while the hook names
a missing function; elsewhere the run reports it as a failure.

The same run owns the OAuth 2.1 server the agent CLI signs in through. It is
switched on exactly where the token hook is, with Auth sending the browser to
`/oauth/consent` and dynamic client registration off, and the run ensures the
CLI's public `Vectreal CLI` client exists with its three fixed loopback redirect
URIs (through the project's Auth admin API, so it needs `SUPABASE_URL` and
`SUPABASE_SECRET_KEY`). The app finds that client by name to serve
`GET /api/v1/cli/client`, so its generated id is never copied anywhere.

Nothing about the hosted hooks, the OAuth server or the CLI client is set by
hand in the dashboard. A value changed there is drift, and `verify` reports it.

**Prefer the workflow.** `CD - Sync Platform Secrets`
(`.github/workflows/cd-platform-secrets.yaml`) runs it against one environment
at a time, reading values from that GitHub Environment rather than from anyone's
laptop, and inheriting whatever protection rules the Environment carries.

| Mode | What it does |
| --- | --- |
| `stage` | Writes the secrets with `--stage`. The app keeps running the old values until the next deploy applies them. The default, because a routine rotation should not bounce production. |
| `immediate` | Writes and restarts now. For an urgent rotation, such as a leaked key. |
| `verify` | Read-only, and a gate: exits non-zero when a *required* secret is missing, when either auth hook is disabled, when the `send_email` URI does not match `APPLICATION_URL` or the `custom_access_token` URI does not name its function, or when that function is missing, when the OAuth server is off, its consent path drifted or dynamic registration is on, or when the CLI client is missing or its redirect URIs drifted. An optional secret that is unset warns and passes, matching what the sync does with it. |

Rotating a value is: change it in the GitHub Environment, run the workflow.

Adding one is a PR, and the name goes in two places:

1. `FLY_SECRETS_REQUIRED` or `FLY_SECRETS_OPTIONAL` in the manifest at the top
   of `scripts/setup-fly-secrets.sh`. Validation, `--verify` and the sync all
   read those arrays, so one entry covers all three. A feature switch
   (`app/lib/server-switches.server.ts`) goes in `FLY_SWITCHES` instead, and in
   no other array.
2. The `env:` block of `.github/workflows/cd-platform-secrets.yaml`, because a
   GitHub Actions job only sees the secrets it maps by hand.

Then the value goes in the Environment, for staging **and** production.

Do not add a new array. A name in an array no loop reads is never validated,
never verified and never sent, which is the failure this manifest exists to
prevent - three secrets the app read at runtime reached production unset that
way.

The local path still works and is unchanged:

```bash
pnpm nx run terraform:setup-fly-secrets-staging
pnpm nx run terraform:setup-fly-secrets-prod
pnpm nx run terraform:verify-fly-secrets      # now exits non-zero on drift
```

Names are looked up suffixed first (`DATABASE_URL_PROD`, which is how
`.env.development` namespaces both environments in one file) and then bare
(`DATABASE_URL`, which is what a per-environment GitHub secret holds), so both
callers read the same script. A name in `FLY_SWITCHES` never falls back to the
bare one outside CI: that is the value the local dev server runs with, and it
must not turn a feature on in production.

**What this is not.** The repo owns the mapping - which value reaches which app
under which name - and GitHub Environments own the values. There is no state
file and no plan, and `verify` can only prove a Fly secret *exists*: `fly
secrets list` reports digests, never values. The auth hooks are the one thing
checked against their expected values, because they are editable in the
Supabase dashboard, invisible to this repo, and each decides something for
every user: whether any auth email is delivered, and whether agent tokens carry
the audience the API checks.

## Variables

| Variable                        | Default                | Description                                                        |
| ------------------------------- | ---------------------- | ------------------------------------------------------------------ |
| `cloudflare_account_id`         | `""`                   | Cloudflare account ID. Empty disables all Cloudflare provisioning. |
| `cloudflare_api_token`          | `""`                   | API token with Turnstile, DNS, ruleset, and page rule edit permissions. |
| `cloudflare_zone_id`            | `""`                   | Zone ID for `vectreal.com`. Required for DNS records.              |
| `turnstile_production_hostname` | `vectreal.com`         | Allowed hostname for the production Turnstile widget.              |
| `turnstile_staging_hostname`    | `staging.vectreal.com` | Allowed hostname for the staging Turnstile widget.                 |

## Outputs

| Output                          | Description                                                              |
| ------------------------------- | ------------------------------------------------------------------------ |
| `turnstile_production_site_key` | Turnstile site key for production (`CLOUDFLARE_TURNSTILE_SITE_KEY_PROD`) |
| `turnstile_staging_site_key`    | Turnstile site key for staging (`CLOUDFLARE_TURNSTILE_SITE_KEY_STAGING`) |

Both are marked `sensitive`. Read them with `terraform output -raw <name>`.

## State backend

Terraform state is stored in the GCS bucket `vectreal-terraform-state` (created manually, versioning enabled). The backend is configured in `main.tf`:

```hcl
backend "gcs" {
  bucket = "vectreal-terraform-state"
  prefix = "terraform/state"
}
```

## File structure

```
terraform/
├── README.md                   # This file
├── main.tf                     # Provider + GCS state backend
├── cloudflare.tf               # Turnstile widgets, DNS, cache rules, redirects
├── outputs.tf                  # Turnstile site key outputs
├── terraform.tfvars.example    # Configuration template
├── project.json                # Nx targets
└── scripts/
    ├── apply-infrastructure.sh # terraform init/validate/apply wrapper
    └── setup-fly-secrets.sh    # Fly.io secrets + Supabase auth hook sync
```

## Nx targets

| Target                                                 | Command                                      |
| ------------------------------------------------------ | -------------------------------------------- |
| `plan-infrastructure`                                  | `terraform init + validate + plan`           |
| `apply-infrastructure`                                 | Runs `scripts/apply-infrastructure.sh`       |
| `apply-infrastructure-auto-approve`                    | `terraform apply -auto-approve`              |
| `setup-fly-secrets-staging` / `setup-fly-secrets-prod` | Sync Fly.io secrets for one environment      |
| `verify-fly-secrets`                                   | Read-only check of current secret/hook state |

## Cache policy maintenance

Cloudflare Rule 2 literals are intentionally static in Terraform, but they are validated against the application cache policy source of truth:

- Policy source: `apps/vectreal-platform/app/lib/http/cdn-cache-policy.server.ts`
- Parity guard: `apps/vectreal-platform/app/lib/http/cloudflare-cache-parity.spec.ts`

Update the policy module first, then align `terraform/cloudflare.tf` Rule 2, and run the parity test through Nx before applying infrastructure changes.

## Notes

- Turnstile is bypassed automatically outside production when the secret key is not set, so `CLOUDFLARE_TURNSTILE_SITE_KEY` and `CLOUDFLARE_TURNSTILE_SECRET_KEY` can be omitted for local development.
- Never commit `terraform.tfvars` (it holds the Cloudflare API token) - it is already git-ignored.

## Support

- [Terraform Documentation](https://www.terraform.io/docs)
- [Cloudflare Terraform Provider](https://registry.terraform.io/providers/cloudflare/cloudflare/latest/docs)
- [Fly.io Docs](https://fly.io/docs/)
- [Vectreal Discord](https://discord.gg/A9a3nPkZw7)

For infrastructure issues, check the [GitHub Issues](https://github.com/vectreal/vectreal-platform/issues).
