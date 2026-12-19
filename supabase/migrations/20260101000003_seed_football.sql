-- Football defaults. Everything here is data: edit or add rows, no code change needed.
INSERT INTO sport (name, default_participant_kind, scoring_model, metadata)
VALUES ('Football', 'team', 'goals', '{"periods":2,"period_length_min":45}');

INSERT INTO classification_type (code, name) VALUES ('league_table', 'League table');

INSERT INTO stat_definition (sport_id, stat_key, label, data_type, applies_to, unit)
SELECT sport_id, k, l, 'integer', 'standing', 'count'
FROM sport, (VALUES ('goals_for','Goals for'),('goals_against','Goals against'),('goal_diff','Goal difference')) AS v(k, l)
WHERE name = 'Football';

INSERT INTO scoring_rule (classification_type_id, rule_type, params)
SELECT classification_type_id, 'win_draw_loss', '{"win":3,"draw":1,"loss":0}'
FROM classification_type WHERE code = 'league_table';

-- Tiebreakers in order: points are applied first by the engine, then these.
INSERT INTO tiebreaker_rule (classification_type_id, priority_order, stat_key, direction)
SELECT classification_type_id, o, k, 'desc'
FROM classification_type, (VALUES (1,'head_to_head'),(2,'goal_diff'),(3,'goals_for')) AS v(o, k)
WHERE code = 'league_table';
