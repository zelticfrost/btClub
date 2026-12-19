import type { Fixture } from '../lib/types'

export function sides(f: Fixture) {
  return {
    home: f.fixture_participant.find(p => p.side === 'home'),
    away: f.fixture_participant.find(p => p.side === 'away'),
  }
}

export function FixtureRow({ f, onClick }: { f: Fixture; onClick?: () => void }) {
  const { home, away } = sides(f)
  const done = f.status === 'completed'
  const pen = home?.result_detail?.penalties
  return (
    <div className={`fixture${onClick ? ' clickable' : ''}`} onClick={onClick}>
      <span className={`team home${done && home?.is_winner ? ' win' : ''}`}>{home?.participant.display_name ?? 'TBD'}</span>
      <span className="score">
        {done ? `${home?.score} – ${away?.score}` : 'v'}
        {done && pen ? <small> ({pen[0]}–{pen[1]} pens)</small> : null}
      </span>
      <span className={`team away${done && away?.is_winner ? ' win' : ''}`}>{away?.participant.display_name ?? 'TBD'}</span>
    </div>
  )
}
