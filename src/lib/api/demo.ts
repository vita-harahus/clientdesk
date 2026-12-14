/**
 * Demo backend: data lives in localStorage and files in IndexedDB, so the app runs with no
 * accounts or servers. Every read and write goes through the same rules the database enforces
 * (src/lib/permissions.ts mirrors the RLS policies and triggers), so signing in as a client,
 * an accountant or the admin of the other firm shows exactly what that person would see.
 */
import { buildDataset, DEMO_PASSWORD, type Dataset } from '../seed'
import {
  canMovePeriod,
  canSeeClient,
  canSeeProfile,
  isStaff,
  can,
  ROLE_LABEL,
  PERIOD_STATUS_LABEL,
} from '../permissions'
import { newSecret, otpauthUrl, verifyTotp } from '../totp'
import type { Client, Invite, Profile } from '../types'
import { demoFiles } from './files'
import { AccessDeniedError, type DataApi, type Session } from './types'

const STORE_KEY = 'clientdesk.demo.v1'
const SESSION_KEY = 'clientdesk.demo.session'

type DemoDb = Dataset & { passwords: Record<string, string> }
interface DemoSession {
  uid: string
  aal: 'aal1' | 'aal2'
  enrollSecret?: string
}

const nowISO = () => new Date().toISOString()
const newId = () => crypto.randomUUID()
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))

const memory = new Map<string, string>()
const store = {
  get(k: string): string | null {
    try {
      return globalThis.localStorage?.getItem(k) ?? memory.get(k) ?? null
    } catch {
      return memory.get(k) ?? null
    }
  },
  set(k: string, v: string) {
    memory.set(k, v)
    try {
      globalThis.localStorage?.setItem(k, v)
    } catch {
      /* memory only */
    }
  },
  remove(k: string) {
    memory.delete(k)
    try {
      globalThis.localStorage?.removeItem(k)
    } catch {
      /* memory only */
    }
  },
}

function fresh(): DemoDb {
  return { ...buildDataset(), passwords: {} }
}

function load(): DemoDb {
  const raw = store.get(STORE_KEY)
  if (raw) {
    try {
      return JSON.parse(raw) as DemoDb
    } catch {
      /* rebuild */
    }
  }
  const data = fresh()
  store.set(STORE_KEY, JSON.stringify(data))
  return data
}

