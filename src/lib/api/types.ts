import type {
  AuditEntry,
  ChecklistItem,
  Client,
  DocType,
  DocumentRow,
  FaqEntry,
  Invite,
  ItemStatus,
  Message,
  Organization,
  Period,
  PeriodStatus,
  Profile,
  Role,
} from '../types'

export class AccessDeniedError extends Error {
  constructor(message = 'You do not have access to do this.') {
    super(message)
    this.name = 'AccessDeniedError'
  }
}

/** What comes after the password step. Staff always finish with an authenticator code. */
export type SignInStep = 'done' | 'mfa_challenge' | 'mfa_enroll'

export interface Session {
  profile: Profile
  /** aal2 = password + authenticator code. Staff need it before any client data loads. */
  aal: 'aal1' | 'aal2'
}

export interface MfaEnrollment {
  secret: string
  otpauth: string
  /** Supabase returns a ready QR code as SVG; demo mode draws one from `otpauth`. */
  qrSvg?: string
}

export interface InviteInfo {
  email: string
  role: Role
  org_name: string
  company_name: string | null
  status: 'valid' | 'expired' | 'accepted'
}

export interface NewDocumentInput {
  client_id: string
  item_id: string | null
  file: Blob
  file_name: string
  mime: string
  ai: Pick<DocumentRow, 'ai_type' | 'ai_period' | 'ai_confidence' | 'ai_item_id' | 'ai_reason'> | null
}

export interface OpenedDocument {
  url: string | null // null in demo mode for sample files that were never uploaded
  sample: boolean
}

/** Everything the screens need from a backend. Demo mode and Supabase mode both implement it. */
export interface DataApi {
  mode: 'demo' | 'supabase'

  // auth
  signIn(email: string, password: string): Promise<SignInStep>
  verifyMfa(code: string): Promise<void>
  startMfaEnroll(): Promise<MfaEnrollment>
  finishMfaEnroll(code: string): Promise<void>
  signUp(input: { full_name: string; email: string; password: string }): Promise<void>
  getInvite(token: string): Promise<InviteInfo | null>
  acceptInvite(token: string, input: { full_name: string; password: string }): Promise<SignInStep>
  signOut(): Promise<void>
  session(): Promise<Session | null>

  // reads, already limited to what this person may see (RLS)
  organization(): Promise<Organization | null>
  listProfiles(): Promise<Profile[]>
  listClients(): Promise<Client[]>
  listPeriods(): Promise<Period[]>
  listChecklist(): Promise<ChecklistItem[]>
  listDocuments(): Promise<DocumentRow[]>
  listMessages(clientId: string): Promise<Message[]>
  listLatestMessages(): Promise<Message[]>
  listAudit(limit?: number): Promise<AuditEntry[]>
  listFaq(): Promise<FaqEntry[]>
  listInvites(): Promise<Invite[]>

  // writes
  uploadDocument(input: NewDocumentInput): Promise<DocumentRow>
  openDocument(id: string): Promise<OpenedDocument>
  sortDocument(id: string, itemId: string): Promise<void>
  reviewItem(
    itemId: string,
    status: Extract<ItemStatus, 'verified' | 'needs_replacement' | 'received'>,
    note?: string,
  ): Promise<void>
  addChecklistItem(periodId: string, input: { title: string; doc_type: DocType; required: boolean }): Promise<void>
  removeChecklistItem(itemId: string): Promise<void>
  createPeriod(clientId: string, input: { label: string; due_date: string }): Promise<Period>
  setPeriodStatus(periodId: string, to: PeriodStatus): Promise<void>
  sendMessage(clientId: string, body: string): Promise<Message>
  assignAccountant(clientId: string, accountantId: string): Promise<void>
  setRole(userId: string, role: Role, clientId: string | null): Promise<void>
  createClient(input: { company_name: string; industry: string; accountant_id: string | null }): Promise<Client>
  createInvite(input: { email: string; role: Role; client_id: string | null }): Promise<Invite>
  saveFaq(input: { id?: string; question: string; answer: string }): Promise<void>
  deleteFaq(id: string): Promise<void>

  resetDemo?(): Promise<void>
}
