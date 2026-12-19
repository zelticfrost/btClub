import type { Fixture, Round } from '../lib/types'
import { FixtureRow } from './Fixture'

export function BracketView({ fixtures, rounds, onPick }: { fixtures: Fixture[]; rounds: Round[]; onPick?: (f: Fixture) => void }) {
  return (
    <div className="bracket">
      {rounds.map(r => (
        <div className="bracket-col" key={r.round_id}>
          <h4>{r.name}</h4>
          {fixtures.filter(f => f.round_id === r.round_id).map(f => (
            <FixtureRow key={f.fixture_id} f={f} onClick={onPick ? () => onPick(f) : undefined} />
          ))}
        </div>
      ))}
    </div>
  )
}