export function createDemoApi(): DataApi {
  let db = load()
  const save = () => store.set(STORE_KEY, JSON.stringify(db))

  const readSession = (): DemoSession | null => {
    const raw = store.get(SESSION_KEY)
    if (!raw) return null
    try {
      return JSON.parse(raw) as DemoSession
    } catch {
      return null
    }
  }
  const writeSession = (s: DemoSession | null) =>
    s ? store.set(SESSION_KEY, JSON.stringify(s)) : store.remove(SESSION_KEY)

  /** The signed-in person. Staff must have finished two-step sign-in (like RLS checking aal2). */
  const me = (): Profile => {
    const s = readSession()
    const user = s && db.profiles.find((p) => p.id === s.uid)
    if (!s || !user) throw new AccessDeniedError('Please sign in.')
    if (isStaff(user.role) && s.aal !== 'aal2') throw new AccessDeniedError('Finish two-step sign-in first.')
    return user
  }
  const pending = (): Profile => {
    const s = readSession()
    const user = s && db.profiles.find((p) => p.id === s.uid)
    if (!s || !user) throw new AccessDeniedError('Please sign in.')
    return user
  }

  const clientOf = (id: string) => db.clients.find((c) => c.id === id)
  const visibleClient = (u: Profile, id: string): Client => {
    const c = clientOf(id)
    if (!c || !canSeeClient(u, c)) throw new AccessDeniedError('Client not found or not visible to you.')
    return c
  }
  const periodClient = (u: Profile, periodId: string) => {
    const p = db.periods.find((x) => x.id === periodId)
    if (!p) throw new AccessDeniedError('Period not found.')
    return { period: p, client: visibleClient(u, p.client_id) }
  }
  const itemCtx = (u: Profile, itemId: string) => {
    const item = db.checklist_items.find((i) => i.id === itemId)
    if (!item) throw new AccessDeniedError('Checklist item not found.')
    return { item, ...periodClient(u, item.period_id) }
  }
  const log = (
    u: Profile | null,
    org: string,
    action: string,
    entity: string,
    entityId: string | null,
    detail: string,
  ) =>
    db.audit_log.unshift({
      id: newId(),
      org_id: org,
      user_id: u?.id ?? null,
      action,
      entity,
      entity_id: entityId,
      detail,
      created_at: nowISO(),
    })
  const staffOnly = (u: Profile) => {
    if (!isStaff(u.role)) throw new AccessDeniedError()
  }
  const adminOnly = (u: Profile) => {
    if (u.role !== 'admin') throw new AccessDeniedError('Only the firm admin can do this.')
  }

  const afterPassword = (user: Profile): 'done' | 'mfa_challenge' | 'mfa_enroll' => {
    if (!isStaff(user.role)) {
      writeSession({ uid: user.id, aal: 'aal1' })
      if (user.org_id) log(user, user.org_id, 'auth.signed_in', 'profile', user.id, 'Signed in with password')
      save()
      return 'done'
    }
    writeSession({ uid: user.id, aal: 'aal1' })
    return db.mfa_secrets[user.id] ? 'mfa_challenge' : 'mfa_enroll'
  }

  const inviteInfo = (inv: Invite) => ({
    email: inv.email,
    role: inv.role,
    org_name: db.organizations.find((o) => o.id === inv.org_id)?.name ?? '',
    company_name: inv.client_id ? (clientOf(inv.client_id)?.company_name ?? null) : null,
    status: (inv.accepted_at ? 'accepted' : inv.expires_at < nowISO() ? 'expired' : 'valid') as
      | 'valid'
      | 'expired'
      | 'accepted',
  })

  return {
    mode: 'demo',

    // ── auth ──────────────────────────────────────────────────────────────
    async signIn(email, password) {
      await delay(300)
      const user = db.profiles.find((p) => p.email.toLowerCase() === email.trim().toLowerCase())
      const expected = user ? (db.passwords[user.id] ?? DEMO_PASSWORD) : null
      if (!user || password !== expected) throw new Error('Wrong email or password.')
      return afterPassword(user)
    },
    async verifyMfa(code) {
      await delay(200)
      const u = pending()
      const secret = db.mfa_secrets[u.id]
      if (!secret || !(await verifyTotp(secret, code)))
        throw new Error('That code did not work. Check the time on your phone and try again.')
      writeSession({ uid: u.id, aal: 'aal2' })
      if (u.org_id) log(u, u.org_id, 'auth.signed_in', 'profile', u.id, 'Signed in with password + authenticator code')
      save()
    },
    async startMfaEnroll() {
      const u = pending()
      const secret = newSecret()
      writeSession({ uid: u.id, aal: 'aal1', enrollSecret: secret })
      return { secret, otpauth: otpauthUrl(secret, u.email) }
    },
    async finishMfaEnroll(code) {
      const s = readSession()
      const u = pending()
      if (!s?.enrollSecret || !(await verifyTotp(s.enrollSecret, code)))
        throw new Error('That code did not work. Try the newest code.')
      db.mfa_secrets[u.id] = s.enrollSecret
      db.profiles = db.profiles.map((p) => (p.id === u.id ? { ...p, mfa_enabled: true } : p))
      writeSession({ uid: u.id, aal: 'aal2' })
      if (u.org_id) log(u, u.org_id, 'auth.mfa_enabled', 'profile', u.id, 'Turned on two-step sign-in')
      save()
    },
    async signUp({ full_name, email, password }) {
      await delay(250)
      if (db.profiles.some((p) => p.email.toLowerCase() === email.trim().toLowerCase()))
        throw new Error('An account with this email already exists.')
      if (password.length < 8) throw new Error('Use at least 8 characters for the password.')
      // Open sign-up always makes a client with no firm. Only an invite or an admin gives access.
      const p: Profile = {
        id: newId(),
        org_id: null,
        role: 'client',
        client_id: null,
        full_name: full_name.trim(),
        email: email.trim().toLowerCase(),
        title: '',
        mfa_enabled: false,
        created_at: nowISO(),
      }
      db.profiles.push(p)
      db.passwords[p.id] = password
      writeSession({ uid: p.id, aal: 'aal1' })
      save()
    },
    async getInvite(token) {
      await delay(150)
      const inv = db.invites.find((i) => i.token === token)
      return inv ? inviteInfo(inv) : null
    },
    async acceptInvite(token, { full_name, password }) {
      await delay(300)
      const inv = db.invites.find((i) => i.token === token)
      if (!inv) throw new Error('This invite link is not valid.')
      const info = inviteInfo(inv)
      if (info.status !== 'valid')
        throw new Error(info.status === 'expired' ? 'This invite has expired.' : 'This invite was already used.')
      if (password.length < 8) throw new Error('Use at least 8 characters for the password.')
      if (db.profiles.some((p) => p.email === inv.email))
        throw new Error('An account with this email already exists. Sign in instead.')
      // The role comes from the invite on the server side, never from the form.
      const p: Profile = {
        id: newId(),
        org_id: inv.org_id,
        role: inv.role,
        client_id: inv.client_id,
        full_name: full_name.trim(),
        email: inv.email,
        title: inv.role === 'client' ? 'Owner' : ROLE_LABEL[inv.role],
        mfa_enabled: false,
        created_at: nowISO(),
      }
      db.profiles.push(p)
      db.passwords[p.id] = password
      inv.accepted_at = nowISO()
      log(p, inv.org_id, 'invite.accepted', 'invite', inv.id, `${p.full_name} joined as ${ROLE_LABEL[p.role]}`)
      save()
      return afterPassword(p)
    },
    async signOut() {
      writeSession(null)
    },
    async session(): Promise<Session | null> {
      const s = readSession()
      const user = s && db.profiles.find((p) => p.id === s.uid)
      return user ? { profile: user, aal: s.aal } : null
    },

    // ── reads ─────────────────────────────────────────────────────────────
    async organization() {
      const u = me()
      return db.organizations.find((o) => o.id === u.org_id) ?? null
    },
    async listProfiles() {
      const u = me()
      return db.profiles.filter((p) => canSeeProfile(u, p, db.clients))
    },
    async listClients() {
      await delay(60)
      const u = me()
      return db.clients.filter((c) => canSeeClient(u, c))
    },
    async listPeriods() {
      const u = me()
      const ids = new Set(db.clients.filter((c) => canSeeClient(u, c)).map((c) => c.id))
      return db.periods.filter((p) => ids.has(p.client_id))
    },
    async listChecklist() {
      const u = me()
      const ids = new Set(db.clients.filter((c) => canSeeClient(u, c)).map((c) => c.id))
      const periods = new Set(db.periods.filter((p) => ids.has(p.client_id)).map((p) => p.id))
      return db.checklist_items.filter((i) => periods.has(i.period_id)).sort((a, b) => a.sort - b.sort)
    },
    async listDocuments() {
      const u = me()
      return db.documents.filter((d) => {
        const c = clientOf(d.client_id)
        return !!c && canSeeClient(u, c)
      })
    },
    async listMessages(clientId) {
      const u = me()
      visibleClient(u, clientId)
      return db.messages
        .filter((m) => m.client_id === clientId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
    },
    async listLatestMessages() {
      const u = me()
      const latest = new Map<string, (typeof db.messages)[number]>()
      for (const m of db.messages) {
        const c = clientOf(m.client_id)
        if (!c || !canSeeClient(u, c)) continue
        const prev = latest.get(m.client_id)
        if (!prev || prev.created_at < m.created_at) latest.set(m.client_id, m)
      }
      return [...latest.values()]
    },
    async listAudit(limit = 300) {
      const u = me()
      if (!can.seeAudit(u.role)) return []
      return db.audit_log.filter((a) => a.org_id === u.org_id).slice(0, limit)
    },
    async listFaq() {
      const u = me()
      return db.faq_entries.filter((f) => f.org_id === u.org_id)
    },
    async listInvites() {
      const u = me()
      if (u.role === 'admin') return db.invites.filter((i) => i.org_id === u.org_id)
      if (u.role === 'accountant') return db.invites.filter((i) => i.org_id === u.org_id && i.invited_by === u.id)
      return []
    },

    // ── writes ────────────────────────────────────────────────────────────
    async uploadDocument(input) {
      await delay(250)
      const u = me()
      const client = visibleClient(u, input.client_id)
      if (input.item_id) {
        const { client: c } = itemCtx(u, input.item_id)
        if (c.id !== client.id) throw new AccessDeniedError('That checklist item belongs to another client.')
      }
      if (input.file.size > 25 * 1024 * 1024) throw new Error('Files up to 25 MB, please.')
      const id = newId()
      const safeName = input.file_name.replace(/[^\w.\- ()]+/g, '_').slice(0, 120)
      const path = `${client.org_id}/${client.id}/${id}/${safeName}`
      await demoFiles.put(path, input.file)
      const doc = {
        id,
        client_id: client.id,
        item_id: input.item_id,
        file_name: safeName,
        file_path: path,
        mime: input.mime,
        size: input.file.size,
        ai_type: input.ai?.ai_type ?? null,
        ai_period: input.ai?.ai_period ?? null,
        ai_confidence: input.ai?.ai_confidence ?? null,
        ai_item_id: input.ai?.ai_item_id ?? null,
        ai_reason: input.ai?.ai_reason ?? '',
        uploaded_by: u.id,
        created_at: nowISO(),
      }
      db.documents.push(doc)
      const item = input.item_id ? db.checklist_items.find((i) => i.id === input.item_id) : null
      if (item && (item.status === 'missing' || item.status === 'needs_replacement')) {
        item.status = 'received'
        item.note = ''
      }
      log(
        u,
        client.org_id,
        'document.uploaded',
        'document',
        id,
        `${safeName}${item ? ` → ${item.title}` : ' (unsorted)'}`,
      )
      save()
      return doc
    },
    async openDocument(id) {
      const u = me()
      const doc = db.documents.find((d) => d.id === id)
      const c = doc && clientOf(doc.client_id)
      if (!doc || !c || !canSeeClient(u, c)) throw new AccessDeniedError('Document not found.')
      log(u, c.org_id, 'document.opened', 'document', id, doc.file_name)
      save()
      const blob = await demoFiles.get(doc.file_path)
      return blob ? { url: URL.createObjectURL(blob), sample: false } : { url: null, sample: true }
    },
    async sortDocument(id, itemId) {
      const u = me()
      staffOnly(u)
      const doc = db.documents.find((d) => d.id === id)
      const c = doc && clientOf(doc.client_id)
      if (!doc || !c || !canSeeClient(u, c)) throw new AccessDeniedError('Document not found.')
      const { item, client } = itemCtx(u, itemId)
      if (client.id !== doc.client_id) throw new AccessDeniedError('That checklist item belongs to another client.')
      doc.item_id = item.id
      if (item.status === 'missing' || item.status === 'needs_replacement') {
        item.status = 'received'
        item.note = ''
      }
      log(u, client.org_id, 'document.sorted', 'document', id, `${doc.file_name} → ${item.title}`)
      save()
    },
    async reviewItem(itemId, status, note = '') {
      const u = me()
      staffOnly(u)
      const { item, client, period } = itemCtx(u, itemId)
      item.status = status
      item.note = status === 'needs_replacement' ? note.trim() || 'Please upload a clearer copy.' : ''
      const what = status === 'verified' ? 'verified' : status === 'received' ? 'reopened' : 'replacement requested'
      log(
        u,
        client.org_id,
        `document.${status === 'needs_replacement' ? 'replacement_requested' : status}`,
        'checklist_item',
        itemId,
        `${item.title} (${period.label}) ${what}`,
      )
      save()
    },
    async addChecklistItem(periodId, input) {
      const u = me()
      staffOnly(u)
      const { client, period } = periodClient(u, periodId)
      const sort = Math.max(-1, ...db.checklist_items.filter((i) => i.period_id === periodId).map((i) => i.sort)) + 1
      db.checklist_items.push({
        id: newId(),
        period_id: periodId,
        title: input.title.trim(),
        doc_type: input.doc_type,
        required: input.required,
        status: 'missing',
        note: '',
        sort,
      })
      log(u, client.org_id, 'checklist.item_added', 'period', periodId, `${input.title} added to ${period.label}`)
      save()
    },
    async removeChecklistItem(itemId) {
      const u = me()
      staffOnly(u)
      const { item, client, period } = itemCtx(u, itemId)
      if (db.documents.some((d) => d.item_id === itemId))
        throw new Error('This item already has files. Mark it as not needed instead.')
      db.checklist_items = db.checklist_items.filter((i) => i.id !== itemId)
      log(u, client.org_id, 'checklist.item_removed', 'period', period.id, `${item.title} removed from ${period.label}`)
      save()
    },
    async createPeriod(clientId, { label, due_date }) {
      const u = me()
      staffOnly(u)
      const client = visibleClient(u, clientId)
      const previous = db.periods
        .filter((p) => p.client_id === clientId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      const period = {
        id: newId(),
        client_id: clientId,
        label: label.trim(),
        status: 'documents' as const,
        due_date,
        created_at: nowISO(),
      }
      db.periods.push(period)
      // Start from the same checklist as last time.
      const template = previous ? db.checklist_items.filter((i) => i.period_id === previous.id) : []
      for (const t of template)
        db.checklist_items.push({ ...t, id: newId(), period_id: period.id, status: 'missing', note: '' })
      log(u, client.org_id, 'period.created', 'period', period.id, `${client.company_name}: ${period.label} opened`)
      save()
      return period
    },
    async setPeriodStatus(periodId, to) {
      const u = me()
      const { period, client } = periodClient(u, periodId)
      if (!canMovePeriod(u.role, period.status, to)) throw new AccessDeniedError('This status change is not allowed.')
      const from = period.status
      period.status = to
      log(
        u,
        client.org_id,
        'period.status_changed',
        'period',
        periodId,
        `${period.label}: ${PERIOD_STATUS_LABEL[from]} → ${PERIOD_STATUS_LABEL[to]}`,
      )
      save()
    },
    async sendMessage(clientId, body) {
      const u = me()
      visibleClient(u, clientId)
      const text = body.trim()
      if (!text) throw new Error('Write a message first.')
      const m = { id: newId(), client_id: clientId, author_id: u.id, body: text.slice(0, 4000), created_at: nowISO() }
      db.messages.push(m)
      save()
      return m
    },
    async assignAccountant(clientId, accountantId) {
      const u = me()
      adminOnly(u)
      const client = visibleClient(u, clientId)
      const acc = db.profiles.find((p) => p.id === accountantId)
      if (!acc || acc.org_id !== u.org_id || !isStaff(acc.role))
        throw new AccessDeniedError('Pick an accountant from your firm.')
      const before = db.profiles.find((p) => p.id === client.accountant_id)?.full_name ?? 'nobody'
      client.accountant_id = accountantId
      log(
        u,
        client.org_id,
        'client.accountant_changed',
        'client',
        clientId,
        `${client.company_name}: ${before} → ${acc.full_name}`,
      )
      save()
    },
    async setRole(userId, role, clientId) {
      const u = me()
      adminOnly(u)
      if (userId === u.id) throw new AccessDeniedError('You cannot change your own role.')
      const p = db.profiles.find((x) => x.id === userId)
      if (!p || p.org_id !== u.org_id) throw new AccessDeniedError('User not found.')
      if (role === 'client') {
        if (!clientId) throw new Error('Pick the client company for this person.')
        visibleClient(u, clientId)
      }
      const before = p.role
      p.role = role
      p.client_id = role === 'client' ? clientId : null
      log(
        u,
        u.org_id!,
        'user.role_changed',
        'profile',
        userId,
        `${p.full_name}: ${ROLE_LABEL[before]} → ${ROLE_LABEL[role]}`,
      )
      save()
    },
    async createClient({ company_name, industry, accountant_id }) {
      const u = me()
      adminOnly(u)
      const c: Client = {
        id: newId(),
        org_id: u.org_id!,
        company_name: company_name.trim(),
        industry: industry.trim(),
        accountant_id,
        created_at: nowISO(),
      }
      db.clients.push(c)
      log(u, c.org_id, 'client.created', 'client', c.id, c.company_name)
      save()
      return c
    },
    async createInvite({ email, role, client_id }) {
      const u = me()
      if (u.role === 'accountant') {
        if (role !== 'client' || !client_id) throw new AccessDeniedError('Accountants can invite clients only.')
        visibleClient(u, client_id)
      } else adminOnly(u)
      if (role === 'client' && !client_id) throw new Error('Pick the client company.')
      if (client_id) visibleClient(u, client_id)
      const clean = email.trim().toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('Enter a valid email address.')
      const inv: Invite = {
        id: newId(),
        org_id: u.org_id!,
        email: clean,
        role,
        client_id: role === 'client' ? client_id : null,
        token: crypto.randomUUID().replace(/-/g, ''),
        invited_by: u.id,
        expires_at: new Date(Date.now() + 7 * 864e5).toISOString(),
        accepted_at: null,
        created_at: nowISO(),
      }
      db.invites.unshift(inv)
      log(u, u.org_id!, 'invite.created', 'invite', inv.id, `Invited ${clean} as ${ROLE_LABEL[role]}`)
      save()
      return inv
    },
    async saveFaq({ id, question, answer }) {
      const u = me()
      adminOnly(u)
      if (id) {
        const f = db.faq_entries.find((x) => x.id === id && x.org_id === u.org_id)
        if (!f) throw new AccessDeniedError()
        f.question = question.trim()
        f.answer = answer.trim()
      } else db.faq_entries.push({ id: newId(), org_id: u.org_id!, question: question.trim(), answer: answer.trim() })
      log(u, u.org_id!, 'faq.updated', 'faq_entry', id ?? null, `${id ? 'Edited' : 'Added'}: "${question.trim()}"`)
      save()
    },
    async deleteFaq(id) {
      const u = me()
      adminOnly(u)
      const f = db.faq_entries.find((x) => x.id === id && x.org_id === u.org_id)
      if (!f) throw new AccessDeniedError()
      db.faq_entries = db.faq_entries.filter((x) => x.id !== id)
      log(u, u.org_id!, 'faq.updated', 'faq_entry', id, `Removed: "${f.question}"`)
      save()
    },

    async resetDemo() {
      db = fresh()
      save()
      await demoFiles.clear()
    },
  }
}
