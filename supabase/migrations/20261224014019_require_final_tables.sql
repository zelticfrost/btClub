-- Final tables are saved when a tournament closes, so later changes to the points or tiebreaker
-- rules (or to team names) can't alter a closed tournament's tables. The app works the tables out
-- and writes them to `standing` just before closing; once closed, those rows are locked like
-- everything else in the tournament. The rules used are kept in tournament.metadata.final_rules.
--
-- Closing a tournament that has a group stage is refused until every team in it has a saved row.
-- (Refused, not skipped: the tournament is still open, so nothing needs logging as blocked.)

CREATE FUNCTION public.require_final_tables() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  missing INT;
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    SELECT count(*) INTO missing
    FROM public.entry e
    JOIN public.stage s ON s.stage_id = e.stage_id AND s.format = 'group_stage'
    WHERE e.tournament_id = NEW.tournament_id
      AND NOT EXISTS (
        SELECT 1 FROM public.standing st
        WHERE st.tournament_id = NEW.tournament_id AND st.stage_id = e.stage_id AND st.participant_id = e.participant_id);
    IF missing > 0 THEN
      RAISE EXCEPTION 'Save the final tables before closing % (% team(s) missing). Close it from the app, which saves them.', NEW.name, missing
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.require_final_tables() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER require_final_tables BEFORE UPDATE OF status ON tournament
  FOR EACH ROW EXECUTE FUNCTION public.require_final_tables();
