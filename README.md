# btClub Tournaments

React + Vite + Supabase app for running tournaments from the flexible schema in `supabase/migrations`.
Installable as a PWA, so fans and scorers can add it to their phone's home screen.

## Setup
1. Create a Supabase project and apply all migrations in `supabase/migrations` in order (`supabase db push`, or paste them into the SQL editor). The `api_grants` and `tighten_access` migrations are required on new Supabase projects, which do not grant API access to tables automatically.
2. Copy `.env.example` to `.env` and fill in the project URL and anon key.
3. Create a user under Authentication, then make them an admin:
   ```sql
   insert into profiles (user_id, role) select id, 'admin' from auth.users where email = 'you@example.com';
   ```
   Other staff get `role = 'scorer'` (can enter results and events, nothing else).
4. `pnpm install && pnpm dev`

## What it does
- **Admin** (`/admin`): add teams, seed them, choose groups / advancers / best-of-next-placed / legs / third-place match, create the tournament. Fixtures are generated for you.
- **Scorer** (`/score/:id`): enter results, penalty shootouts for knockout draws, goals and cards. Winners advance through the bracket automatically. Admins can generate the knockout from final group tables.
- **Public** (`/`, `/tournament/:id`): fixtures (newest first), group standings, bracket, and the champion once the final is played. No sign-in needed.
- **Closing** (admins, on the tournament page): once every match has a result, **Close tournament** makes the results official. The database then refuses any change to that tournament, from anyone, until an admin reopens it. Every change, including closing and reopening, is recorded in `audit.log`.

## Where the rules live
- Points per win/draw/loss and the tiebreaker order are rows in `scoring_rule` and `tiebreaker_rule` (seeded in `..._seed_football.sql`). Change them in the database; no code change.
- Engine (pure functions, unit-tested): `src/engine`. `pnpm test`.
- `pnpm check:sql` loads the migrations into an embedded Postgres to catch SQL errors.

## Known limits
- Implemented formats: round-robin groups and single elimination. Other formats in the schema (Swiss, double elimination, stage races, best-of series) have no generator yet.
- Standings are computed on read from fixtures; the `standing` table is not written to yet.
- Correcting a knockout result after the next round has been played does not cascade.
