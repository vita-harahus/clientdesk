/**
 * The demo backend enforces the same access rules as the database (supabase/tests/rls.sql runs
 * the real ones against Postgres). These tests sign in as each role and try to cross the lines.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createDemoApi } from '@/lib/api/demo'
import { AccessDeniedError, type DataApi } from '@/lib/api/types'
import { DEMO_PASSWORD, DEMO_TOTP_SECRET } from '@/lib/seed'
import { totp } from '@/lib/totp'

let api: DataApi

async function as(email: string) {
  await api.signOut()
  const step = await api.signIn(email, DEMO_PASSWORD)
  if (step === 'mfa_challenge') await api.verifyMfa(await totp(DEMO_TOTP_SECRET))
  return (await api.session())!.profile
}

beforeEach(() => {
  localStorage.clear()
  api = createDemoApi()
})

describe('sign-in', () => {
  it('rejects a wrong password', async () => {
    await expect(api.signIn('admin@ledgerline.demo', 'nope')).rejects.toThrow(/wrong email or password/i)
  })

  it('staff need an authenticator code before any data loads', async () => {
    expect(await api.signIn('marcus@ledgerline.demo', DEMO_PASSWORD)).toBe('mfa_challenge')
    await expect(api.listClients()).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(api.verifyMfa('000000')).rejects.toThrow()
    await api.verifyMfa(await totp(DEMO_TOTP_SECRET))
    expect((await api.listClients()).length).toBe(5)
  })

  it('clients sign in with a password only', async () => {
    expect(await api.signIn('elena@juniperoak.demo', DEMO_PASSWORD)).toBe('done')
  })

  it('a new staff member must set up an authenticator first', async () => {
    const inv = await api.getInvite('demo-invite-accountant')
    expect(inv?.status).toBe('valid')
    expect(await api.acceptInvite('demo-invite-accountant', { full_name: 'Jordan Lee', password: 'longenough1' })).toBe(
      'mfa_enroll',
    )
    await expect(api.listClients()).rejects.toBeInstanceOf(AccessDeniedError)
    const { secret } = await api.startMfaEnroll()
    await api.finishMfaEnroll(await totp(secret))
    expect((await api.session())!.aal).toBe('aal2')
    expect(await api.listClients()).toEqual([]) // no clients assigned yet
    expect(await api.getInvite('demo-invite-accountant')).toMatchObject({ status: 'accepted' })
  })

  it('a self sign-up sees nothing until invited', async () => {
    await api.signUp({ full_name: 'Stranger', email: 'stranger@example.com', password: 'longenough1' })
    expect(await api.listClients()).toEqual([])
    expect(await api.listDocuments()).toEqual([])
  })
})

describe('who sees which clients', () => {
  it('admin sees the whole firm, accountant only their own, client only theirs', async () => {
    expect((await as('admin@ledgerline.demo')) && (await api.listClients()).length).toBe(10)
    const marcus = await as('marcus@ledgerline.demo')
    const mine = await api.listClients()
    expect(mine.length).toBe(5)
    expect(mine.every((c) => c.accountant_id === marcus.id)).toBe(true)
    const elena = await as('elena@juniperoak.demo')
    const own = await api.listClients()
    expect(own.map((c) => c.id)).toEqual([elena.client_id])
    expect((await api.listDocuments()).every((d) => d.client_id === elena.client_id)).toBe(true)
  })

  it('the other firm sees none of Ledgerline', async () => {
    await as('admin@ledgerline.demo')
    const ledger = new Set((await api.listClients()).map((c) => c.id))
    await as('admin@brightbook.demo')
    const other = await api.listClients()
    expect(other.length).toBe(3)
    expect(other.some((c) => ledger.has(c.id))).toBe(false)
    expect((await api.listAudit()).every((a) => !ledger.has(a.entity_id ?? ''))).toBe(true)
  })
})

describe('crossing the lines', () => {
  it('a client cannot read another company’s messages or files', async () => {
    await as('admin@ledgerline.demo')
    const all = await api.listClients()
    const docs = await api.listDocuments()
    const elena = await as('elena@juniperoak.demo')
    const other = all.find((c) => c.id !== elena.client_id)!
    await expect(api.listMessages(other.id)).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(api.sendMessage(other.id, 'hi')).rejects.toBeInstanceOf(AccessDeniedError)
    const foreign = docs.find((d) => d.client_id !== elena.client_id)!
    await expect(api.openDocument(foreign.id)).rejects.toBeInstanceOf(AccessDeniedError)
  })

  it('an accountant cannot touch a colleague’s client', async () => {
    await as('admin@ledgerline.demo')
    const all = await api.listClients()
    const periods = await api.listPeriods()
    const marcus = await as('marcus@ledgerline.demo')
    const notMine = all.find((c) => c.accountant_id !== marcus.id)!
    const p = periods.find((x) => x.client_id === notMine.id)!
    await expect(api.listMessages(notMine.id)).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(api.setPeriodStatus(p.id, 'in_progress')).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(api.assignAccountant(notMine.id, marcus.id)).rejects.toBeInstanceOf(AccessDeniedError)
  })

  it('a client cannot move periods, review items, change roles or read the audit log', async () => {
    const elena = await as('elena@juniperoak.demo')
    const [period] = await api.listPeriods()
    const [item] = await api.listChecklist()
    await expect(api.setPeriodStatus(period.id, 'filed')).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(api.reviewItem(item.id, 'verified')).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(api.setRole(elena.id, 'admin', null)).rejects.toBeInstanceOf(AccessDeniedError)
    expect(await api.listAudit()).toEqual([])
  })

  it('nobody can change their own role, and periods move one step at a time', async () => {
    const admin = await as('admin@ledgerline.demo')
    await expect(api.setRole(admin.id, 'client', null)).rejects.toBeInstanceOf(AccessDeniedError)
    const p = (await api.listPeriods()).find((x) => x.status === 'documents')!
    await expect(api.setPeriodStatus(p.id, 'filed')).rejects.toBeInstanceOf(AccessDeniedError)
    await api.setPeriodStatus(p.id, 'in_progress')
    expect((await api.listPeriods()).find((x) => x.id === p.id)!.status).toBe('in_progress')
  })
})

describe('documents and the audit log', () => {
  it('upload → review → every open is logged', async () => {
    const elena = await as('elena@juniperoak.demo')
    const item = (await api.listChecklist()).find((i) => i.status === 'missing')!
    const doc = await api.uploadDocument({
      client_id: elena.client_id!,
      item_id: item.id,
      file: new Blob(['hello']),
      file_name: 'statement.pdf',
      mime: 'application/pdf',
      ai: null,
    })
    expect((await api.listChecklist()).find((i) => i.id === item.id)!.status).toBe('received')
    expect((await api.openDocument(doc.id)).url).toMatch(/^blob:|^data:/)

    await as('admin@ledgerline.demo')
    await api.reviewItem(item.id, 'needs_replacement', 'Page 2 is missing')
    const after = (await api.listChecklist()).find((i) => i.id === item.id)!
    expect(after).toMatchObject({ status: 'needs_replacement', note: 'Page 2 is missing' })
    const log = await api.listAudit()
    expect(log.some((a) => a.action === 'document.opened' && a.user_id === elena.id)).toBe(true)
    expect(log.some((a) => a.action === 'document.replacement_requested')).toBe(true)
  })

  it('a client can only upload to their own checklist', async () => {
    await as('admin@ledgerline.demo')
    const clients = await api.listClients()
    const items = await api.listChecklist()
    const periods = await api.listPeriods()
    const elena = await as('elena@juniperoak.demo')
    const foreignPeriod = periods.find((p) => p.client_id !== elena.client_id)!
    const foreignItem = items.find((i) => i.period_id === foreignPeriod.id)!
    const otherClient = clients.find((c) => c.id !== elena.client_id)!
    const base = { file: new Blob(['x']), file_name: 'x.pdf', mime: 'application/pdf', ai: null }
    await expect(api.uploadDocument({ ...base, client_id: otherClient.id, item_id: null })).rejects.toBeInstanceOf(
      AccessDeniedError,
    )
    await expect(
      api.uploadDocument({ ...base, client_id: elena.client_id!, item_id: foreignItem.id }),
    ).rejects.toThrow()
  })
})
