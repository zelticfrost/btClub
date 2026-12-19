import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const db = new PGlite();
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;`);
const dir = process.argv[2];
for (const f of fs.readdirSync(dir).sort()) {
  try { await db.exec(fs.readFileSync(dir + '/' + f, 'utf8')); console.log('OK', f); }
  catch (e) { console.log('FAIL', f, e.message); process.exit(1); }
}
const r = await db.query('select count(*) from tiebreaker_rule'); console.log(r.rows);
