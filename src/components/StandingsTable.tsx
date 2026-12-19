import type { StandingRow } from '../engine/types'
import type { Participant } from '../lib/types'

export function StandingsTable({ rows, names, advance }: { rows: StandingRow[]; names: Map<number, Participant>; advance?: number }) {
  return (
    <table className="standings">
      <thead><tr><th>#</th><th className="l">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.participantId} className={advance && r.rank <= advance ? 'advancing' : ''}>
            <td>{r.rank}</td>
            <td className="l">{names.get(r.participantId)?.display_name}</td>
            <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
            <td>{r.stats.goals_for}</td><td>{r.stats.goals_against}</td><td>{r.stats.goal_diff}</td>
            <td><b>{r.points}</b></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
