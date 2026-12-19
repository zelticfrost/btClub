-- =====================================================================
-- FLEXIBLE MULTI-SPORT TOURNAMENT DATABASE SCHEMA
-- PostgreSQL. Designed to support: league formats (Premier League, MLB,
-- NBA, NHL), knockout/bracket formats (Cups, esports), stage races
-- (Tour de France), best-of-N series (NBA/NHL/MLB playoffs), swiss
-- systems (esports/chess), and individual or team sports (ping pong,
-- cycling, football).
-- =====================================================================

-- ---------------------------------------------------------------------
-- LOOKUP TABLES  (data-driven — NOT enums, so new values never require
-- a schema migration, just an INSERT)
-- ---------------------------------------------------------------------
CREATE TABLE participant_kind (
  code  TEXT PRIMARY KEY,        -- 'individual', 'team'
  name  TEXT NOT NULL
);
INSERT INTO participant_kind (code, name) VALUES
  ('individual', 'Individual athlete'),
  ('team', 'Team');

-- Every tournament *format* is data. The bracket/schedule GENERATOR in
-- your app reads generator_key + default_config to know which algorithm
-- to run, but adding a new format (e.g. 'round_robin_double_leg') is an
-- INSERT, not a deploy.
CREATE TABLE format_type (
  code             TEXT PRIMARY KEY,   -- 'single_elimination','round_robin','stage_race',...
  name             TEXT NOT NULL,
  generator_key    TEXT NOT NULL,      -- which pluggable algorithm builds this stage's fixtures
  default_config   JSONB DEFAULT '{}'  -- default params merged with stage.config overrides
);
INSERT INTO format_type (code, name, generator_key, default_config) VALUES
  ('single_elimination', 'Single elimination bracket', 'bracket_single_elim', '{"third_place_match": false}'),
  ('double_elimination', 'Double elimination bracket', 'bracket_double_elim', '{}'),
  ('round_robin',        'Round robin', 'round_robin', '{"legs": 1, "points_win": 3, "points_draw": 1, "points_loss": 0}'),
  ('swiss',              'Swiss system', 'swiss_pairing', '{"rounds": 5}'),
  ('group_stage',        'Group stage (round robin pools)', 'group_round_robin', '{"legs": 1, "advance_per_group": 2}'),
  ('stage_race',         'Multi-day stage race', 'stage_race', '{}'),
  ('ladder',             'Challenge ladder', 'ladder', '{}'),
  ('best_of_series',     'Best-of-N series', 'best_of_series', '{"games_to_win": 4}');

CREATE TABLE fixture_status (
  code  TEXT PRIMARY KEY,   -- 'scheduled','live','completed','postponed','cancelled','walkover'
  name  TEXT NOT NULL
);
INSERT INTO fixture_status (code, name) VALUES
  ('scheduled', 'Scheduled'), ('live', 'Live'), ('completed', 'Completed'),
  ('postponed', 'Postponed'), ('cancelled', 'Cancelled'), ('walkover', 'Walkover');

-- ---------------------------------------------------------------------
-- REFERENCE DATA
-- ---------------------------------------------------------------------
CREATE TABLE sport (
  sport_id                  SERIAL PRIMARY KEY,
  name                      TEXT NOT NULL UNIQUE,   -- 'Football (Soccer)', 'American Football',
                                                      -- 'Basketball', 'Cycling', 'Table Tennis', 'Esports - MOBA'
  default_participant_kind  TEXT NOT NULL REFERENCES participant_kind(code),
  scoring_model             TEXT NOT NULL,           -- documents which fields in result_detail matter:
                                                      -- 'goals','points','sets','time','position'
  metadata                  JSONB DEFAULT '{}'       -- e.g. {"periods":4,"period_length_min":12}
);

CREATE TABLE venue (
  venue_id     SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  city         TEXT,
  country      TEXT,
  capacity     INT,
  metadata     JSONB DEFAULT '{}'
);

