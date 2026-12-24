import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import PasswordField from '../components/PasswordField'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const nav = useNavigate()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setErr(error.message); else nav('/')
  }
  return (
    <form onSubmit={submit} className="card">
      <h2>Staff sign in</h2>
      <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
      <PasswordField value={password} onChange={setPassword} />
      <button type="submit">Sign in</button>
      {err && <p className="error">{err}</p>}
      <Link to="/forgot-password" state={{ email }}>Forgot password?</Link>
    </form>
  )
}
