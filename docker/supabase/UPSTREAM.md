# Upstream source

The files in this directory are taken from the Supabase self-hosting setup:

- Repository: https://github.com/supabase/supabase (`docker/` directory)
- Release tag: `self-hosted/v0.8.6` (commit `d65dacdb74d173f73839c98c09d74ddcc88a6502`)
- Licence: Apache License 2.0, Copyright Supabase, Inc.

## Used unchanged

- `volumes/api/envoy/envoy.yaml`, `cds.yaml`, `lds.template.yaml`, `docker-entrypoint.sh`
- `volumes/db/roles.sql`, `jwt.sql`, `realtime.sql`, `webhooks.sql`
- `volumes/realtime/docker-entrypoint.sh`

## Changes to `docker-compose.yml`

- Added three services of our own: `secrets` (generates per-clone credentials, see below), `migrate` (applies `supabase/migrations/*.sql` with `../migrate/migrate.sh`) and `seed` (creates synthetic demo data once, with `../seed/seed.mjs`).

- Kept `db`, `auth`, `rest`, `realtime` and `api-gw`, plus `studio` and `meta` behind the optional `studio` profile. Removed `storage`, `imgproxy`, `functions` and `supavisor`.
  The gateway config still defines routes for the removed services; those paths return an error because nothing is listening.
- **Secrets are generated per clone** instead of being read from a `.env` file. A one-shot `secrets` service (`../secrets/generate.mjs`) writes them to the `stack-secrets` volume on first start. Each service mounts that volume read-only and loads only the values it needs in a small `/bin/sh` entrypoint wrapper before running the image's original entrypoint. PostgREST has no shell, so it reads `db-uri` and `jwt-secret` from a generated config file instead.
- The gateway is published on `127.0.0.1` by default (`API_GW_BIND` in `docker/stack.env`).
- Removed fixed `container_name`s, except Realtime's, which is required (the tenant id is derived from it).
- Postgres data is stored in named volumes instead of a bind-mounted `./volumes/db/data` folder.
- Postgres is published on `127.0.0.1:${POSTGRES_HOST_PORT}` (the upstream file publishes it through `supavisor`).
- Only the `webhooks.sql`, `roles.sql`, `jwt.sql` and `realtime.sql` init scripts are mounted. `webhooks.sql` is needed because it creates the `supabase_functions_admin` role that `roles.sql` alters. The `_supabase.sql`, `logs.sql` and `pooler.sql` scripts only create the `_supabase` database used by analytics and the pooler, which are removed.
- Studio: no Edge Functions folder, AI assistant disabled (`OPENAI_API_KEY` empty), log pages disabled. Saved SQL snippets go to the gitignored `volumes/snippets/` folder.
- New opaque/asymmetric API keys are not used; the legacy HS256 `ANON_KEY` / `SERVICE_ROLE_KEY` are.
- Commented-out optional settings (OAuth providers, SMS, MFA, SAML, hooks) were left out.
