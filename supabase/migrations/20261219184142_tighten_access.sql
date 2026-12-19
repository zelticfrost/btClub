-- Signed-out visitors: read-only on tournament data, no access to staff roles.
-- RLS already blocked these writes; removing the privileges adds a second layer.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON profiles FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- TRUNCATE ignores RLS, and the app never needs any of these.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;

-- Replace each FOR ALL write policy with insert/update/delete policies for signed-in users,
-- so reads are covered by a single policy. (SELECT ...) evaluates the role once per query, not per row.
DO $$
DECLARE
  t TEXT;
  allowed TEXT;
  scorer_tables TEXT[] := ARRAY['fixture', 'fixture_participant', 'fixture_event'];
  domain_tables TEXT[] := ARRAY[
    'participant_kind','format_type','fixture_status','sport','venue','country',
    'competition','multi_sport_event','tournament','stage','stage_group','round',
    'participant','team','athlete','team_roster','entry','fixture','fixture_participant',
    'classification_type','standing','event_type','fixture_event',
    'stat_definition','scoring_rule','tiebreaker_rule','classification_rule'
  ];
BEGIN
  DROP POLICY profiles_admin_write ON profiles;
  FOREACH t IN ARRAY domain_tables LOOP
    EXECUTE format('DROP POLICY %I ON %I', t || '_write', t);
  END LOOP;

  FOREACH t IN ARRAY domain_tables || ARRAY['profiles'] LOOP
    allowed := CASE WHEN t = ANY (scorer_tables)
      THEN $c$(SELECT current_app_role()) IN ('admin','scorer')$c$
      ELSE $c$(SELECT current_app_role()) = 'admin'$c$ END;
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO authenticated WITH CHECK (%s)', t || '_insert', t, allowed);
    EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', t || '_update', t, allowed, allowed);
    EXECUTE format('CREATE POLICY %I ON %I FOR DELETE TO authenticated USING (%s)', t || '_delete', t, allowed);
  END LOOP;
END $$;

ALTER POLICY profiles_self_read ON profiles TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT current_app_role()) = 'admin');

-- Only signed-in policies call this now.
REVOKE EXECUTE ON FUNCTION current_app_role() FROM PUBLIC, anon;
