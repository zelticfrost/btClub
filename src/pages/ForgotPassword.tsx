import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function ForgotPassword() {
  const typed = (useLocation().state as { email?: string } | null)?.email ?? ''
  const [email, setEmail] = useState(typed)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
    setBusy(false)
    if (error) setErr(error.message); else setSent(true)
  }

  if (sent) {
    return (
      <div className="card">
        <h2>Check your email</h2>
        <p>If {email} has a staff account, we've sent it a link to set a new password. It can take a few minutes, so check your spam folder too.</p>
        <Link to="/login">Back to sign in</Link>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="card">
      <h2>Forgot your password?</h2>
      <p>Enter your staff email and we'll send you a link to set a new one.</p>
      <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
      <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      {err && <p className="error">{err}</p>}
      <Link to="/login">Back to sign in</Link>
    </form>
  )
}