-- Proper reference data instead of free-text country strings, so "Ivory
-- Coast" vs "Côte d'Ivoire" vs "CIV" never causes a medal-table mismatch.
CREATE TABLE country (
  iso_code  TEXT PRIMARY KEY,   -- ISO 3166-1 alpha-3, e.g. 'MAR', 'FRA', 'USA'
  name      TEXT NOT NULL,
  noc_name  TEXT                -- National Olympic Committee display name, if it differs
);

-- ---------------------------------------------------------------------
-- COMPETITIONS & EDITIONS
-- ---------------------------------------------------------------------
-- competition = the recurring "brand" (Premier League, NBA, Tour de France)
CREATE TABLE competition (
  competition_id  SERIAL PRIMARY KEY,
  sport_id        INT NOT NULL REFERENCES sport(sport_id),
  name            TEXT NOT NULL,
  governing_body  TEXT,
  metadata        JSONB DEFAULT '{}'
);

-- Umbrella container for multi-sport events (Olympics, Commonwealth
-- Games, All-Africa Games, Asian Games...). A single Games edition
-- contains dozens of independent `tournament` rows (one per sport
-- event), each keeping its own format/participants/stages as usual.
CREATE TABLE multi_sport_event (
  multi_sport_event_id  SERIAL PRIMARY KEY,
  name                    TEXT NOT NULL,        -- '2028 Summer Olympics', '2027 All-Africa Games'
  edition_label           TEXT,                  -- 'Los Angeles 2028'
  host_country_code       TEXT REFERENCES country(iso_code),
  start_date              DATE,
  end_date                DATE,
  metadata                JSONB DEFAULT '{}'
);

-- tournament = one concrete instance/edition (a season, a yearly race, a single cup)
CREATE TABLE tournament (
  tournament_id   SERIAL PRIMARY KEY,
  competition_id  INT NOT NULL REFERENCES competition(competition_id),
  multi_sport_event_id INT REFERENCES multi_sport_event(multi_sport_event_id),  -- set only if part of a Games
  name            TEXT NOT NULL,          -- '2025-26 Premier League', '2026 Tour de France', 'Athletics - Men's 100m'
  season_label    TEXT,                   -- '2025-26', '2026'
  start_date      DATE,
  end_date        DATE,
  category        TEXT,                   -- 'Men Singles','Women Doubles','U23', weight class, etc.
  status          TEXT DEFAULT 'planned', -- planned / active / completed
  host_country_code TEXT REFERENCES country(iso_code),  -- nullable (not all tournaments have one host)
  metadata        JSONB DEFAULT '{}'
);

-- ---------------------------------------------------------------------
-- STRUCTURE: STAGES, GROUPS, ROUNDS
-- ---------------------------------------------------------------------
-- A tournament is an ordered list of stages, each with its own format.
-- World Cup      = [Group Stage (round_robin)] -> [Knockout (single_elimination)]
-- Grand Tour      = 21 stages, format 'stage_race', feeding cumulative classifications
-- NBA season      = [Regular Season (round_robin)] -> [Playoffs (best_of_series)]
-- Esports circuit = [Swiss stage] -> [Double-elim playoffs]
CREATE TABLE stage (
  stage_id         SERIAL PRIMARY KEY,
  tournament_id    INT NOT NULL REFERENCES tournament(tournament_id),
  parent_stage_id  INT REFERENCES stage(stage_id),   -- optional nesting (e.g. conference under league)
  name             TEXT NOT NULL,          -- 'Group Stage','Round of 16','Stage 12','Regular Season'
  format           TEXT NOT NULL REFERENCES format_type(code),
  sequence_order   INT NOT NULL,
  start_date       DATE,
  end_date         DATE,
  config           JSONB DEFAULT '{}'      -- format-specific settings, e.g.
                                            -- {"legs":2,"points_win":3,"points_draw":1}
                                            -- {"best_of":7}
                                            -- {"swiss_rounds":5}
);

-- Pools within a stage: football groups, esports pods, NHL/NBA conferences & divisions
CREATE TABLE stage_group (
  group_id  SERIAL PRIMARY KEY,
  stage_id  INT NOT NULL REFERENCES stage(stage_id),
  name      TEXT NOT NULL               -- 'Group A', 'Eastern Conference', 'Atlantic Division'
);

