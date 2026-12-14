import { describe, expect, it } from 'vitest'
import { buildDataset } from '@/lib/seed'
import { caseloadOrder, currentPeriod, summarize } from '@/lib/derive'

const d = buildDataset(new Date('2026-12-14T09:00:00'))
const data = {
  periods: d.periods,
  items: d.checklist_items,
  documents: d.documents,
  profiles: d.profiles,
  latest: d.messages,
}

describe('client summaries', () => {
  it('current period is the newest one that is not filed', () => {
    for (const c of d.clients) {
      const p = currentPeriod(d.periods, c.id)
      if (!p) continue
      const later = d.periods.filter((x) => x.client_id === c.id && x.created_at > p.created_at)
      expect(later.every((x) => x.status === 'filed') || p.status !== 'filed').toBe(true)
    }
  })

  it('progress is between 0 and 1 and overdue only while collecting documents', () => {
    for (const c of d.clients) {
      const s = summarize(c, data)
      expect(s.progress).toBeGreaterThanOrEqual(0)
      expect(s.progress).toBeLessThanOrEqual(1)
      if (s.overdue) expect(s.period?.status).toBe('documents')
    }
  })

  it('the demo has an overdue client, and it sorts to the top', () => {
    const list = d.clients.map((c) => summarize(c, data)).sort(caseloadOrder)
    expect(list.some((s) => s.overdue)).toBe(true)
    expect(list[0].overdue).toBe(true)
  })
})
