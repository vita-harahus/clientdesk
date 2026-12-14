import type { DocType } from '../types'

/** What the AI thinks an uploaded file is. A person always confirms before it is filed. */
export interface SortSuggestion {
  doc_type: DocType
  /** "November 2026" style label of the month the document covers, if it can tell. */
  period_label: string | null
  /** Checklist item it most likely belongs to, or null when unsure. */
  item_id: string | null
  /** 0 to 1. Below 0.6 the app asks the client instead of guessing. */
  confidence: number
  reason: string
}

export interface SortInput {
  file: Blob
  file_name: string
  mime: string
  client_id: string
  /** Open checklist items of this client (title, type, period label). */
  items: { id: string; title: string; doc_type: DocType; period_label: string }[]
}

export interface ReminderInput {
  client_id: string
  company_name: string
  contact_name: string
  accountant_name: string
  period_label: string
  due_date: string
  missing: string[]
  replace: { title: string; note: string }[]
}

export interface AssistantAnswer {
  answer: string
  /** FAQ questions the answer is based on. */
  sources: string[]
  /** True when only the accountant can answer (tax advice, their own numbers, anything not in the FAQ). */
  ask_accountant: boolean
}

export interface AiApi {
  /** true = Claude on the server, false = rules that run in the browser (demo mode). */
  live: boolean
  sortDocument(input: SortInput): Promise<SortSuggestion>
  draftReminder(input: ReminderInput): Promise<{ body: string }>
  askAssistant(input: { client_id: string; question: string }): Promise<AssistantAnswer>
}
