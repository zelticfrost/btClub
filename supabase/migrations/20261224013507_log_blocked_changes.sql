-- Changes to a closed tournament are now skipped and recorded, instead of refused with an error.
-- A refused change undoes everything in its transaction, including any audit entry, so refusing
-- could never leave a trace. Skipping lets the "blocked" entry stay in audit.log.
-- The change itself still doesn't happen: the statement reports 0 rows changed.

ALTER TABLE audit.log
  ADD COLUMN blocked BOOLEAN NOT NULL DEFAULT false,  -- true: attempted but not applied
  ADD COLUMN reason  TEXT;                            -- why it was blocked
CREATE INDEX audit_log_blocked_at ON audit.log (at DESC) WHERE blocked;

-- Records a blocked attempt: what was tried, on which row, and by whom.
-- new_data holds the values that were attempted, not values that were saved.
CREATE FUNCTION audit.record_blocked(tbl TEXT, op TEXT, old_j JSONB, new_j JSONB, pk TEXT, why TEXT) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  claims  JSONB := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  headers JSONB := nullif(current_setting('request.headers', true), '')::jsonb;
BEGIN
  INSERT INTO audit.log (table_name, action, row_id, old_data, new_data, changed, user_id, user_email, db_role, client_ip, blocked, reason)
  VALUES (
    tbl, op, coalesce(new_j, old_j) ->> pk, old_j, new_j,
    CASE WHEN op = 'UPDATE' THEN
      ARRAY(SELECT n.key FROM jsonb_each(new_j) n WHERE n.value IS DISTINCT FROM old_j -> n.key ORDER BY n.key)
    END,
    nullif(claims ->> 'sub', '')::uuid, claims ->> 'email', audit.caller_role(),
    split_part(headers ->> 'x-forwarded-for', ',', 1), true, why);
END $$;
REVOKE ALL ON FUNCTION audit.record_blocked(TEXT, TEXT, JSONB, JSONB, TEXT, TEXT) FROM PUBLIC, anon, authenticated, service_role;

-- Primary key column of each locked table, for the audit entry's row_id.
CREATE FUNCTION audit.pk_of(tbl TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE tbl
    WHEN 'tournament' THEN 'tournament_id' WHEN 'stage' THEN 'stage_id' WHEN 'stage_group' THEN 'group_id'
    WHEN 'round' THEN 'round_id' WHEN 'entry' THEN 'entry_id' WHEN 'fixture' THEN 'fixture_id'
    WHEN 'fixture_participant' THEN 'fixture_participant_id' WHEN 'fixture_event' THEN 'fixture_event_id'
    WHEN 'standing' THEN 'standing_id' WHEN 'team_roster' THEN 'team_roster_id' WHEN 'scoring_rule' THEN 'scoring_rule_id'
  END
$$;
REVOKE ALL ON FUNCTION audit.pk_of(TEXT) FROM PUBLIC, anon, authenticated, service_role;

-- Same checks as before; on a closed tournament it now records the attempt and skips the row.
-- SECURITY DEFINER so it can write to audit.log, which app users can't touch.
CREATE OR REPLACE FUNCTION public.block_if_tournament_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  via      TEXT := TG_ARGV[0];
  row_list JSONB[] := ARRAY[]::JSONB[];
  r        JSONB;
  tid      INT;
  t_name   TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN row_list := row_list || to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN row_list := row_list || to_jsonb(NEW); END IF;
  FOREACH r IN ARRAY row_list LOOP
    tid := CASE via
      WHEN 'tournament_id' THEN (r ->> 'tournament_id')::int
      WHEN 'stage_id' THEN (SELECT s.tournament_id FROM public.stage s WHERE s.stage_id = (r ->> 'stage_id')::int)
      WHEN 'fixture_id' THEN (
        SELECT s.tournament_id FROM public.fixture f JOIN public.stage s ON s.stage_id = f.stage_id
        WHERE f.fixture_id = (r ->> 'fixture_id')::int)
    END;
    SELECT t.name INTO t_name FROM public.tournament t WHERE t.tournament_id = tid AND t.status = 'completed';
    IF t_name IS NOT NULL THEN
      PERFORM audit.record_blocked(TG_TABLE_NAME, TG_OP,
        CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END,
        audit.pk_of(TG_TABLE_NAME), t_name || ' is closed');
      RETURN NULL;  -- skip this row
    END IF;
  END LOOP;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE OR REPLACE FUNCTION public.block_closed_tournament_edits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.status = 'completed' AND (TG_OP = 'DELETE' OR NEW.status = 'completed') THEN
    PERFORM audit.record_blocked('tournament', TG_OP, to_jsonb(OLD), CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(NEW) END,
      'tournament_id', OLD.name || ' is closed (reopen it first)');
    RETURN NULL;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

REVOKE ALL ON FUNCTION public.block_if_tournament_closed(), public.block_closed_tournament_edits()
  FROM PUBLIC, anon, authenticated, service_role;

-- Emptying a whole table skips row-level checks, so refuse it outright while any tournament is closed.
-- (Only the database owner can truncate; app users have no TRUNCATE privilege.)
CREATE FUNCTION public.block_truncate_with_closed_tournaments() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournament WHERE status = 'completed') THEN
    RAISE EXCEPTION 'Can''t empty %: it holds results of closed tournaments.', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.block_truncate_with_closed_tournaments() FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['tournament', 'stage', 'entry', 'standing', 'team_roster', 'stage_group', 'round',
                           'fixture', 'scoring_rule', 'fixture_participant', 'fixture_event'] LOOP
    EXECUTE format('CREATE TRIGGER tournament_lock_truncate BEFORE TRUNCATE ON public.%I
      FOR EACH STATEMENT EXECUTE FUNCTION public.block_truncate_with_closed_tournaments()', t);
  END LOOP;
END $$;
