export interface Participant { participant_id: number; display_name: string }
export interface FixtureParticipant {
  fixture_participant_id: number
  fixture_id: number
  participant_id: number
  side: 'home' | 'away' | null
  score: number | null
  is_winner: boolean | null
  result_detail: { penalties?: [number, number] } | null
  participant: Participant
}
export interface Fixture {
  fixture_id: number
  stage_id: number
  group_id: number | null
  round_id: number | null
  status: string
  scheduled_at: string | null
  leg_number: number
  winner_next_fixture_id: number | null
  winner_next_slot: 'home' | 'away' | null
  loser_next_fixture_id: number | null
  loser_next_slot: 'home' | 'away' | null
  metadata: { label?: string; round?: number } | null
  fixture_participant: FixtureParticipant[]
}
export interface Stage { stage_id: number; name: string; format: string; sequence_order: number; config: Record<string, number | boolean> }
export interface Group { group_id: number; stage_id: number; name: string }
export interface Round { round_id: number; stage_id: number; name: string; sequence_order: number }
export interface TournamentRow { tournament_id: number; name: string; status: string | null; season_label: string | null; metadata?: { final_rules?: Rules; closed_at?: string } | null }
/** A group's final table row, saved when the tournament was closed. */
export interface SavedStanding {
  stage_id: number
  group_id: number | null
  participant_id: number
  rank: number
  points: number
  played: number
  won: number
  drawn: number
  lost: number
  extra_stats: { team_name?: string } & Record<string, number | string>
}
export interface TournamentFull {
  tournament: TournamentRow
  stages: Stage[]
  groups: Group[]
  rounds: Round[]
  fixtures: Fixture[]
  entries: { participant_id: number; group_id: number | null; stage_id: number | null; participant: Participant }[]
  standings: SavedStanding[]
}
export interface Rules {
  scoring: { win: number; draw: number; loss: number }
  tiebreakers: { stat_key: string; direction: 'asc' | 'desc' }[]
}
export interface FixtureEvent {
  fixture_event_id: number
  fixture_id: number
  team_id: number | null
  athlete_id: number | null
  event_type: string
  minute: number | null
  metadata: { player?: string } | null
}