-- Rounds / matchdays / legs / bracket rounds within a stage (or group)
CREATE TABLE round (
  round_id        SERIAL PRIMARY KEY,
  stage_id        INT NOT NULL REFERENCES stage(stage_id),
  group_id        INT REFERENCES stage_group(group_id),
  name            TEXT NOT NULL,        -- 'Matchday 5','Quarterfinal','Stage 12','Round 1'
  sequence_order  INT NOT NULL,
  round_date      DATE
);

-- ---------------------------------------------------------------------
-- PARTICIPANTS
-- ---------------------------------------------------------------------
-- Generic participant = anything entered into a tournament: a team OR an individual athlete.
CREATE TABLE participant (
  participant_id  SERIAL PRIMARY KEY,
  kind            TEXT NOT NULL REFERENCES participant_kind(code),
  display_name    TEXT NOT NULL,
  metadata        JSONB DEFAULT '{}'
);

CREATE TABLE team (
  participant_id  INT PRIMARY KEY REFERENCES participant(participant_id),
  short_name      TEXT,
  founded_year    INT,
  home_venue_id   INT REFERENCES venue(venue_id),
  metadata        JSONB DEFAULT '{}'
);

CREATE TABLE athlete (
  participant_id  INT PRIMARY KEY REFERENCES participant(participant_id),
  first_name      TEXT,
  last_name       TEXT,
  nationality     TEXT,
  birth_date      DATE,
  metadata        JSONB DEFAULT '{}'
);

-- Roster: which athletes represent which team, for which tournament/window.
-- Needed for football/basketball squads AND for cycling (trade teams field riders per race).
CREATE TABLE team_roster (
  team_roster_id  SERIAL PRIMARY KEY,
  team_id         INT NOT NULL REFERENCES team(participant_id),
  athlete_id      INT NOT NULL REFERENCES athlete(participant_id),
  tournament_id   INT REFERENCES tournament(tournament_id),  -- NULL = standing/permanent roster
  jersey_number   TEXT,
  role            TEXT,                 -- 'captain','goalkeeper','domestique', etc.
  valid_from      DATE,
  valid_to        DATE
);

-- ---------------------------------------------------------------------
-- ENTRIES: who is competing in what
-- ---------------------------------------------------------------------
CREATE TABLE entry (
  entry_id             SERIAL PRIMARY KEY,
  tournament_id        INT NOT NULL REFERENCES tournament(tournament_id),
  stage_id             INT REFERENCES stage(stage_id),
  group_id             INT REFERENCES stage_group(group_id),
  participant_id INT NOT NULL REFERENCES participant(participant_id),
  represents_country_code TEXT REFERENCES country(iso_code),  -- who they compete FOR here (may differ
                                                                -- from athlete.nationality: transfers,
                                                                -- neutral-flag athletes, host-nation rules)
  seed                 INT,
  qualification_note   TEXT,             -- 'Winner of Group B', 'Wildcard', 'Relegated from Div 1'
  UNIQUE (tournament_id, stage_id, participant_id)
);

-- ---------------------------------------------------------------------
-- FIXTURES / CONTESTS
-- ---------------------------------------------------------------------
-- Generic contest unit: a football match, an NBA game, a cycling race
-- stage, a ping-pong game, or one game within a best-of-N series
-- (linked via parent_fixture_id).
CREATE TABLE fixture (
  fixture_id             SERIAL PRIMARY KEY,
  stage_id               INT NOT NULL REFERENCES stage(stage_id),
  group_id               INT REFERENCES stage_group(group_id),
  round_id               INT REFERENCES round(round_id),
  parent_fixture_id      INT REFERENCES fixture(fixture_id),  -- ties games into a series (best-of-N)
  venue_id               INT REFERENCES venue(venue_id),
  scheduled_at           TIMESTAMPTZ,
  status                 TEXT NOT NULL DEFAULT 'scheduled' REFERENCES fixture_status(code),
  leg_number             INT DEFAULT 1,   -- two-legged ties / game number within a series
  -- bracket progression (single & double elimination)
  winner_next_fixture_id INT REFERENCES fixture(fixture_id),
  winner_next_slot       TEXT,            -- 'home' / 'away' / bib slot label
  loser_next_fixture_id  INT REFERENCES fixture(fixture_id),  -- double elimination only
  loser_next_slot        TEXT,
  metadata                JSONB DEFAULT '{}'  -- weather, distance (cycling), stage type, attendance...
);

