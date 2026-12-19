import type { PlannedFixture } from './types'

/** Circle method. legs=2 repeats every round with home/away swapped. */
export function roundRobin(ids: number[], legs = 1): PlannedFixture[] {
  const teams: (number | null)[] = [...ids]
  if (teams.length % 2 === 1) teams.push(null) // bye
  const n = teams.length
  const rounds = n - 1
  const out: PlannedFixture[] = []
  const rot = [...teams]
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = rot[i]
      const b = rot[n - 1 - i]
      if (a === null || b === null) continue
      // alternate home/away so no team gets long streaks
      const flip = (r + i) % 2 === 1
      const home = flip ? b : a
      const away = flip ? a : b
      for (let leg = 1; leg <= legs; leg++) {
        const swap = leg % 2 === 0
        out.push({
          key: `rr-${r + 1}-${leg}-${home}-${away}`,
          round: r + 1 + (leg - 1) * rounds,
          leg,
          homeId: swap ? away : home,
          awayId: swap ? home : away,
        })
      }
    }
    // keep first fixed, rotate the rest
    rot.splice(1, 0, rot.pop() as number | null)
  }
  return out.sort((x, y) => x.round - y.round)
}

/** Split seeded participants into groups by snake draft (1..G, G..1, ...). */
export function drawGroups(ids: number[], groupCount: number): number[][] {
  const groups: number[][] = Array.from({ length: groupCount }, () => [])
  ids.forEach((id, i) => {
    const pass = Math.floor(i / groupCount)
    const pos = i % groupCount
    groups[pass % 2 === 0 ? pos : groupCount - 1 - pos].push(id)
  })
  return groups
}
