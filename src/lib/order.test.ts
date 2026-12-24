import { describe, expect, it } from 'vitest'
import { fixturesNewestFirst, stagesNewestFirst } from './order'
import type { Fixture, Round, Stage } from './types'

const round = (round_id: number, sequence_order: number): Round => ({ round_id, stage_id: 1, name: `R${sequence_order}`, sequence_order })
const fx = (fixture_id: number, round_id: number, label?: string): Fixture => ({
  fixture_id, stage_id: 1, group_id: null, round_id, status: 'scheduled', scheduled_at: null, leg_number: 1,
  winner_next_fixture_id: null, winner_next_slot: null, loser_next_fixture_id: null, loser_next_slot: null,
  metadata: label ? { label } : null, fixture_participant: [],
})

describe('newest first', () => {
  it('puts the final first, then third place, semis and quarters', () => {
    const rounds = [round(10, 1), round(11, 2), round(12, 3)]
    const fixtures = [fx(1, 10), fx(2, 10), fx(3, 10), fx(4, 10), fx(5, 11), fx(6, 11), fx(7, 12, 'Final'), fx(8, 12, 'Third place')]
    expect(fixturesNewestFirst(fixtures, rounds).map(f => f.fixture_id)).toEqual([7, 8, 5, 6, 1, 2, 3, 4])
  })

  it('puts later matchdays first and later stages first', () => {
    const rounds = [round(1, 1), round(2, 2), round(3, 3)]
    expect(fixturesNewestFirst([fx(2, 1), fx(3, 1), fx(4, 2), fx(6, 3), fx(5, 2)], rounds).map(f => f.fixture_id)).toEqual([6, 4, 5, 2, 3])
    const stage = (stage_id: number, sequence_order: number): Stage => ({ stage_id, name: '', format: '', sequence_order, config: {} })
    expect(stagesNewestFirst([stage(1, 1), stage(2, 2)]).map(s => s.stage_id)).toEqual([2, 1])
  })
})
