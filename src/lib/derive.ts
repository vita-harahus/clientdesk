/** Small helpers that turn raw rows into what the screens show. Pure functions, easy to test. */
import type { ChecklistItem, Client, DocumentRow, Message, Period, Profile } from './types'
import { daysUntil } from './utils'

export function periodsOf(periods: Period[], clientId: string) {
  return periods.filter((p) => p.client_id === clientId).sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** The period people are working on: the newest one that is not filed yet, else the newest. */
export function currentPeriod(periods: Period[], clientId: string): Period | null {
  const list = periodsOf(periods, clientId)
  return [...list].reverse().find((p) => p.status !== 'filed') ?? list[list.length - 1] ?? null
}

export function itemsOf(items: ChecklistItem[], periodId: string | undefined) {
  return periodId ? items.filter((i) => i.period_id === periodId).sort((a, b) => a.sort - b.sort) : []
}

export interface ClientSummary {
  client: Client
  period: Period | null
  items: ChecklistItem[]
  missing: ChecklistItem[]
  toReview: ChecklistItem[]
  replace: ChecklistItem[]
  verified: number
  unsorted: DocumentRow[]
  overdue: boolean
  daysLeft: number | null
  accountant: Profile | undefined
  lastMessage: Message | undefined
  /** 0 to 1, share of required items received or verified. */
  progress: number
}

export function summarize(
  client: Client,
  data: { periods: Period[]; items: ChecklistItem[]; documents: DocumentRow[]; profiles: Profile[]; latest: Message[] },
): ClientSummary {
  const period = currentPeriod(data.periods, client.id)
  const items = itemsOf(data.items, period?.id)
  const missing = items.filter((i) => i.status === 'missing')
  const replace = items.filter((i) => i.status === 'needs_replacement')
  const toReview = items.filter((i) => i.status === 'received')
  const verified = items.filter((i) => i.status === 'verified').length
  const required = items.filter((i) => i.required)
  const done = required.filter((i) => i.status === 'received' || i.status === 'verified').length
  const daysLeft = period ? daysUntil(period.due_date) : null
  return {
    client,
    period,
    items,
    missing,
    toReview,
    replace,
    verified,
    unsorted: data.documents.filter((d) => d.client_id === client.id && !d.item_id),
    overdue:
      !!period && period.status === 'documents' && daysLeft !== null && daysLeft < 0 && missing.some((i) => i.required),
    daysLeft,
    accountant: data.profiles.find((p) => p.id === client.accountant_id),
    lastMessage: data.latest.find((m) => m.client_id === client.id),
    progress: required.length ? done / required.length : 1,
  }
}

/** Caseload order: overdue first, then what needs the accountant, then by due date. */
export function caseloadOrder(a: ClientSummary, b: ClientSummary) {
  const weight = (s: ClientSummary) =>
    (s.overdue ? 100 : 0) + (s.unsorted.length ? 20 : 0) + (s.toReview.length ? 10 : 0) + (s.replace.length ? 5 : 0)
  return weight(b) - weight(a) || (a.daysLeft ?? 999) - (b.daysLeft ?? 999)
}
