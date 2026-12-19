import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listTournaments } from '../lib/api'
import type { TournamentRow } from '../lib/types'

export default function Home() {
  const [rows, setRows] = useState<TournamentRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { listTournaments().then(setRows).catch(e => setErr(String(e.message ?? e))) }, [])
  if (err) return <p className="error">{err}</p>
  if (!rows) return <p>Loading…</p>
  return (
    <section>
      <h2>Tournaments</h2>
      {rows.length === 0 && <p>No tournaments yet.</p>}
      <ul className="list">
        {rows.map(t => <li key={t.tournament_id}><Link to={`/tournament/${t.tournament_id}`}>{t.name}</Link></li>)}
      </ul>
    </section>
  )
}
