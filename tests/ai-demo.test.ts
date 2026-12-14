import { describe, expect, it } from 'vitest'
import { demoAnswer, demoReminder, demoSort, guessPeriod, guessType } from '@/lib/ai/demo'

const items = [
  {
    id: 'bank-nov',
    title: 'Chase checking statement',
    doc_type: 'bank_statement' as const,
    period_label: 'November 2026',
  },
  { id: 'payroll-nov', title: 'Payroll report', doc_type: 'payroll_report' as const, period_label: 'November 2026' },
  { id: 'r1', title: 'Fuel receipts', doc_type: 'receipt' as const, period_label: 'November 2026' },
  { id: 'r2', title: 'Supplier receipts', doc_type: 'receipt' as const, period_label: 'November 2026' },
]

describe('demo document sorting', () => {
  it('reads type and month from a clear file name and picks the item', () => {
    expect(guessType('Chase_business_checking_Nov_2026.pdf').type).toBe('bank_statement')
    expect(guessPeriod('gusto_payroll_2026-11.pdf')).toBe('November 2026')
    const s = demoSort({ file_name: 'gusto_payroll_2026-11.pdf', items })
    expect(s).toMatchObject({ doc_type: 'payroll_report', item_id: 'payroll-nov' })
    expect(s.confidence).toBeGreaterThanOrEqual(0.8)
  })

  it('does not guess when it is not sure', () => {
    const photo = demoSort({ file_name: 'IMG_4821.jpg', items })
    expect(photo.item_id).toBeNull()
    expect(photo.confidence).toBeLessThan(0.6)
    const unknown = demoSort({ file_name: 'document (3).pdf', items })
    expect(unknown).toMatchObject({ doc_type: 'other', item_id: null })
  })
})

describe('demo client assistant', () => {
  const faq = [
    {
      question: 'Can I upload photos of receipts?',
      answer: 'Yes, as long as the total, date and shop name are readable.',
    },
    { question: 'When are documents due?', answer: 'By the 10th of the next month.' },
  ]

  it('answers from the help notes and names the source', () => {
    const a = demoAnswer('can I upload a photo of a receipt', faq)
    expect(a.ask_accountant).toBe(false)
    expect(a.sources).toEqual(['Can I upload photos of receipts?'])
  })

  it('sends advice and unknown questions to the accountant', () => {
    expect(demoAnswer('Should I buy a van to save on tax?', faq).ask_accountant).toBe(true)
    expect(demoAnswer('What colour is the logo?', faq).ask_accountant).toBe(true)
  })
})

it('drafts a reminder that lists what is missing', () => {
  const { body } = demoReminder({
    client_id: 'c',
    company_name: 'Juniper & Oak Bakery',
    contact_name: 'Elena Torres',
    accountant_name: 'Marcus Bell',
    period_label: 'November 2026',
    due_date: '2026-12-10',
    missing: ['Square sales report'],
    replace: [{ title: 'Amex statement', note: 'Page 2 is missing' }],
  })
  expect(body).toContain('Hi Elena')
  expect(body).toContain('• Square sales report')
  expect(body).toContain('Page 2 is missing')
  expect(body.trim().endsWith('Marcus')).toBe(true)
})
