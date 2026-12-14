/**
 * Supabase backend. Every rule lives in the database (supabase/migrations): Row Level Security
 * decides which rows a query returns, triggers write the audit log, Storage policies guard files.
 * This file only calls Supabase; it never decides who may see what.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  AuditEntry,
  ChecklistItem,
  Client,
  DocumentRow,
  FaqEntry,
  Invite,
  Message,
  Period,
  Profile,
} from '../types'
import { AccessDeniedError, type DataApi, type InviteInfo, type Session, type SignInStep } from './types'

const BUCKET = 'documents'

export function createSupabaseApi(url: string, key: string): DataApi & { client: SupabaseClient } {
  const sb = createClient(url, key)

  const fail = (error: { message: string; code?: string }): never => {
    if (error.code === '42501') throw new AccessDeniedError(error.message)
    throw new Error(error.message)
  }
  const check = <T>(res: { data: T | null; error: { message: string; code?: string } | null }): T => {
    if (res.error) fail(res.error)
    return res.data as T
  }

  async function uid() {
    const { data } = await sb.auth.getUser()
    if (!data.user) throw new AccessDeniedError('Please sign in.')
    return data.user.id
  }

  async function myProfile(): Promise<Profile | null> {
    const { data: auth } = await sb.auth.getUser()
    if (!auth.user) return null
    const { data } = await sb.from('profiles').select('*').eq('id', auth.user.id).maybeSingle()
    return (data as Profile | null) ?? null
  }

  /** After the password: does this person still owe an authenticator code? */
  async function nextStep(): Promise<SignInStep> {
    const me = await myProfile()
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.currentLevel === 'aal2') return 'done'
    if (aal?.nextLevel === 'aal2') return 'mfa_challenge'
    if (me && (me.role === 'admin' || me.role === 'accountant')) return 'mfa_enroll'
    return 'done'
  }

  async function afterSignIn(step: SignInStep) {
    if (step === 'done') await sb.rpc('log_sign_in')
    return step
  }

  let enrollingFactor: string | null = null

  return {
    mode: 'supabase',
    client: sb,

    // ── auth ──────────────────────────────────────────────────────────────
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) fail(error)
      return afterSignIn(await nextStep())
    },
    async verifyMfa(code) {
      const { data } = await sb.auth.mfa.listFactors()
      const factor = data?.totp.find((f) => f.status === 'verified')
      if (!factor) throw new Error('No authenticator is set up for this account.')
      check(await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code }))
      await sb.rpc('log_sign_in')
    },
    async startMfaEnroll() {
      // Drop half-finished attempts so the new QR code is the only one.
      const { data: list } = await sb.auth.mfa.listFactors()
      for (const f of list?.all ?? []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id })
      const data = check(await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ClientDesk' }))
      enrollingFactor = data.id
      return { secret: data.totp.secret, otpauth: data.totp.uri, qrSvg: data.totp.qr_code }
    },
    async finishMfaEnroll(code) {
      if (!enrollingFactor) throw new Error('Start again: scan the QR code first.')
      check(await sb.auth.mfa.challengeAndVerify({ factorId: enrollingFactor, code }))
      enrollingFactor = null
      await sb.rpc('sync_mfa')
      await sb.rpc('log_sign_in')
    },
    async signUp({ full_name, email, password }) {
      const res = check(await sb.auth.signUp({ email, password, options: { data: { full_name } } }))
      if (!res.session) throw new Error('Check your inbox to confirm your email, then sign in.')
    },
    async getInvite(token) {
      const rows = check(await sb.rpc('get_invite', { p_token: token })) as InviteInfo[] | null
      return rows?.[0] ?? null
    },
    async acceptInvite(token, { full_name, password }) {
      const info = await this.getInvite(token)
      if (!info || info.status !== 'valid') throw new Error('This invite link is no longer valid.')
      // The database trigger reads invite_token, checks the email matches and sets role and firm.
      const res = check(
        await sb.auth.signUp({ email: info.email, password, options: { data: { full_name, invite_token: token } } }),
      )
      if (!res.session) throw new Error('Check your inbox to confirm your email, then sign in.')
      return afterSignIn(await nextStep())
    },
    async signOut() {
      await sb.auth.signOut()
    },
    async session(): Promise<Session | null> {
      const profile = await myProfile()
      if (!profile) return null
      const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
      return { profile, aal: data?.currentLevel === 'aal2' ? 'aal2' : 'aal1' }
    },

    // ── reads ─────────────────────────────────────────────────────────────
    async organization() {
      const { data } = await sb.from('organizations').select('*').maybeSingle()
      return data ?? null
    },
    async listProfiles() {
      return check(await sb.from('profiles').select('*').order('full_name')) as Profile[]
    },
    async listClients() {
      return check(await sb.from('clients').select('*').order('company_name')) as Client[]
    },
    async listPeriods() {
      return check(await sb.from('periods').select('*').order('created_at')) as Period[]
    },
    async listChecklist() {
      return check(await sb.from('checklist_items').select('*').order('sort')) as ChecklistItem[]
    },
    async listDocuments() {
      return check(await sb.from('documents').select('*').order('created_at', { ascending: false })) as DocumentRow[]
    },
    async listMessages(clientId) {
      return check(await sb.from('messages').select('*').eq('client_id', clientId).order('created_at')) as Message[]
    },
    async listLatestMessages() {
      const rows = check(
        await sb.from('messages').select('*').order('created_at', { ascending: false }).limit(500),
      ) as Message[]
      const seen = new Set<string>()
      return rows.filter((m) => (seen.has(m.client_id) ? false : (seen.add(m.client_id), true)))
    },
    async listAudit(limit = 300) {
      return check(
        await sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(limit),
      ) as AuditEntry[]
    },
    async listFaq() {
      return check(await sb.from('faq_entries').select('*').order('question')) as FaqEntry[]
    },
    async listInvites() {
      return check(await sb.from('invites').select('*').order('created_at', { ascending: false })) as Invite[]
    },

    // ── writes ────────────────────────────────────────────────────────────
    async uploadDocument(input) {
      const { data: client } = await sb.from('clients').select('id, org_id').eq('id', input.client_id).maybeSingle()
      if (!client) throw new AccessDeniedError('Client not found.')
      const id = crypto.randomUUID()
      const safeName = input.file_name.replace(/[^\w.\- ()]+/g, '_').slice(0, 120)
      const path = `${client.org_id}/${client.id}/${id}/${safeName}`
      check(await sb.storage.from(BUCKET).upload(path, input.file, { contentType: input.mime, upsert: false }))
      const row = {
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
        uploaded_by: await uid(),
      }
      return check(await sb.from('documents').insert(row).select().single()) as DocumentRow
    },
    async openDocument(id) {
      const { data: doc } = await sb.from('documents').select('file_path').eq('id', id).maybeSingle()
      if (!doc) throw new AccessDeniedError('Document not found.')
      check(await sb.rpc('log_document_open', { p_doc: id }))
      // A link that works for one minute, so a forwarded link stops working quickly.
      const signed = check(await sb.storage.from(BUCKET).createSignedUrl(doc.file_path, 60))
      return { url: signed.signedUrl, sample: false }
    },
    async sortDocument(id, itemId) {
      check(await sb.from('documents').update({ item_id: itemId }).eq('id', id).select('id').single())
    },
    async reviewItem(itemId, status, note = '') {
      check(await sb.from('checklist_items').update({ status, note }).eq('id', itemId).select('id').single())
    },
    async addChecklistItem(periodId, input) {
      const { data: last } = await sb
        .from('checklist_items')
        .select('sort')
        .eq('period_id', periodId)
        .order('sort', { ascending: false })
        .limit(1)
        .maybeSingle()
      check(
        await sb
          .from('checklist_items')
          .insert({ period_id: periodId, ...input, status: 'missing', note: '', sort: (last?.sort ?? 0) + 1 }),
      )
    },
    async removeChecklistItem(itemId) {
      const res = check(await sb.from('checklist_items').delete().eq('id', itemId).select('id'))
      if (!res?.length) throw new AccessDeniedError('You cannot remove this item.')
    },
    async createPeriod(clientId, { label, due_date }) {
      return check(await sb.rpc('create_period', { p_client_id: clientId, p_label: label, p_due: due_date })) as Period
    },
    async setPeriodStatus(periodId, to) {
      check(await sb.from('periods').update({ status: to }).eq('id', periodId).select('id').single())
    },
    async sendMessage(clientId, body) {
      return check(
        await sb
          .from('messages')
          .insert({ client_id: clientId, author_id: await uid(), body })
          .select()
          .single(),
      ) as Message
    },
    async assignAccountant(clientId, accountantId) {
      check(await sb.from('clients').update({ accountant_id: accountantId }).eq('id', clientId).select('id').single())
    },
    async setRole(userId, role, clientId) {
      check(await sb.rpc('set_user_role', { p_user: userId, p_role: role, p_client_id: clientId }))
    },
    async createClient({ company_name, industry, accountant_id }) {
      const me = await myProfile()
      return check(
        await sb
          .from('clients')
          .insert({ org_id: me?.org_id, company_name, industry, accountant_id })
          .select()
          .single(),
      ) as Client
    },
    async createInvite({ email, role, client_id }) {
      return check(await sb.rpc('create_invite', { p_email: email, p_role: role, p_client_id: client_id })) as Invite
    },
    async saveFaq({ id, question, answer }) {
      const me = await myProfile()
      if (id) check(await sb.from('faq_entries').update({ question, answer }).eq('id', id).select('id').single())
      else check(await sb.from('faq_entries').insert({ org_id: me?.org_id, question, answer }))
    },
    async deleteFaq(id) {
      const res = check(await sb.from('faq_entries').delete().eq('id', id).select('id'))
      if (!res?.length) throw new AccessDeniedError('Only the firm admin can edit answers.')
    },
  }
}
