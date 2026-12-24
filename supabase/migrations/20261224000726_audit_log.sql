-- Audit trail: every insert, update and delete on the app's tables, with who made it and when.
-- Lives in its own schema, which the Data API doesn't expose: the app and its users can't read,
-- change or delete entries. Read it from the SQL editor, e.g.
--   select * from audit.log order by id desc limit 50;
CREATE SCHEMA audit;
REVOKE ALL ON SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE audit.log (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at          TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  tx_id       BIGINT NOT NULL DEFAULT txid_current(),  -- groups the changes made by one request
  table_name  TEXT NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
  row_id      TEXT,             -- primary key of the changed row
  old_data    JSONB,            -- row before the change (UPDATE, DELETE)
  new_data    JSONB,            -- row after the change (INSERT, UPDATE)
  changed     TEXT[],           -- columns whose value changed (UPDATE)
  user_id     UUID,             -- signed-in user, if any
  user_email  TEXT,
  db_role     TEXT NOT NULL,    -- anon / authenticated through the app; postgres etc. from the dashboard or CLI
  client_ip   TEXT
);
CREATE INDEX audit_log_table_at ON audit.log (table_name, at DESC);
CREATE INDEX audit_log_user_at  ON audit.log (user_id, at DESC);
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;

-- Entries are append-only: block edits and deletes, even from the dashboard.
CREATE FUNCTION audit.block_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit.log is append-only';
END $$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit.log
  FOR EACH ROW EXECUTE FUNCTION audit.block_changes();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit.log
  FOR EACH STATEMENT EXECUTE FUNCTION audit.block_changes();

-- The role that made the change. The API switches to anon/authenticated with SET ROLE, and the
-- role setting keeps that value inside SECURITY DEFINER functions, where current_user is the owner.
CREATE FUNCTION audit.caller_role() RETURNS TEXT
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN current_setting('role') <> 'none' THEN current_setting('role') ELSE session_user::text END
$$;

-- Runs as the table owner so app users can write entries without having any access to audit.log.
CREATE FUNCTION audit.record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  claims  JSONB := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  headers JSONB := nullif(current_setting('request.headers', true), '')::jsonb;
  old_j   JSONB := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  new_j   JSONB := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  pk      TEXT  := TG_ARGV[0];
BEGIN
  IF TG_OP = 'UPDATE' AND old_j = new_j THEN
    RETURN NULL;  -- nothing actually changed
  END IF;
  INSERT INTO audit.log (table_name, action, row_id, old_data, new_data, changed, user_id, user_email, db_role, client_ip)
  VALUES (
    TG_TABLE_NAME, TG_OP,
    coalesce(new_j, old_j) ->> pk,
    old_j, new_j,
    CASE WHEN TG_OP = 'UPDATE' THEN
      ARRAY(SELECT n.key FROM jsonb_each(new_j) n WHERE n.value IS DISTINCT FROM old_j -> n.key ORDER BY n.key)
    END,
    nullif(claims ->> 'sub', '')::uuid,
    claims ->> 'email',
    audit.caller_role(),
    split_part(headers ->> 'x-forwarded-for', ',', 1)
  );
  RETURN NULL;
END $$;

CREATE FUNCTION audit.record_truncate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  claims JSONB := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
BEGIN
  INSERT INTO audit.log (table_name, action, user_id, user_email, db_role)
  VALUES (TG_TABLE_NAME, 'TRUNCATE', nullif(claims ->> 'sub', '')::uuid, claims ->> 'email', audit.caller_role());
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION audit.record(), audit.record_truncate(), audit.block_changes(), audit.caller_role() FROM PUBLIC, anon, authenticated, service_role;

-- Attach to every app table. A new table needs: SELECT audit.track('<table>', '<primary key column>');
CREATE FUNCTION audit.track(tbl TEXT, pk TEXT) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  EXECUTE format('CREATE TRIGGER audit_row AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION audit.record(%L)', tbl, pk);
  EXECUTE format('CREATE TRIGGER audit_truncate AFTER TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION audit.record_truncate()', tbl);
END $$;
REVOKE ALL ON FUNCTION audit.track(TEXT, TEXT) FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN
    SELECT c.relname, a.attname
    FROM pg_class c
    JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = i.indkey[0]
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  LOOP
    PERFORM audit.track(t.relname, t.attname);
  END LOOP;
END $$;
