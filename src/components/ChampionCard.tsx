import type { Podium } from '../lib/podium'

export function ChampionCard({ podium: p, official }: { podium: Podium; official: boolean }) {
  const home = p.final.fixture_participant.find(x => x.side === 'home')
  const away = p.final.fixture_participant.find(x => x.side === 'away')
  const pens = home?.result_detail?.penalties
  return (
    <div className="champion" role="status">
      <div className="trophy" aria-hidden="true">🏆</div>
      <div>
        <div className="label">Champion{official ? ' · Final result' : ''}</div>
        <div className="name">{p.champion.display_name}</div>
        <div className="detail">
          Final: {home?.participant.display_name} {home?.score}–{away?.score} {away?.participant.display_name}
          {pens && ` (${p.champion.display_name} won ${Math.max(...pens)}–${Math.min(...pens)} on penalties)`}
        </div>
        <div className="detail">Runner-up: {p.runnerUp.display_name}{p.third && ` · Third place: ${p.third.display_name}`}</div>
      </div>
    </div>
  )
}
