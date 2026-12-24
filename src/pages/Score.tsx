import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { addEvent, deleteEvent, generateKnockout, groupStageComplete, listEvents, saveResult } from '../lib/api'
import type { Fixture, FixtureEvent } from '../lib/types'
import { FixtureRow, sides } from '../components/Fixture'
import { useAuth } from '../lib/auth'
import { useTournament } from './Tournament'

const EVENT_TYPES = [['goal', 'Goal'], ['penalty_goal', 'Penalty'], ['own_goal', 'Own goal'], ['yellow_card', 'Yellow'], ['red_card', 'Red']] as const

export default function Score() {
  const id = Number(useParams().id)
  const { role, loading } = useAuth()
  const { data, rules, err, reload } = useTournament(id)
  const [sel, setSel] = useState<Fixture | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  if (loading) return <p>Loading…</p>
  if (!role) return <p className="error">Sign in as a scorer or admin to enter results.</p>
  if (err) return <p className="error">{err}</p>
  if (!data || !rules) return <p>Loading…</p>
  if (data.tournament.status === 'completed') {
    return (
      <section>
        <h2>{data.tournament.name}</h2>
        <p>This tournament is closed, so its results can't be changed.{role === 'admin' ? ' To correct something, reopen it from the tournament page first.' : ' Ask an admin if something needs correcting.'}</p>
        <p><Link to={`/tournament/${id}`}>← View tournament</Link></p>
      </section>
    )
  }

  const koStage = data.stages.find(s => s.format === 'single_elimination')
  const open = data.fixtures.filter(f => f.status !== 'completed' && sides(f).home && sides(f).away)
  const selected = sel ? data.fixtures.find(f => f.fixture_id === sel.fixture_id) ?? null : null

  const makeKnockout = async () => {
    try { await generateKnockout(data, rules); setMsg('Knockout bracket created.'); await reload() }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <section>
      <h2>Enter results · {data.tournament.name}</h2>
      <p><Link to={`/tournament/${id}`}>← View tournament</Link></p>
      {msg && <p className="hint">{msg}</p>}

      {role === 'admin' && !koStage && data.stages.some(s => s.format === 'group_stage') && (
        <button disabled={!groupStageComplete(data)} onClick={makeKnockout}>Generate knockout from group results</button>
      )}

      <h3>Ready to score</h3>
      {open.length === 0 && <p>Nothing waiting for a result.</p>}
      {open.map(f => <FixtureRow key={f.fixture_id} f={f} onClick={() => setSel(f)} />)}

      {selected && (
        <ResultForm key={selected.fixture_id} f={selected}
          knockout={selected.stage_id === koStage?.stage_id}
          onSaved={async () => { setSel(null); await reload() }} />
      )}

      <h3>Completed (tap to correct)</h3>
      {data.fixtures.filter(f => f.status === 'completed').map(f => <FixtureRow key={f.fixture_id} f={f} onClick={() => setSel(f)} />)}
    </section>
  )
}

function ResultForm({ f, knockout, onSaved }: { f: Fixture; knockout: boolean; onSaved: () => Promise<void> }) {
  const { home, away } = sides(f)
  const [h, setH] = useState(String(home?.score ?? 0))
  const [a, setA] = useState(String(away?.score ?? 0))
  const [ph, setPh] = useState('0')
  const [pa, setPa] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const [events, setEvents] = useState<FixtureEvent[]>([])
  const [evType, setEvType] = useState<string>('goal')
  const [evTeam, setEvTeam] = useState<number>(home?.participant_id ?? 0)
  const [evMin, setEvMin] = useState('1')
  const [evPlayer, setEvPlayer] = useState('')

  const loadEvents = () => listEvents(f.fixture_id).then(setEvents).catch(e => setError(e.message))
  useEffect(() => { void loadEvents() }, [f.fixture_id])

  const draw = Number(h) === Number(a)
  const save = async () => {
    setError(null)
    try {
      await saveResult(f, { fixtureId: f.fixture_id, home: Number(h), away: Number(a), penalties: knockout && draw ? [Number(ph), Number(pa)] : undefined }, knockout)
      await onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const addEv = async () => {
    try { await addEvent({ fixtureId: f.fixture_id, teamId: evTeam, type: evType, minute: Number(evMin), player: evPlayer }); setEvPlayer(''); await loadEvents() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="card">
      <div className="scoreline">
        <span>{home?.participant.display_name}</span>
        <input type="number" min={0} value={h} onChange={e => setH(e.target.value)} />
        <span>–</span>
        <input type="number" min={0} value={a} onChange={e => setA(e.target.value)} />
        <span>{away?.participant.display_name}</span>
      </div>
      {knockout && draw && (
        <div className="scoreline"><span>Penalties</span>
          <input type="number" min={0} value={ph} onChange={e => setPh(e.target.value)} /><span>–</span>
          <input type="number" min={0} value={pa} onChange={e => setPa(e.target.value)} /></div>
      )}
      {error && <p className="error">{error}</p>}
      <button onClick={save}>Save result</button>

      <h4>Match events</h4>
      <ul className="list">
        {events.map(e => (
          <li key={e.fixture_event_id}>{e.minute}' {e.event_type.replace('_', ' ')} · {e.metadata?.player || '—'} ({e.team_id === home?.participant_id ? home?.participant.display_name : away?.participant.display_name})
            <button onClick={async () => { await deleteEvent(e.fixture_event_id); await loadEvents() }}>×</button></li>
        ))}
      </ul>
      <div className="row">
        <select value={evType} onChange={e => setEvType(e.target.value)}>{EVENT_TYPES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
        <select value={evTeam} onChange={e => setEvTeam(Number(e.target.value))}>
          <option value={home?.participant_id}>{home?.participant.display_name}</option>
          <option value={away?.participant_id}>{away?.participant.display_name}</option>
        </select>
        <input type="number" min={0} value={evMin} onChange={e => setEvMin(e.target.value)} style={{ width: 70 }} />
        <input placeholder="Player" value={evPlayer} onChange={e => setEvPlayer(e.target.value)} />
        <button onClick={addEv}>Add</button>
      </div>
    </div>
  )
}
