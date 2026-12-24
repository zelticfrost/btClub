import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import PasswordField from '../components/PasswordField'

/** Where the emailed reset link lands. Supabase signs the user in from the link, then they choose a password. */
export default function ResetPassword() {
  // An expired or already used link comes back with the error in the URL hash.
  const [linkFailed] = useState(() => new URLSearchParams(window.location.hash.slice(1)).has('error'))
  const [email, setEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const nav = useNavigate()

  useEffect(() => {
    // getSession waits until the link in the URL has been processed
    supabase.auth.getSession()
      .then(({ data }) => setEmail(data.session?.user.email ?? null))
      .finally(() => setLoading(false))
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) setErr(error.message); else nav('/', { replace: true })
  }

  if (loading) return <p>Loading…</p>
  if (linkFailed || !email) {
    return (
      <div className="card">
        <h2>This link doesn't work any more</h2>
        <p>Reset links expire and can only be used once.</p>
        <Link to="/forgot-password">Send a new link</Link>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="card">
      <h2>Set a new password</h2>
      <p>For {email}. Use at least 8 characters.</p>
      <PasswordField value={password} onChange={setPassword} placeholder="New password" isNew />
      <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      {err && <p className="error">{err}</p>}
    </form>
  )
}
