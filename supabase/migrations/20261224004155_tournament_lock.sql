-- Closing a tournament (status = 'completed') makes its results official: nothing that belongs
-- to it can be added, changed or deleted, by anyone, until an admin reopens it (status back to
-- 'active'). Closing and reopening are recorded in audit.log like any other change.
-- Teams and players are shared between tournaments, so they stay editable.

ALTER TABLE tournament
  ADD CONSTRAINT tournament_status_check CHECK (status IN ('planned', 'active', 'completed'));

-- Blocks the change if the row belongs to a closed tournament (before or after the change).
-- TG_ARGV[0] names the column that leads to the tournament.
CREATE FUNCTION public.block_if_tournament_closed() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  via    TEXT := TG_ARGV[0];
  row_list   JSONB[] := ARRAY[]::JSONB[];
  r      JSONB;
  tid    INT;
  t_name TEXT;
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
      RAISE EXCEPTION '% is closed, so its results can''t be changed. An admin can reopen it.', t_name
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('stage', 'tournament_id'), ('entry', 'tournament_id'), ('standing', 'tournament_id'), ('team_roster', 'tournament_id'),
    ('stage_group', 'stage_id'), ('round', 'stage_id'), ('fixture', 'stage_id'), ('scoring_rule', 'stage_id'),
    ('fixture_participant', 'fixture_id'), ('fixture_event', 'fixture_id')
  ) AS v(tbl, via) LOOP
    EXECUTE format('CREATE TRIGGER tournament_lock BEFORE INSERT OR UPDATE OR DELETE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.block_if_tournament_closed(%L)', t.tbl, t.via);
  END LOOP;
END $$;

-- The tournament itself: while closed, only reopening it is allowed.
CREATE FUNCTION public.block_closed_tournament_edits() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.status = 'completed' AND (TG_OP = 'DELETE' OR NEW.status = 'completed') THEN
    RAISE EXCEPTION '% is closed. Reopen it before changing it.', OLD.name USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER tournament_lock BEFORE UPDATE OR DELETE ON tournament
  FOR EACH ROW EXECUTE FUNCTION public.block_closed_tournament_edits();

-- Trigger helpers only: nobody calls these through the API.
REVOKE ALL ON FUNCTION public.block_if_tournament_closed(), public.block_closed_tournament_edits()
  FROM PUBLIC, anon, authenticated;
