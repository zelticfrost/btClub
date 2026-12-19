import type { MatchResult, ScoringParams, StandingRow, Tiebreaker } from './types'

interface Acc { id: number; played: number; won: number; drawn: number; lost: number; points: number; gf: number; ga: number }

function accumulate(ids: number[], results: MatchResult[], s: ScoringParams): Map<number, Acc> {
  const m = new Map<number, Acc>()
  for (const id of ids) m.set(id, { id, played: 0, won: 0, drawn: 0, lost: 0, points: 0, gf: 0, ga: 0 })
  for (const r of results) {
    const h = m.get(r.homeId)
    const a = m.get(r.awayId)
    if (!h || !a) continue
    h.played++; a.played++
    h.gf += r.homeScore; h.ga += r.awayScore
    a.gf += r.awayScore; a.ga += r.homeScore
    if (r.homeScore > r.awayScore) { h.won++; a.lost++; h.points += s.win; a.points += s.loss }
    else if (r.homeScore < r.awayScore) { a.won++; h.lost++; a.points += s.win; h.points += s.loss }
    else { h.drawn++; a.drawn++; h.points += s.draw; a.points += s.draw }
  }
  return m
}

function statValue(a: Acc, key: string): number {
  switch (key) {
    case 'points': return a.points
    case 'goals_for': return a.gf
    case 'goals_against': return a.ga
    case 'goal_diff': return a.gf - a.ga
    case 'wins': return a.won
    default: return 0
  }
}

/**
 * Rank participants by points, then the ordered tiebreakers from the rule table.
 * 'head_to_head' re-ranks the tied subset using only matches among those teams
 * (points, then goal difference, then goals for), as most football competitions do.
 */
export function computeStandings(
  ids: number[],
  results: MatchResult[],
  scoring: ScoringParams,
  tiebreakers: Tiebreaker[],
): StandingRow[] {
  const acc = accumulate(ids, results, scoring)

  const rankGroup = (group: number[], tbs: Tiebreaker[]): number[][] => {
    // returns ordered list of tie-groups (each inner array = still tied)
    if (group.length <= 1 || tbs.length === 0) return [group]
    const [tb, ...rest] = tbs
    let keyed: [number, number][]
    if (tb.stat_key === 'head_to_head') {
      const sub = new Set(group)
      const mini = accumulate(group, results.filter(r => sub.has(r.homeId) && sub.has(r.awayId)), scoring)
      keyed = group.map(id => {
        const a = mini.get(id)!
        return [id, a.points * 1_000_000 + (a.gf - a.ga) * 1_000 + a.gf]
      })
    } else {
      keyed = group.map(id => [id, statValue(acc.get(id)!, tb.stat_key)])
    }
    const dir = tb.direction === 'asc' ? 1 : -1
    keyed.sort((x, y) => dir * (x[1] - y[1]))
    const buckets: number[][] = []
    keyed.forEach(([id, v], i) => {
      if (i > 0 && v === keyed[i - 1][1]) buckets[buckets.length - 1].push(id)
      else buckets.push([id])
    })
    // h2h over a group can't fully resolve ties among ≥3 teams in a loop; recurse on remaining buckets
    return buckets.flatMap(b => (b.length === group.length && tb.stat_key === 'head_to_head' ? rankGroup(b, rest) : rankGroup(b, rest)))
  }

  const byPoints = [...ids].sort((a, b) => acc.get(b)!.points - acc.get(a)!.points)
  const pointBuckets: number[][] = []
  byPoints.forEach((id, i) => {
    if (i > 0 && acc.get(id)!.points === acc.get(byPoints[i - 1])!.points) pointBuckets[pointBuckets.length - 1].push(id)
    else pointBuckets.push([id])
  })

  const ordered: number[] = []
  for (const b of pointBuckets) for (const tied of rankGroup(b, tiebreakers)) ordered.push(...tied.sort((x, y) => x - y))

  return ordered.map((id, i) => {
    const a = acc.get(id)!
    return {
      participantId: id, played: a.played, won: a.won, drawn: a.drawn, lost: a.lost, points: a.points,
      stats: { goals_for: a.gf, goals_against: a.ga, goal_diff: a.gf - a.ga },
      rank: i + 1,
    }
  })
}
