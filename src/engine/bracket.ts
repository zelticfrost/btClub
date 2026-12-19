import type { PlannedFixture } from './types'

function roundName(teamsInRound: number): string {
  switch (teamsInRound) {
    case 2: return 'Final'
    case 4: return 'Semi-finals'
    case 8: return 'Quarter-finals'
    default: return `Round of ${teamsInRound}`
  }
}

/** Standard seed order for a bracket of size n (power of 2): 1 v n, 2 v n-1 ... arranged so 1 and 2 meet only in the final. */
export function seedOrder(size: number): number[] {
  let order = [1]
  while (order.length < size) {
    const next: number[] = []
    const total = order.length * 2
    for (const s of order) next.push(s, total + 1 - s)
    order = next
  }
  return order
}

/**
 * Single-elimination bracket. `seeded` is ordered best seed first.
 * Non-power-of-2 fields get byes for top seeds (a null opponent); bye fixtures are
 * omitted and the advancing team is placed directly into the next round.
 */
export function singleElimination(seeded: number[], opts: { thirdPlace?: boolean } = {}): PlannedFixture[] {
  const n = seeded.length
  if (n < 2) return []
  let size = 2
  while (size < n) size *= 2
  const order = seedOrder(size)
  const slotTeam = (seed: number) => (seed <= n ? seeded[seed - 1] : null)

  const rounds = Math.log2(size)
  const fixtures: PlannedFixture[] = []
  const keyOf = (r: number, m: number) => `ko-${r}-${m}`

  for (let r = 1; r <= rounds; r++) {
    const matches = size / 2 ** r
    const label = roundName(matches * 2)
    for (let m = 0; m < matches; m++) {
      const f: PlannedFixture = { key: keyOf(r, m), round: r, leg: 1, homeId: null, awayId: null, label }
      if (r < rounds) f.winnerNext = { key: keyOf(r + 1, Math.floor(m / 2)), slot: m % 2 === 0 ? 'home' : 'away' }
      if (r === 1) {
        f.homeId = slotTeam(order[m * 2])
        f.awayId = slotTeam(order[m * 2 + 1])
      }
      fixtures.push(f)
    }
  }

  // Resolve byes: a round-1 match with one empty side is not played.
  const byKey = new Map(fixtures.map(f => [f.key, f]))
  const removed = new Set<string>()
  for (const f of fixtures.filter(x => x.round === 1)) {
    if ((f.homeId === null) !== (f.awayId === null)) {
      const advancing = (f.homeId ?? f.awayId) as number
      const next = byKey.get(f.winnerNext!.key)!
      if (f.winnerNext!.slot === 'home') next.homeId = advancing
      else next.awayId = advancing
      removed.add(f.key)
    }
  }
  const result = fixtures.filter(f => !removed.has(f.key))

  if (opts.thirdPlace && rounds >= 2) {
    const semis = result.filter(f => f.round === rounds - 1)
    const third: PlannedFixture = { key: 'ko-third', round: rounds, leg: 1, homeId: null, awayId: null, label: 'Third place' }
    semis.forEach((s, i) => { s.loserNext = { key: third.key, slot: i === 0 ? 'home' : 'away' } })
    result.push(third)
  }
  return result
}
