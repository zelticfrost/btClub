# Working on btClub

Setup, features and known limits are in [README.md](README.md).

## Packages
Use pnpm only, never `npm install`: mixing them creates a second lockfile.

## Git
- `main` is the only source of truth. It should always work and match the live Supabase project.
- Pull the latest `main` before changing anything. Only one Claude session should work on this repo at a time.
- For bigger changes, use a short-lived branch (e.g. `realtime-scores`), merge it into `main`, then delete it.

## Database
- Every database change is a migration file in `supabase/migrations`, created with `pnpm supabase migration new <name>`. Never change the schema only in the Supabase dashboard.
- Never edit a migration that has already been applied to the hosted project. Add a new one.
- Before pushing to the hosted project, show a dry run (`pnpm supabase db push --remote --dry-run`) and wait for the owner's OK.
- Every new table needs row-level security, policies and explicit grants. Signed-out visitors must never be able to write.
- Every new table must be added to the audit trail in its migration: `SELECT audit.track('<table>', '<primary key column>');`. Never edit or delete `audit.log` entries.
- Don't run `supabase config push` without checking the differences first. The local config is mostly defaults and could overwrite hosted login settings.

## Secrets
- This repo is public. Never commit secret keys, access tokens or database passwords, and don't read or print `.env`.

## Checks before pushing
`pnpm test`, `pnpm check:sql`, `node scripts/flow-check.mjs`, `pnpm build`
