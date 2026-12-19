-- Roles: 'admin' (configure everything), 'scorer' (enter results and events).
-- Everyone else (anon) can read. Roles live in profiles, linked to Supabase auth.
CREATE TABLE profiles (
  user_id  UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role     TEXT NOT NULL DEFAULT 'scorer' CHECK (role IN ('admin', 'scorer')),
  full_name TEXT
);

CREATE FUNCTION current_app_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM profiles WHERE user_id = auth.uid()
$$;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_self_read ON profiles FOR SELECT USING (user_id = auth.uid() OR current_app_role() = 'admin');
CREATE POLICY profiles_admin_write ON profiles FOR ALL USING (current_app_role() = 'admin') WITH CHECK (current_app_role() = 'admin');

-- Every domain table: public read, admin write.
-- Result-entry tables additionally allow scorers to write.
DO $$
DECLARE
  t TEXT;
  scorer_tables TEXT[] := ARRAY['fixture', 'fixture_participant', 'fixture_event'];
  domain_tables TEXT[] := ARRAY[
    'participant_kind','format_type','fixture_status','sport','venue','country',
    'competition','multi_sport_event','tournament','stage','stage_group','round',
    'participant','team','athlete','team_roster','entry','fixture','fixture_participant',
    'classification_type','standing','event_type','fixture_event',
    'stat_definition','scoring_rule','tiebreaker_rule','classification_rule'
  ];
BEGIN
  FOREACH t IN ARRAY domain_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (true)', t || '_read', t);
    IF t = ANY (scorer_tables) THEN
      EXECUTE format($p$CREATE POLICY %I ON %I FOR ALL
        USING (current_app_role() IN ('admin','scorer'))
        WITH CHECK (current_app_role() IN ('admin','scorer'))$p$, t || '_write', t);
    ELSE
      EXECUTE format($p$CREATE POLICY %I ON %I FOR ALL
        USING (current_app_role() = 'admin')
        WITH CHECK (current_app_role() = 'admin')$p$, t || '_write', t);
    END IF;
  END LOOP;
END $$;
