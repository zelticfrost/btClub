import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getRules, getTournament, groupStandings } from '../lib/api'
import type { Fixture, Participant, Rules, TournamentFull } from '../lib/types'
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
  const { data, rules, err } = useTournament(id)
  const { role } = useAuth()
  const [tab, setTab] = useState<'fixtures' | 'standings' | 'bracket'>('fixtures')
  const names = useMemo(() => new Map<number, Participant>((data?.entries ?? []).map(e => [e.participant_id, e.participant])), [data])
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

  return (
    <section>
      <h2>{data.tournament.name}</h2>
      {placings && <ChampionCard podium={placings} />}
      {role && <p><Link to={`/score/${id}`}>Enter results →</Link></p>}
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
        ? data.groups.filter(g => g.stage_id === groupStage.stage_id).map(g => (
            <div key={g.group_id}>
              <h3>{g.name}</h3>
              <StandingsTable rows={groupStandings(data, g.group_id, rules)} names={names} advance={Number(groupStage.config.advance_per_group ?? 0)} />
            </div>
          ))
        : <p>No group stage in this tournament.</p>)}

      {tab === 'bracket' && (ko ? <BracketView fixtures={koFixtures} rounds={koRounds} /> : <p>The knockout bracket appears once the group stage is finished.</p>)}
    </section>
  )
}
