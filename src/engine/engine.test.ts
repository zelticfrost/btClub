import { describe, expect, it } from 'vitest'
import { roundRobin, drawGroups } from './roundRobin'
import { singleElimination, seedOrder } from './bracket'
import { computeStandings } from './standings'
import { qualifiersFromGroups } from './qualify'

const S = { win: 3, draw: 1, loss: 0 }
const TB = [
  { stat_key: 'head_to_head', direction: 'desc' as const },
  { stat_key: 'goal_diff', direction: 'desc' as const },
  { stat_key: 'goals_for', direction: 'desc' as const },
]

describe('roundRobin', () => {
  it('4 teams, 1 leg = 6 fixtures over 3 rounds, each pair once', () => {
    const f = roundRobin([1, 2, 3, 4])
    expect(f).toHaveLength(6)
    expect(new Set(f.map(x => x.round)).size).toBe(3)
    const pairs = new Set(f.map(x => [x.homeId, x.awayId].sort().join('-')))
    expect(pairs.size).toBe(6)
  })
  it('5 teams uses byes: 10 fixtures over 5 rounds', () => {
    const f = roundRobin([1, 2, 3, 4, 5])
    expect(f).toHaveLength(10)
    expect(Math.max(...f.map(x => x.round))).toBe(5)
  })
  it('2 legs doubles fixtures and swaps home/away', () => {
    const f = roundRobin([1, 2, 3, 4], 2)
    expect(f).toHaveLength(12)
    const l1 = f.find(x => x.leg === 1 && x.homeId === 1 && x.awayId === 2) ?? f.find(x => x.leg === 1 && x.homeId === 2 && x.awayId === 1)!
    expect(f.some(x => x.leg === 2 && x.homeId === l1.awayId && x.awayId === l1.homeId)).toBe(true)
  })
  it('snake draw spreads seeds', () => {
    expect(drawGroups([1, 2, 3, 4, 5, 6, 7, 8], 2)).toEqual([[1, 4, 5, 8], [2, 3, 6, 7]])
  })
})

describe('singleElimination', () => {
  it('seed order for 8', () => expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]))
  it('16 teams: 15 fixtures, final has no winnerNext', () => {
    const f = singleElimination(Array.from({ length: 16 }, (_, i) => i + 1))
    expect(f).toHaveLength(15)
    expect(f.filter(x => !x.winnerNext)).toHaveLength(1)
    expect(f.filter(x => x.round === 1)[0]).toMatchObject({ homeId: 1, awayId: 16 })
  })
  it('6 teams: top 2 seeds get byes and are pre-placed in round 2', () => {
    const f = singleElimination([1, 2, 3, 4, 5, 6])
    expect(f).toHaveLength(5) // 2 first-round + 2 semis + final
    const r2 = f.filter(x => x.round === 2)
    expect(r2.map(x => [x.homeId, x.awayId]).flat().filter(Boolean).sort()).toEqual([1, 2])
  })
  it('third place match wired from semis', () => {
    const f = singleElimination([1, 2, 3, 4], { thirdPlace: true })
    expect(f.filter(x => x.loserNext)).toHaveLength(2)
    expect(f.find(x => x.key === 'ko-third')).toBeTruthy()
  })
})

describe('computeStandings', () => {
  it('ranks by points then goal difference', () => {
    const rows = computeStandings([1, 2, 3], [
      { fixtureId: 1, homeId: 1, awayId: 2, homeScore: 3, awayScore: 0 },
      { fixtureId: 2, homeId: 2, awayId: 3, homeScore: 1, awayScore: 0 },
      { fixtureId: 3, homeId: 3, awayId: 1, homeScore: 0, awayScore: 1 },
    ], S, TB)
    expect(rows.map(r => r.participantId)).toEqual([1, 2, 3])
    expect(rows[0]).toMatchObject({ points: 6, played: 2, won: 2 })
  })
  it('head to head beats overall goal difference', () => {
    // 1 and 2 both on 6 points. 1 beat 2 directly, but 2 has the far better goal difference.
    const results = [
      { fixtureId: 1, homeId: 1, awayId: 2, homeScore: 1, awayScore: 0 },
      { fixtureId: 2, homeId: 1, awayId: 3, homeScore: 1, awayScore: 0 },
      { fixtureId: 3, homeId: 2, awayId: 3, homeScore: 5, awayScore: 0 },
      { fixtureId: 4, homeId: 2, awayId: 4, homeScore: 5, awayScore: 0 },
    ]
    const withH2H = computeStandings([1, 2, 3, 4], results, S, TB)
    expect(withH2H.slice(0, 2).map(r => r.participantId)).toEqual([1, 2])
    const gdOnly = computeStandings([1, 2, 3, 4], results, S, TB.slice(1))
    expect(gdOnly.slice(0, 2).map(r => r.participantId)).toEqual([2, 1])
  })
})

describe('qualifiersFromGroups', () => {
  it('takes top 2 per group plus best third-placed', () => {
    const mk = (id: number, pts: number, gd: number): any => ({ participantId: id, points: pts, rank: 0, stats: { goal_diff: gd, goals_for: 0 } })
    const g = [[mk(1, 9, 5), mk(2, 6, 1), mk(3, 4, 0), mk(4, 0, -6)], [mk(5, 7, 3), mk(6, 5, 0), mk(7, 5, 2), mk(8, 1, -5)]]
    expect(qualifiersFromGroups(g as any, 2, 1)).toEqual([1, 5, 2, 6, 7])
  })
})

describe('AFCON-style flow: 24 teams, 6 groups, top 2 + 4 best thirds -> 16-team bracket', () => {
  it('produces a full 15-match bracket from simulated group results', () => {
    const ids = Array.from({ length: 24 }, (_, i) => i + 1)
    const groups = drawGroups(ids, 6)
    expect(groups.every(g => g.length === 4)).toBe(true)
    const tables = groups.map(g => {
      const fx = roundRobin(g)
      expect(fx).toHaveLength(6)
      // lower id = stronger: wins 2-0
      const results = fx.map((f, i) => {
        const homeStronger = f.homeId! < f.awayId!
        return { fixtureId: i, homeId: f.homeId!, awayId: f.awayId!, homeScore: homeStronger ? 2 : 0, awayScore: homeStronger ? 0 : 2 }
      })
      return computeStandings(g, results, S, TB)
    })
    const q = qualifiersFromGroups(tables, 2, 4)
    expect(q).toHaveLength(16)
    expect(new Set(q).size).toBe(16)
    const bracket = singleElimination(q, { thirdPlace: true })
    expect(bracket).toHaveLength(16) // 15 + third place
  })
})
