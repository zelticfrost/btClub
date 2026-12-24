import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { configured, supabase } from './lib/supabase'
import Home from './pages/Home'
import TournamentPage from './pages/Tournament'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Admin from './pages/Admin'
import Score from './pages/Score'

function Nav() {
  const { role, email } = useAuth()
  return (
    <header>
      <Link to="/" className="brand">btClub</Link>
      <nav>
        {role === 'admin' && <Link to="/admin">New tournament</Link>}
        {role ? <button onClick={() => supabase.auth.signOut()}>Sign out ({email})</button> : <Link to="/login">Staff sign in</Link>}
      </nav>
    </header>
  )
}

export default function App() {
  if (!configured) {
    return <main><h2>Supabase isn't configured</h2><p>Copy <code>.env.example</code> to <code>.env</code> and fill in your project URL and anon key.</p></main>
  }
  return (
    <AuthProvider>
      <BrowserRouter>
        <Nav />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/tournament/:id" element={<TournamentPage />} />
            <Route path="/score/:id" element={<Score />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
          </Routes>
        </main>
      </BrowserRouter>
    </AuthProvider>
  )
}