-- Which participants took part in a fixture, and their result.
-- Works for 2-participant matches AND multi-entrant events (a cycling
-- stage with 150 riders, or a swim heat with 8 lanes).
CREATE TABLE fixture_participant (
  fixture_participant_id  SERIAL PRIMARY KEY,
  fixture_id              INT NOT NULL REFERENCES fixture(fixture_id),
  participant_id          INT NOT NULL REFERENCES participant(participant_id),
  side                    TEXT,           -- 'home','away', or NULL for multi-entrant events
  bib_or_lane             TEXT,
  score                   NUMERIC,        -- primary score: goals/points/runs, or elapsed seconds
  placement               INT,            -- finishing position (races, 3rd-place playoffs, etc.)
  is_winner                BOOLEAN,
  result_detail            JSONB DEFAULT '{}',  -- sport-specific:
                                                 -- {"sets":[11,6,9,11,...]}           (ping pong)
                                                 -- {"quarters":[28,24,30,22]}          (basketball)
                                                 -- {"time_gap":"+00:00:04"}            (cycling)
                                                 -- {"innings":[0,1,0,2,...]}           (baseball)
  UNIQUE (fixture_id, participant_id)
);

-- ---------------------------------------------------------------------
-- STANDINGS / CLASSIFICATIONS
-- ---------------------------------------------------------------------
-- A tournament/stage can carry several simultaneous classifications:
-- a plain league table; or, for cycling, General Classification +
-- Points + Mountains + Youth all at once.
CREATE TABLE classification_type (
  classification_type_id  SERIAL PRIMARY KEY,
  code                     TEXT NOT NULL,   -- 'league_table','general_classification',
                                             -- 'points_classification','mountains_classification'
  name                     TEXT NOT NULL
);

CREATE TABLE standing (
  standing_id               SERIAL PRIMARY KEY,
  tournament_id             INT REFERENCES tournament(tournament_id),        -- nullable for Games-wide medal tables
  multi_sport_event_id      INT REFERENCES multi_sport_event(multi_sport_event_id), -- set for a medal table
  stage_id                  INT REFERENCES stage(stage_id),
  group_id                  INT REFERENCES stage_group(group_id),
  classification_type_id    INT NOT NULL REFERENCES classification_type(classification_type_id),
  participant_id            INT NOT NULL REFERENCES participant(participant_id),
  country_code               TEXT REFERENCES country(iso_code),  -- for medal tables, the row IS a country, not a participant
  rank                       INT,
  points                     NUMERIC,
  played                     INT DEFAULT 0,
  won                        INT DEFAULT 0,
  drawn                      INT DEFAULT 0,
  lost                       INT DEFAULT 0,
  extra_stats                JSONB DEFAULT '{}',  -- goal_diff, sets_won, time_behind_leader, run_diff,
                                                    -- or {"gold":5,"silver":3,"bronze":6} for a medal table
  as_of                      TIMESTAMPTZ DEFAULT now(),
  CHECK (tournament_id IS NOT NULL OR multi_sport_event_id IS NOT NULL),
  UNIQUE (stage_id, classification_type_id, participant_id)
);

-- ---------------------------------------------------------------------
-- RULES ENGINE — the part that removes hardcoding from application code.
-- Everything sport/format-specific (which stats exist, how points are
-- awarded, how ties are broken, how a classification is computed) lives
-- here as DATA. The application only contains a generic interpreter
-- that reads these rules; it never branches on "if sport == 'cycling'".
-- ---------------------------------------------------------------------

