import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { createTeam, createTournament, listTeams } from '../lib/api'
import type { Participant } from '../lib/types'
import { useAuth } from '../lib/auth'

export default function Admin() {
  const { role, loading } = useAuth()
  const nav = useNavigate()
  const [teams, setTeams] = useState<Participant[]>([])
  const [newTeam, setNewTeam] = useState('')
  const [picked, setPicked] = useState<number[]>([])  // order = seeding
  const [name, setName] = useState('')
  const [groupCount, setGroupCount] = useState(4)
  const [advance, setAdvance] = useState(2)
  const [bestOfNext, setBestOfNext] = useState(0)
  const [legs, setLegs] = useState<1 | 2>(1)
  const [third, setThird] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = () => listTeams().then(setTeams).catch(e => setErr(e.message))
  useEffect(() => { void refresh() }, [])

  if (loading) return <p>Loading…</p>
  if (role !== 'admin') return <p className="error">Admins only. Sign in with an admin account.</p>

  const addTeam = async (e: FormEvent) => {
    e.preventDefault()
    if (!newTeam.trim()) return
    try { const t = await createTeam(newTeam.trim()); setNewTeam(''); await refresh(); setPicked(p => [...p, t.participant_id]) }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  const toggle = (id: number) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const move = (i: number, d: number) => setPicked(p => { const a = [...p]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a })

  const perGroup = groupCount > 0 ? Math.floor(picked.length / groupCount) : 0
  const problem =
    !name.trim() ? 'Give the tournament a name.'
    : picked.length < 2 ? 'Pick at least two teams.'
    : groupCount > 0 && picked.length % groupCount !== 0 ? `${picked.length} teams don't split evenly into ${groupCount} groups.`
    : groupCount > 0 && perGroup < 2 ? 'Each group needs at least 2 teams.'
    : groupCount > 0 && advance >= perGroup + (bestOfNext > 0 ? 1 : 0) && advance > perGroup ? 'Advance count exceeds group size.'
    : null

  const create = async () => {
    setBusy(true); setErr(null)
    try {
      const id = await createTournament({ name: name.trim(), teamIds: picked, groupCount, advancePerGroup: advance, bestOfNext, legs, thirdPlace: third })
      nav(`/tournament/${id}`)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }

  return (
    <section>
      <h2>New tournament</h2>
      <form onSubmit={addTeam} className="row">
        <input placeholder="Add a team…" value={newTeam} onChange={e => setNewTeam(e.target.value)} />
        <button type="submit">Add team</button>
      </form>

      <h3>Teams ({picked.length} selected)</h3>
      <div className="chips">
        {teams.map(t => <button key={t.participant_id} className={picked.includes(t.participant_id) ? 'on' : ''} onClick={() => toggle(t.participant_id)}>{t.display_name}</button>)}
      </div>

      {picked.length > 0 && (
        <>
          <h3>Seeding (best first)</h3>
          <ol className="seeds">
            {picked.map((id, i) => (
              <li key={id}>{teams.find(t => t.participant_id === id)?.display_name}
                <button onClick={() => move(i, -1)}>↑</button><button onClick={() => move(i, 1)}>↓</button></li>
            ))}
          </ol>
        </>
      )}

      <h3>Format</h3>
      <label>Name <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Africa Cup of Nations 2027" /></label>
      <label>Groups (0 = straight knockout) <input type="number" min={0} value={groupCount} onChange={e => setGroupCount(Number(e.target.value))} /></label>
      {groupCount > 0 && <>
        <label>Advance per group <input type="number" min={1} value={advance} onChange={e => setAdvance(Number(e.target.value))} /></label>
        <label>Plus best of next-placed <input type="number" min={0} value={bestOfNext} onChange={e => setBestOfNext(Number(e.target.value))} /></label>
        <label>Legs per pairing <select value={legs} onChange={e => setLegs(Number(e.target.value) as 1 | 2)}><option value={1}>1</option><option value={2}>2</option></select></label>
      </>}
      <label><input type="checkbox" checked={third} onChange={e => setThird(e.target.checked)} /> Third-place match</label>

      {problem && <p className="hint">{problem}</p>}
      {err && <p className="error">{err}</p>}
      <button disabled={Boolean(problem) || busy} onClick={create}>{busy ? 'Creating…' : 'Create tournament'}</button>
    </section>
  )
}
