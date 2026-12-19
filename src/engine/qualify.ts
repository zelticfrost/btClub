import type { StandingRow } from './types'

/**
 * Pick qualifiers from group tables: top `perGroup` of each group, plus the best
 * `bestOfNext` teams among those finishing at position perGroup+1 (e.g. AFCON's best third-placed teams).
 * Returned ordered best-first so it can seed a bracket directly.
 */
export function qualifiersFromGroups(groups: StandingRow[][], perGroup: number, bestOfNext = 0): number[] {
  const cmp = (a: StandingRow, b: StandingRow) =>
    b.points - a.points || b.stats.goal_diff - a.stats.goal_diff || b.stats.goals_for - a.stats.goals_for
  const direct = groups.flatMap(g => g.slice(0, perGroup)).sort(cmp)
  const next = groups.map(g => g[perGroup]).filter(Boolean).sort(cmp).slice(0, bestOfNext)
  return [...direct, ...next].map(r => r.participantId)
}
