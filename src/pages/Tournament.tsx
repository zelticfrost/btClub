import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { closeTournament, getRules, getTournament, groupTable, reopenTournament } from '../lib/api'
import type { Fixture, Rules, TournamentFull } from '../lib/types'
import { StandingsTable } from '../components/StandingsTable'
import { FixtureRow } from '../components/Fixture'
import { BracketView } from '../components/BracketView'
import { ChampionCard } from '../components/ChampionCard'
import { podium } from '../lib/podium'
import { fixturesNewestFirst, stagesNewestFirst } from '../lib/order'
import { useAuth } from '../lib/auth'

export function useTournament(id: number) {
  const [data, setData] = useState<TournamentFull | null>(null)
  const [rules, setRules] = useState<Rules | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const reload = useCallback(async () => {
    try { const [t, r] = await Promise.all([getTournament(id), getRules()]); setData(t); setRules(r); setErr(null) }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }, [id])
  useEffect(() => { void reload() }, [reload])
  return { data, rules, err, reload }
}

export default function TournamentPage() {
  const id = Number(useParams().id)
  const { data, rules, err, reload } = useTournament(id)
  const [busy, setBusy] = useState(false)
  const [actionErr, setActionErr] = useState<string | null>(null)
  const { role } = useAuth()
  const [tab, setTab] = useState<'fixtures' | 'standings' | 'bracket'>('fixtures')
  if (err) return <p className="error">{err}</p>
  if (!data || !rules) return <p>Loading…</p>

  const groupStage = data.stages.find(s => s.format === 'group_stage')
  const ko = data.stages.find(s => s.format === 'single_elimination')
  const koFixtures = data.fixtures.filter(f => f.stage_id === ko?.stage_id)
  const koRounds = data.rounds.filter(r => r.stage_id === ko?.stage_id)
  const roundName = new Map(data.rounds.map(r => [r.round_id, r.name]))
  const placings = podium(koFixtures)
  const label = (f: Fixture) => f.metadata?.label ?? roundName.get(f.round_id ?? -1)
  const newest = (fx: Fixture[]) => fixturesNewestFirst(fx, data.rounds)
  const closed = data.tournament.status === 'completed'
  const allPlayed = data.fixtures.length > 0 && data.fixtures.every(f => f.status === 'completed')

  const setClosed = async (close: boolean) => {
    const question = close
      ? `Close ${data.tournament.name}? This makes the results official, and nobody can change them until an admin reopens it.`
      : `Reopen ${data.tournament.name}? Scorers will be able to change results again.`
    if (!window.confirm(question)) return
    setBusy(true); setActionErr(null)
    try { await (close ? closeTournament(data, rules) : reopenTournament(id)); await reload() }
    catch (e) { setActionErr(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  return (
    <section>
      <h2>{data.tournament.name}</h2>
      {placings && <ChampionCard podium={placings} official={closed} />}
      {closed && <p className="hint">This tournament is closed. Its results are final.</p>}
      {role && !closed && <p><Link to={`/score/${id}`}>Enter results →</Link></p>}
      {role === 'admin' && (closed
        ? <p><button disabled={busy} onClick={() => setClosed(false)}>Reopen tournament</button></p>
        : allPlayed && <p><button disabled={busy} onClick={() => setClosed(true)}>Close tournament</button> <span className="hint">Makes the results official.</span></p>)}
      {actionErr && <p className="error">{actionErr}</p>}
      <nav className="tabs">
        {(['fixtures', 'standings', 'bracket'] as const).map(t => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
        ))}
      </nav>

      {tab === 'fixtures' && (
        <div>
          {stagesNewestFirst(data.stages).map(s => (
            <div key={s.stage_id}>
              <h3>{s.name}</h3>
              {data.groups.filter(g => g.stage_id === s.stage_id).length > 0
                ? data.groups.filter(g => g.stage_id === s.stage_id).map(g => (
                    <details key={g.group_id}>
                      <summary>{g.name}</summary>
                      {newest(data.fixtures.filter(f => f.group_id === g.group_id)).map(f => (
                        <div key={f.fixture_id}><small>{label(f)}</small><FixtureRow f={f} /></div>
                      ))}
                    </details>
                  ))
                : newest(data.fixtures.filter(f => f.stage_id === s.stage_id)).map(f => (
                    <div key={f.fixture_id}><small>{label(f)}</small><FixtureRow f={f} /></div>
                  ))}
            </div>
          ))}
        </div>
      )}

      {tab === 'standings' && (groupStage
        ? data.groups.filter(g => g.stage_id === groupStage.stage_id).map(g => {
            const table = groupTable(data, g.group_id, rules)
            const used = data.tournament.metadata?.final_rules?.scoring
            return (
              <div key={g.group_id}>
                <h3>{g.name}</h3>
                <StandingsTable rows={table.rows} names={table.names} advance={Number(groupStage.config.advance_per_group ?? 0)} />
                {table.saved && <p className="hint">Final table, saved when the tournament closed{used ? ` (${used.win} points for a win, ${used.draw} for a draw)` : ''}.</p>}
              </div>
            )
          })
        : <p>No group stage in this tournament.</p>)}

      {tab === 'bracket' && (ko ? <BracketView fixtures={koFixtures} rounds={koRounds} /> : <p>The knockout bracket appears once the group stage is finished.</p>)}
    </section>
  )
}
