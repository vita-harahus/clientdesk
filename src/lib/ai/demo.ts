/**
 * Demo-mode AI: plain rules that run in the browser, so the demo needs no API key.
 * With Supabase connected, src/lib/ai/remote.ts sends the same requests to Claude instead.
 */
import { format } from 'date-fns'
import { api } from '../api'
import { DOC_TYPE_LABEL } from '../permissions'
import type { DocType } from '../types'
import type { AiApi, AssistantAnswer, SortInput, SortSuggestion } from './types'

const TYPE_WORDS: [DocType, RegExp][] = [
  ['credit_card_statement', /(credit.?card|amex|visa|mastercard|card.?statement|\bcc\b)/i],
  ['bank_statement', /(bank|statement|checking|savings|\bstmt\b|chase|wells|boa\b)/i],
  ['payroll_report', /(payroll|paystub|pay.?run|gusto|adp|wages|salar)/i],
  ['loan_statement', /(loan|mortgage|lease|financing)/i],
  ['tax_form', /(1099|w-?9|w-?2|1040|tax|irs|vat|gst)/i],
  ['invoice', /(invoice|inv[-_ ]?\d|sales|billed)/i],
  ['receipt', /(receipt|rcpt|purchase|order|img_\d|photo|scan)/i],
]

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

export function guessType(name: string): { type: DocType; strong: boolean } {
  for (const [type, re] of TYPE_WORDS) {
    if (re.test(name)) return { type, strong: !/img_\d|photo|scan/i.test(name) }
  }
  return { type: 'other', strong: false }
}

export function guessPeriod(name: string, today = new Date()): string | null {
  const lower = name.toLowerCase()
  const year = Number(lower.match(/20\d\d/)?.[0] ?? today.getFullYear())
  const iso = lower.match(/20\d\d[-_.](0[1-9]|1[0-2])/)
  if (iso) return format(new Date(year, Number(iso[1]) - 1, 1), 'MMMM yyyy')
  const m = MONTHS.findIndex((mo) => new RegExp(`(^|[^a-z])${mo}([a-z]*)?([^a-z]|$)`).test(lower))
  if (m >= 0) return format(new Date(year, m, 1), 'MMMM yyyy')
  return null
}

export function demoSort(input: Pick<SortInput, 'file_name' | 'items'>): SortSuggestion {
  const { type, strong } = guessType(input.file_name)
  const period = guessPeriod(input.file_name)
  const sameType = input.items.filter((i) => i.doc_type === type)
  const inPeriod = period ? sameType.filter((i) => i.period_label === period) : sameType
  const pick = inPeriod.length === 1 ? inPeriod[0] : sameType.length === 1 ? sameType[0] : null
  let confidence = type === 'other' ? 0.2 : strong ? 0.72 : 0.4
  if (pick && strong) confidence += period ? 0.2 : 0.1
  const reasons = [
    type === 'other'
      ? 'The file name does not say what it is'
      : `File name looks like a ${DOC_TYPE_LABEL[type].toLowerCase()}`,
    period ? `mentions ${period}` : null,
    pick ? `matches "${pick.title}"` : sameType.length > 1 ? 'several checklist items could fit' : null,
  ].filter(Boolean)
  return {
    doc_type: type,
    period_label: period,
    item_id: confidence >= 0.6 ? (pick?.id ?? null) : null,
    confidence: Math.min(0.95, confidence),
    reason: reasons.join(', ') + '.',
  }
}

export function demoReminder(input: Parameters<AiApi['draftReminder']>[0]) {
  const first = input.contact_name.split(' ')[0] || 'there'
  const lines = [
    ...input.missing.map((t) => `• ${t}`),
    ...input.replace.map((r) => `• ${r.title} (new copy please${r.note ? `: ${r.note}` : ''})`),
  ]
  const due = format(new Date(input.due_date + 'T12:00:00'), 'EEEE, MMMM d')
  return {
    body: `Hi ${first},

To close ${input.period_label} for ${input.company_name} I still need:
${lines.join('\n')}

Could you upload them in ClientDesk by ${due}? Photos from your phone are fine as long as everything is readable.

Thanks,
${input.accountant_name.split(' ')[0]}`,
  }
}

const STOP = new Set(
  'a an and are can do does for from how i in is it my of on or the to what when where which who why will with you your'.split(
    ' ',
  ),
)
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(ing|ed|es|s)$/, ''))

/** Questions only the accountant should answer: advice, their own numbers, judgment calls. */
export const ADVICE =
  /(should i|deduct|write.?off|how much (tax|will|do i owe)|owe|refund|penalt|audit|legal|advice|best way|save on tax|loophole|my numbers|profit|loss)/i

export function demoAnswer(question: string, faq: { question: string; answer: string }[]): AssistantAnswer {
  if (ADVICE.test(question)) {
    return {
      answer:
        'That depends on your own numbers, so your accountant should answer it. You can send them the question below.',
      sources: [],
      ask_accountant: true,
    }
  }
  const q = new Set(words(question))
  const scored = faq
    .map((f) => ({ f, score: words(f.question + ' ' + f.answer).filter((w) => q.has(w)).length }))
    .sort((a, b) => b.score - a.score)
  const best = scored[0]
  if (!best || best.score < 2) {
    return {
      answer:
        "I couldn't find this in your firm's help notes. Your accountant can answer it; you can send them the question below.",
      sources: [],
      ask_accountant: true,
    }
  }
  return { answer: best.f.answer, sources: [best.f.question], ask_accountant: false }
}

export const demoAi: AiApi = {
  live: false,
  async sortDocument(input) {
    await new Promise((r) => setTimeout(r, 450))
    return demoSort(input)
  },
  async draftReminder(input) {
    await new Promise((r) => setTimeout(r, 400))
    return demoReminder(input)
  },
  async askAssistant({ question }) {
    await new Promise((r) => setTimeout(r, 350))
    return demoAnswer(question, await api.listFaq())
  },
}
