import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, type Session } from '@/lib/api'
import { needsTwoFactor } from '@/lib/permissions'
import type { ChecklistItem, Client, DocumentRow, FaqEntry, Message, Organization, Period, Profile } from '@/lib/types'

interface Data {
  org: Organization | null
  profiles: Profile[]
  clients: Client[]
  periods: Period[]
  items: ChecklistItem[]
  documents: DocumentRow[]
  latest: Message[]
  faq: FaqEntry[]
}

interface AppData extends Data {
  /** Signed in and allowed to load data (staff have passed two-step sign-in). */
  user: Profile | null
  /** Signed in with a password but the authenticator code is still owed. */
  pendingMfa: Profile | null
  booting: boolean
  byId: { profile: Map<string, Profile>; client: Map<string, Client> }
  reloadSession(): Promise<void>
  refresh(): Promise<void>
  signOut(): Promise<void>
}

const EMPTY: Data = { org: null, profiles: [], clients: [], periods: [], items: [], documents: [], latest: [], faq: [] }
const Ctx = createContext<AppData | null>(null)

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [booting, setBooting] = useState(true)
  const [data, setData] = useState<Data>(EMPTY)

  const ready = !!session && (!needsTwoFactor(session.profile.role) || session.aal === 'aal2')

  const refresh = useCallback(async () => {
    const s = await api.session()
    if (!s || (needsTwoFactor(s.profile.role) && s.aal !== 'aal2')) return
    if (!s.profile.org_id) {
      setData(EMPTY)
      return
    }
    const [org, profiles, clients, periods, items, documents, latest, faq] = await Promise.all([
      api.organization(),
      api.listProfiles(),
      api.listClients(),
      api.listPeriods(),
      api.listChecklist(),
      api.listDocuments(),
      api.listLatestMessages(),
      api.listFaq(),
    ])
    setData({ org, profiles, clients, periods, items, documents, latest, faq })
  }, [])

  const reloadSession = useCallback(async () => {
    const s = await api.session()
    setSession(s)
    if (s) await refresh()
    else setData(EMPTY)
  }, [refresh])

  useEffect(() => {
    // Loads the session from the API once on mount; the state updates happen after the request resolves.
    // oxlint-disable-next-line react/set-state-in-effect
    reloadSession()
      .catch(() => setSession(null))
      .finally(() => setBooting(false))
  }, [reloadSession])

  const value = useMemo<AppData>(
    () => ({
      ...data,
      user: ready ? session!.profile : null,
      pendingMfa: session && !ready ? session.profile : null,
      booting,
      byId: {
        profile: new Map(data.profiles.map((x) => [x.id, x])),
        client: new Map(data.clients.map((x) => [x.id, x])),
      },
      reloadSession,
      refresh,
      async signOut() {
        await api.signOut()
        setSession(null)
        setData(EMPTY)
      },
    }),
    [data, ready, session, booting, reloadSession, refresh],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAppData() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAppData must be used inside AppDataProvider')
  return v
}

/** For screens that only render after sign-in. */
export function useMe() {
  const { user } = useAppData()
  if (!user) throw new Error('Not signed in')
  return user
}