-- What stats exist for a sport, so the app can validate/render
-- fixture_participant.result_detail and standing.extra_stats without
-- any sport-specific code. e.g. football -> 'goals','yellow_cards';
-- cycling -> 'time_gap','stage_points'; ping pong -> 'sets_won'.
CREATE TABLE stat_definition (
  stat_definition_id  SERIAL PRIMARY KEY,
  sport_id            INT NOT NULL REFERENCES sport(sport_id),
  stat_key            TEXT NOT NULL,       -- key used inside the JSONB blobs
  label                TEXT NOT NULL,       -- 'Goals', 'Yellow Cards', 'Time Gap'
  data_type            TEXT NOT NULL,       -- 'integer','decimal','duration','string','boolean'
  applies_to           TEXT NOT NULL,       -- 'fixture_participant' | 'standing'
  unit                 TEXT,                -- 'seconds','points','count'
  UNIQUE (sport_id, stat_key, applies_to)
);

-- How points/results are awarded within a stage or classification.
-- rule_type selects the algorithm the generic engine runs; params
-- supplies the numbers. New scoring schemes = new row, not new code.
CREATE TABLE scoring_rule (
  scoring_rule_id       SERIAL PRIMARY KEY,
  stage_id              INT REFERENCES stage(stage_id),
  classification_type_id INT REFERENCES classification_type(classification_type_id),
  rule_type             TEXT NOT NULL,     -- 'win_draw_loss' | 'position_points' | 'time_based' | 'set_based'
  params                JSONB NOT NULL DEFAULT '{}',
  -- examples:
  --   win_draw_loss:   {"win": 3, "draw": 1, "loss": 0}
  --   position_points: {"1": 50, "2": 40, "3": 32, "4": 24, ...}   (cycling points classification)
  --   time_based:      {"unit": "seconds", "lower_is_better": true}
  --   set_based:       {"points_per_set_win": 1}
  CHECK (stage_id IS NOT NULL OR classification_type_id IS NOT NULL)
);

-- Ordered tiebreaker criteria per classification — no hardcoded
-- "goal difference, then head-to-head, then..." logic anywhere in code.
CREATE TABLE tiebreaker_rule (
  tiebreaker_rule_id      SERIAL PRIMARY KEY,
  classification_type_id  INT NOT NULL REFERENCES classification_type(classification_type_id),
  priority_order          INT NOT NULL,     -- 1 = applied first
  stat_key                TEXT NOT NULL,    -- references stat_definition.stat_key, or 'head_to_head'
  direction               TEXT NOT NULL DEFAULT 'desc',  -- 'asc' or 'desc'
  UNIQUE (classification_type_id, priority_order)
);

-- How a classification aggregates fixture results into a standing.
-- A league table sums scoring_rule points per fixture. A cycling GC
-- sums elapsed time across all stage fixtures (lower is better). A
-- points classification sums position_points per stage. All data, no
-- per-sport code branches.
CREATE TABLE classification_rule (
  classification_rule_id  SERIAL PRIMARY KEY,
  classification_type_id  INT NOT NULL REFERENCES classification_type(classification_type_id),
  aggregation_method       TEXT NOT NULL,   -- 'sum_points' | 'cumulative_time' | 'best_n_results' |
                                             -- 'wins_count' | 'medal_count' (Games-wide, groups final
                                             -- placements across every tournament in a multi_sport_event
                                             -- into gold/silver/bronze per country_code)
  source_stat_key           TEXT,            -- which stat_key feeds the aggregation
  params                    JSONB DEFAULT '{}' -- e.g. {"n": 5} for "best 5 results count"
);

-- Player-level events within a fixture: goals, cards, substitutions,
-- penalty attempts. Needed for top-scorer/best-player awards and for
-- disciplinary tracking (e.g. yellow-card accumulation suspensions).
-- event_type vocabulary is data-driven the same way format_type is.
CREATE TABLE event_type (
  code  TEXT PRIMARY KEY,   -- 'goal','own_goal','penalty_goal','penalty_missed',
                             -- 'yellow_card','second_yellow_card','red_card',
                             -- 'substitution_in','substitution_out'
  name  TEXT NOT NULL
);
INSERT INTO event_type (code, name) VALUES
  ('goal', 'Goal'), ('own_goal', 'Own Goal'),
  ('penalty_goal', 'Penalty Scored'), ('penalty_missed', 'Penalty Missed'),
  ('yellow_card', 'Yellow Card'), ('second_yellow_card', 'Second Yellow Card'),
  ('red_card', 'Red Card'),
  ('substitution_in', 'Substituted In'), ('substitution_out', 'Substituted Out');

