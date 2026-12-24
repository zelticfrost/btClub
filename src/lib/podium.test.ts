import { describe, expect, it } from 'vitest'
import { podium } from './podium'
import type { Fixture } from './types'

let nextId = 1
const team = (id: number) => ({ participant_id: id, display_name: `T${id}` })
function fx(id: number, home: number, away: number, opts: { score?: [number, number]; winner?: 'home' | 'away'; next?: number; loserNext?: number; pens?: [number, number] } = {}): Fixture {
  const done = opts.winner !== undefined
  const side = (s: 'home' | 'away', p: number, sc: number | null) => ({
    fixture_participant_id: nextId++, fixture_id: id, participant_id: p, side: s, score: done ? sc : null,
    is_winner: done ? opts.winner === s : null, result_detail: opts.pens ? { penalties: opts.pens } : {}, participant: team(p),
  })
  return {
    fixture_id: id, stage_id: 1, group_id: null, round_id: null, status: done ? 'completed' : 'scheduled', scheduled_at: null, leg_number: 1,
    winner_next_fixture_id: opts.next ?? null, winner_next_slot: opts.next ? 'home' : null,
    loser_next_fixture_id: opts.loserNext ?? null, loser_next_slot: opts.loserNext ? 'home' : null, metadata: null,
    fixture_participant: [side('home', home, opts.score?.[0] ?? 0), side('away', away, opts.score?.[1] ?? 0)],
  }
}

describe('podium', () => {
  it('is empty until the final has a winner', () => {
    expect(podium([])).toBeNull()
    expect(podium([fx(1, 1, 2)])).toBeNull()
  })

  it('final only: champion and runner-up, including on penalties', () => {
    const p = podium([fx(1, 1, 2, { score: [1, 1], winner: 'away', pens: [3, 4] })])
    expect(p?.champion.display_name).toBe('T2')
    expect(p?.runnerUp.display_name).toBe('T1')
    expect(p?.third).toBeNull()
  })

  it('finds the final and third place in a four-team bracket, in any order', () => {
    const fixtures = [
      fx(4, 2, 3, { winner: 'home' }),                     // third place match
      fx(1, 1, 4, { winner: 'home', next: 3, loserNext: 4 }),
      fx(2, 2, 3, { winner: 'away', next: 3, loserNext: 4 }),
      fx(3, 1, 3, { winner: 'away' }),                     // final
    ]
    const p = podium(fixtures)
    expect(p?.final.fixture_id).toBe(3)
    expect([p?.champion.display_name, p?.runnerUp.display_name, p?.third?.display_name]).toEqual(['T3', 'T1', 'T2'])
  })

  it('shows the podium before the third-place match is played', () => {
    const p = podium([fx(1, 1, 4, { winner: 'home', next: 3, loserNext: 4 }), fx(2, 2, 3, { winner: 'home', next: 3, loserNext: 4 }), fx(3, 1, 2, { winner: 'home' }), fx(4, 4, 3)])
    expect(p?.champion.display_name).toBe('T1')
    expect(p?.third).toBeNull()
  })

  it('ignores a completed semi-final when the final is still to play', () => {
    expect(podium([fx(1, 1, 4, { winner: 'home', next: 3 }), fx(2, 2, 3, { winner: 'home', next: 3 }), fx(3, 1, 2)])).toBeNull()
  })
})
