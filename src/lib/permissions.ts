/**
 * Who can do what in ClientDesk.
 *
 * This file is the readable version of the rules. The same rules live in the database as
 * Row Level Security policies, triggers and storage policies (supabase/migrations), and the
 * demo backend runs every read and write through these functions. The UI uses them only to
 * hide buttons; the database is what actually protects the data.
 */
import type { Client, DocType, ItemStatus, PeriodStatus, Profile, Role } from './types'

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Firm admin',
  accountant: 'Accountant',
  client: 'Client',
}

export const ROLE_DESCRIPTION: Record<Role, string> = {
  admin: 'Sees every client of the firm, invites people, reads the audit log.',
  accountant: 'Sees only the clients assigned to them.',
  client: 'Sees only their own company: checklist, uploads, messages.',
}

export const PERIOD_STATUS_LABEL: Record<PeriodStatus, string> = {
  documents: 'Collecting documents',
  in_progress: 'In progress',
  review: 'Review',
  filed: 'Filed',
}
export const PERIOD_STEPS: PeriodStatus[] = ['documents', 'in_progress', 'review', 'filed']

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  missing: 'Missing',
  received: 'Received',
  verified: 'Verified',
  needs_replacement: 'Needs replacement',
}

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  bank_statement: 'Bank statement',
  credit_card_statement: 'Credit card statement',
  invoice: 'Sales invoice',
  receipt: 'Receipt',
  payroll_report: 'Payroll report',
  loan_statement: 'Loan statement',
  tax_form: 'Tax form',
  other: 'Other',
}

export const isStaff = (r: Role) => r === 'admin' || r === 'accountant'

/** Mirrors the SQL function `can_see_client()`. */
export function canSeeClient(user: Profile, c: Pick<Client, 'id' | 'org_id' | 'accountant_id'>) {
  if (!user.org_id || c.org_id !== user.org_id) return false
  if (user.role === 'admin') return true
  if (user.role === 'accountant') return c.accountant_id === user.id
  return user.client_id === c.id
}

/** Mirrors the `profiles_select` policy: who appears in people lists and message threads. */
export function canSeeProfile(user: Profile, p: Profile, clients: Client[]) {
  if (p.id === user.id) return true
  if (!user.org_id || p.org_id !== user.org_id) return false
  if (user.role === 'admin') return true
  if (user.role === 'accountant') {
    if (isStaff(p.role)) return true
    return !!p.client_id && clients.some((c) => c.id === p.client_id && c.accountant_id === user.id)
  }
  // A client sees the other people of their own company and the accountant who looks after it.
  if (p.client_id && p.client_id === user.client_id) return true
  const mine = clients.find((c) => c.id === user.client_id)
  return !!mine && mine.accountant_id === p.id
}

/** Period moves. Only staff move a period; one step forward, or one back to fix a mistake. */
export function canMovePeriod(role: Role, from: PeriodStatus, to: PeriodStatus) {
  if (!isStaff(role)) return false
  const a = PERIOD_STEPS.indexOf(from)
  const b = PERIOD_STEPS.indexOf(to)
  return Math.abs(a - b) === 1
}

export const can = {
  seeCaseload: isStaff,
  reviewDocuments: isStaff,
  editChecklist: isStaff,
  sendReminder: isStaff,
  manageUsers: (r: Role) => r === 'admin',
  assignAccountant: (r: Role) => r === 'admin',
  seeAudit: (r: Role) => r === 'admin',
  editFaq: (r: Role) => r === 'admin',
  askAssistant: (r: Role) => r === 'client',
}

/** Staff must finish two-step sign-in before any data loads (the database checks `aal2`). */
export const needsTwoFactor = (r: Role) => isStaff(r)