CREATE TABLE fixture_event (
  fixture_event_id  SERIAL PRIMARY KEY,
  fixture_id        INT NOT NULL REFERENCES fixture(fixture_id),
  team_id            INT REFERENCES team(participant_id),      -- which side the event belongs to
  athlete_id         INT REFERENCES athlete(participant_id),   -- player involved (nullable for team-level events)
  event_type         TEXT NOT NULL REFERENCES event_type(code),
  minute              INT,             -- match minute (supports '90+3' style via extra_seconds below)
  extra_time_minute   INT,             -- stoppage time minute, if applicable
  related_athlete_id  INT REFERENCES athlete(participant_id),  -- e.g. player subbed out, or assist provider
  metadata             JSONB DEFAULT '{}'
);
CREATE INDEX idx_fixture_event_fixture ON fixture_event(fixture_id);
CREATE INDEX idx_fixture_event_athlete ON fixture_event(athlete_id);

-- ---------------------------------------------------------------------
-- OPTIONAL EXTENSIONS (uncomment / adapt as needed)
-- ---------------------------------------------------------------------

-- Officials assigned to a fixture (referees, umpires, commissaires)
-- CREATE TABLE official (
--   official_id   SERIAL PRIMARY KEY,
--   full_name     TEXT NOT NULL,
--   role          TEXT              -- 'referee','var','umpire','race_commissaire'
-- );
-- CREATE TABLE fixture_official (
--   fixture_id   INT NOT NULL REFERENCES fixture(fixture_id),
--   official_id  INT NOT NULL REFERENCES official(official_id),
--   role         TEXT,
--   PRIMARY KEY (fixture_id, official_id, role)
-- );

-- Explicit qualification rules (auto-populate next stage from previous stage results)
-- CREATE TABLE qualification_rule (
--   rule_id            SERIAL PRIMARY KEY,
--   source_stage_id    INT NOT NULL REFERENCES stage(stage_id),
--   source_group_id    INT REFERENCES stage_group(group_id),
--   source_rank        INT NOT NULL,        -- e.g. rank = 1 and 2 from each group
--   destination_stage_id INT NOT NULL REFERENCES stage(stage_id),
--   destination_slot   TEXT                 -- which bracket slot they fill
-- );

-- ---------------------------------------------------------------------
-- INDEXES
-- ---------------------------------------------------------------------
CREATE INDEX idx_tournament_competition ON tournament(competition_id);
CREATE INDEX idx_tournament_games       ON tournament(multi_sport_event_id);
CREATE INDEX idx_stage_tournament       ON stage(tournament_id);
CREATE INDEX idx_round_stage            ON round(stage_id);
CREATE INDEX idx_fixture_stage          ON fixture(stage_id);
CREATE INDEX idx_fixture_round          ON fixture(round_id);
CREATE INDEX idx_fixture_parent         ON fixture(parent_fixture_id);
CREATE INDEX idx_fixture_participant_fx ON fixture_participant(fixture_id);
CREATE INDEX idx_fixture_participant_p  ON fixture_participant(participant_id);
CREATE INDEX idx_entry_tournament       ON entry(tournament_id);
CREATE INDEX idx_standing_stage_class   ON standing(stage_id, classification_type_id);
CREATE INDEX idx_standing_games         ON standing(multi_sport_event_id);
CREATE INDEX idx_stat_definition_sport  ON stat_definition(sport_id);
CREATE INDEX idx_scoring_rule_stage     ON scoring_rule(stage_id);
CREATE INDEX idx_tiebreaker_class       ON tiebreaker_rule(classification_type_id);
CREATE INDEX idx_classification_rule    ON classification_rule(classification_type_id);
