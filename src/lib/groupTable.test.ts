import { describe, expect, it } from 'vitest'
import { groupTable } from './api'
import type { Fixture, Rules, SavedStanding, TournamentFull } from './types'

const rules: Rules = { scoring: { win: 3, draw: 1, loss: 0 }, tiebreakers: [{ stat_key: 'goal_diff', direction: 'desc' }] }
const team = (id: number, name: string) => ({ participant_id: id, display_name: name })
function match(id: number, home: number, away: number, hs: number, as: number): Fixture {
  const side = (s: 'home' | 'away', p: number, sc: number) => ({ fixture_participant_id: id * 10 + (s === 'home' ? 1 : 2), fixture_id: id, participant_id: p, side: s, score: sc, is_winner: null, result_detail: {}, participant: team(p, `T${p}`) })
  return { fixture_id: id, stage_id: 1, group_id: 7, round_id: null, status: 'completed', scheduled_at: null, leg_number: 1, winner_next_fixture_id: null, winner_next_slot: null, loser_next_fixture_id: null, loser_next_slot: null, metadata: null, fixture_participant: [side('home', home, hs), side('away', away, as)] }
}
const saved = (p: number, rank: number, points: number, name: string): SavedStanding => ({ stage_id: 1, group_id: 7, participant_id: p, rank, points, played: 1, won: points === 3 ? 1 : 0, drawn: 0, lost: points === 3 ? 0 : 1, extra_stats: { goals_for: 0, goals_against: 0, goal_diff: 0, team_name: name } })

function tournament(status: string, standings: SavedStanding[]): TournamentFull {
  return {
    tournament: { tournament_id: 1, name: 'Cup', status, season_label: null }, stages: [{ stage_id: 1, name: 'Groups', format: 'group_stage', sequence_order: 1, config: {} }],
    groups: [{ group_id: 7, stage_id: 1, name: 'Group A' }], rounds: [], fixtures: [match(1, 1, 2, 2, 0)],
    entries: [1, 2].map(p => ({ participant_id: p, group_id: 7, stage_id: 1, participant: team(p, p === 1 ? 'Lions (renamed)' : 'Bears') })), standings,
  }
}

describe('groupTable', () => {
  it('works the table out from results while the tournament is open', () => {
    const t = groupTable(tournament('active', [saved(2, 1, 3, 'Bears')]), 7, rules)
    expect(t.saved).toBe(false)
    expect(t.rows.map(r => [r.participantId, r.points])).toEqual([[1, 3], [2, 0]])
    expect(t.names.get(1)?.display_name).toBe('Lions (renamed)')
  })

  it('shows the saved table, with names as they were, once closed', () => {
    // saved rows deliberately differ from the results, to prove they win
    const t = groupTable(tournament('completed', [saved(1, 2, 0, 'Lions'), saved(2, 1, 3, 'Bears')]), 7, rules)
    expect(t.saved).toBe(true)
    expect(t.rows.map(r => [r.participantId, r.rank, r.points])).toEqual([[2, 1, 3], [1, 2, 0]])
    expect(t.names.get(1)?.display_name).toBe('Lions')
    expect(t.rows[0].stats).not.toHaveProperty('team_name')
  })

  it('falls back to working it out if a closed tournament has no saved table', () => {
    expect(groupTable(tournament('completed', []), 7, rules).saved).toBe(false)
  })
})
