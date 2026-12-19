-- Data API privileges. Newer Supabase projects don't grant these automatically.
-- Grants only open the door: the RLS policies still decide who can read or write each row.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

DO $$
DECLARE
  t TEXT;
  domain_tables TEXT[] := ARRAY[
    'participant_kind','format_type','fixture_status','sport','venue','country',
    'competition','multi_sport_event','tournament','stage','stage_group','round',
    'participant','team','athlete','team_roster','entry','fixture','fixture_participant',
    'classification_type','standing','event_type','fixture_event',
    'stat_definition','scoring_rule','tiebreaker_rule','classification_rule'
  ];
BEGIN
  FOREACH t IN ARRAY domain_tables LOOP
    EXECUTE format('GRANT SELECT ON %I TO anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO authenticated, service_role', t);
  END LOOP;
END $$;

-- Roles are never visible to signed-out visitors.
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles TO authenticated, service_role;

-- SERIAL ids need sequence access on insert.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

-- The RLS policies call this, including for signed-out reads.
GRANT EXECUTE ON FUNCTION current_app_role() TO anon, authenticated, service_role;
