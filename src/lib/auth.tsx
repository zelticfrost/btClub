import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { myRole } from './api'

type Role = 'admin' | 'scorer' | null
const Ctx = createContext<{ role: Role; email: string | null; loading: boolean }>({ role: null, email: null, loading: true })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ role: Role; email: string | null; loading: boolean }>({ role: null, email: null, loading: true })
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase.auth.getSession()
      const role = data.session ? await myRole().catch(() => null) : null
      setState({ role, email: data.session?.user.email ?? null, loading: false })
    }
    void load()
    const { data: sub } = supabase.auth.onAuthStateChange(() => { void load() })
    return () => sub.subscription.unsubscribe()
  }, [])
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>
}
export const useAuth = () => useContext(Ctx)
