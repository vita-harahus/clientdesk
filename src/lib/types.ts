export type Role = 'admin' | 'accountant' | 'client'
export type PeriodStatus = 'documents' | 'in_progress' | 'review' | 'filed'
export type ItemStatus = 'missing' | 'received' | 'verified' | 'needs_replacement'
export type DocType =
  | 'bank_statement'
  | 'credit_card_statement'
  | 'invoice'
  | 'receipt'
  | 'payroll_report'
  | 'loan_statement'
  | 'tax_form'
  | 'other'

export interface Organization {
  id: string
  name: string
}

export interface Profile {
  id: string
  org_id: string | null
  role: Role
  client_id: string | null
  full_name: string
  email: string
  title: string
  mfa_enabled: boolean
  created_at: string
}

export interface Client {
  id: string
  org_id: string
  company_name: string
  accountant_id: string | null
  industry: string
  created_at: string
}

export interface Period {
  id: string
  client_id: string
  label: string
  status: PeriodStatus
  due_date: string // YYYY-MM-DD, when the client's documents are due
  created_at: string
}

export interface ChecklistItem {
  id: string
  period_id: string
  title: string
  doc_type: DocType
  required: boolean
  status: ItemStatus
  note: string // e.g. why a replacement is needed
  sort: number
}

export interface DocumentRow {
  id: string
  client_id: string
  item_id: string | null // null = unsorted (client was not sure where it goes)
  file_name: string
  file_path: string
  mime: string
  size: number
  ai_type: DocType | null
  ai_period: string | null // e.g. "2026-11"
  ai_confidence: number | null // 0..1
  ai_item_id: string | null // suggested checklist item
  ai_reason: string
  uploaded_by: string
  created_at: string
}

export interface Message {
  id: string
  client_id: string
  author_id: string
  body: string
  created_at: string
}

export interface AuditEntry {
  id: string
  org_id: string
  user_id: string | null
  action: string
  entity: string
  entity_id: string | null
  detail: string
  created_at: string
}

export interface FaqEntry {
  id: string
  org_id: string
  question: string
  answer: string
}

export interface Invite {
  id: string
  org_id: string
  email: string
  role: Role
  client_id: string | null
  token: string
  invited_by: string
  expires_at: string
  accepted_at: string | null
  created_at: string
}
