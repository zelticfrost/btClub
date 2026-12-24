import type { Fixture, Round, Stage } from './types'

/** Later stages first. */
export function stagesNewestFirst(stages: Stage[]): Stage[] {
  return [...stages].sort((a, b) => b.sequence_order - a.sequence_order)
}

/**
 * Later rounds first (the final above the semi-finals, matchday 3 above matchday 1).
 * Within a round, keeps creation order, so the final stays above the third-place match.
 */
export function fixturesNewestFirst(fixtures: Fixture[], rounds: Round[]): Fixture[] {
  const seq = new Map(rounds.map(r => [r.round_id, r.sequence_order]))
  const roundOf = (f: Fixture) => seq.get(f.round_id ?? -1) ?? f.metadata?.round ?? 0
  return [...fixtures].sort((a, b) => roundOf(b) - roundOf(a) || a.fixture_id - b.fixture_id)
}
