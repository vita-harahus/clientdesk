/**
 * Demo data: two made-up accounting firms and their clients.
 * The same generator feeds demo mode (in the browser) and supabase/seed.sql,
 * so both show identical data. Dates are relative to "today", so the demo never looks stale.
 */
import { addDays, addMinutes, format, startOfMonth, subMonths } from 'date-fns'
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
} from './types'

export const DEMO_PASSWORD = 'demo1234'
/** Authenticator secret shared by every demo staff account (demo mode only). */
export const DEMO_TOTP_SECRET = 'KRSXG5CTMVRXEZLUKN2XAZLSONSWG4TF'

export interface Dataset {
  organizations: Organization[]
  profiles: Profile[]
  clients: Client[]
  periods: Period[]
  checklist_items: ChecklistItem[]
  documents: DocumentRow[]
  messages: Message[]
  audit_log: AuditEntry[]
  faq_entries: FaqEntry[]
  invites: Invite[]
  /** Demo mode only: authenticator secrets for staff who turned on two-step sign-in. */
  mfa_secrets: Record<string, string>
}

const id = (kind: number, n: number) =>
  `00000000-0000-4000-8${String(kind).padStart(3, '0')}-${String(n).padStart(12, '0')}`
export const ORG_LEDGERLINE = id(0, 1)
export const ORG_BRIGHTBOOK = id(0, 2)

interface StaffSeed {
  n: number
  org: string
  role: 'admin' | 'accountant'
  name: string
  email: string
  title: string
}
const STAFF: StaffSeed[] = [
  {
    n: 1,
    org: ORG_LEDGERLINE,
    role: 'admin',
    name: 'Hannah Reyes',
    email: 'admin@ledgerline.demo',
    title: 'Managing partner',
  },
  {
    n: 2,
    org: ORG_LEDGERLINE,
    role: 'accountant',
    name: 'Marcus Bell',
    email: 'marcus@ledgerline.demo',
    title: 'Senior accountant',
  },
  {
    n: 3,
    org: ORG_LEDGERLINE,
    role: 'accountant',
    name: 'Priya Shah',
    email: 'priya@ledgerline.demo',
    title: 'Accountant',
  },
  { n: 4, org: ORG_BRIGHTBOOK, role: 'admin', name: 'Oliver Grant', email: 'admin@brightbook.demo', title: 'Owner' },
  {
    n: 5,
    org: ORG_BRIGHTBOOK,
    role: 'accountant',
    name: 'Nadia Petrova',
    email: 'nadia@brightbook.demo',
    title: 'Bookkeeper',
  },
]

interface ClientSeed {
  company: string
  industry: string
  org: string
  accountant: number // staff n
  user: [string, string] // name, email
  extraUser?: [string, string]
  scenario: 'due_soon' | 'overdue' | 'all_in' | 'review' | 'filed' | 'just_started' | 'replacement'
  payroll: boolean
  loan: boolean
}
const CLIENTS: ClientSeed[] = [
  {
    company: 'Juniper & Oak Bakery',
    industry: 'Bakery and café',
    org: ORG_LEDGERLINE,
    accountant: 2,
    user: ['Elena Torres', 'elena@juniperoak.demo'],
    extraUser: ['Ben Torres', 'ben@juniperoak.demo'],
    scenario: 'due_soon',
    payroll: true,
    loan: true,
  },
  {
    company: 'Northside Physio',
    industry: 'Physiotherapy clinic',
    org: ORG_LEDGERLINE,
    accountant: 2,
    user: ['Sam Okafor', 'sam@northsidephysio.demo'],
    scenario: 'overdue',
    payroll: true,
    loan: false,
  },
  {
    company: 'Blue Harbor Studio',
    industry: 'Design studio',
    org: ORG_LEDGERLINE,
    accountant: 2,
    user: ['Lena Fischer', 'lena@blueharbor.demo'],
    scenario: 'review',
    payroll: false,
    loan: false,
  },
  {
    company: 'Maple Street Dental',
    industry: 'Dental practice',
    org: ORG_LEDGERLINE,
    accountant: 2,
    user: ['Dr. Aaron Kim', 'aaron@maplestreetdental.demo'],
    scenario: 'all_in',
    payroll: true,
    loan: true,
  },
  {
    company: 'Kestrel IT Services',
    industry: 'IT support',
    org: ORG_LEDGERLINE,
    accountant: 2,
    user: ['Joanna Malik', 'joanna@kestrelit.demo'],
    scenario: 'replacement',
    payroll: false,
    loan: false,
  },
  {
    company: 'Copperline Electric',
    industry: 'Electrical contractor',
    org: ORG_LEDGERLINE,
    accountant: 3,
    user: ['Victor Hale', 'victor@copperline.demo'],
    scenario: 'overdue',
    payroll: true,
    loan: true,
  },
  {
    company: 'Greenleaf Landscaping',
    industry: 'Landscaping',
    org: ORG_LEDGERLINE,
    accountant: 3,
    user: ['Rosa Delgado', 'rosa@greenleaf.demo'],
    scenario: 'due_soon',
    payroll: true,
    loan: false,
  },
  {
    company: 'Atlas Moving Co.',
    industry: 'Moving and storage',
    org: ORG_LEDGERLINE,
    accountant: 3,
    user: ['Chris Novak', 'chris@atlasmoving.demo'],
    scenario: 'filed',
    payroll: true,
    loan: true,
  },
  {
    company: 'Riverbend Coffee Roasters',
    industry: 'Coffee roaster',
    org: ORG_LEDGERLINE,
    accountant: 3,
    user: ['Mei Lin', 'mei@riverbendcoffee.demo'],
    scenario: 'just_started',
    payroll: false,
    loan: false,
  },
  {
    company: 'Sunday Yoga Loft',
    industry: 'Yoga studio',
    org: ORG_LEDGERLINE,
    accountant: 3,
    user: ['Grace Adeyemi', 'grace@sundayyoga.demo'],
    scenario: 'review',
    payroll: false,
    loan: false,
  },
  {
    company: 'Pinecrest Auto Repair',
    industry: 'Auto repair',
    org: ORG_BRIGHTBOOK,
    accountant: 5,
    user: ['Tom Becker', 'tom@pinecrestauto.demo'],
    scenario: 'overdue',
    payroll: true,
    loan: true,
  },
  {
    company: 'Harborview Florist',
    industry: 'Florist',
    org: ORG_BRIGHTBOOK,
    accountant: 5,
    user: ['Isla Moreau', 'isla@harborviewflorist.demo'],
    scenario: 'due_soon',
    payroll: false,
    loan: false,
  },
  {
    company: 'Lumen Photography',
    industry: 'Photography',
    org: ORG_BRIGHTBOOK,
    accountant: 4,
    user: ['Noah Brandt', 'noah@lumenphoto.demo'],
    scenario: 'all_in',
    payroll: false,
    loan: false,
  },
]

interface ItemSeed {
  title: string
  type: DocType
  file: (month: string) => string
}
function itemTemplate(c: ClientSeed): ItemSeed[] {
  const short = c.company.split(/[ &.]+/)[0]
  const list: ItemSeed[] = [
    { title: 'Business checking statement', type: 'bank_statement', file: (m) => `Chase_Business_Checking_${m}.pdf` },
    { title: 'Credit card statement', type: 'credit_card_statement', file: (m) => `AmEx_Business_Card_${m}.pdf` },
    { title: 'Sales invoices', type: 'invoice', file: (m) => `${short}_invoices_${m}.pdf` },
    { title: 'Expense receipts', type: 'receipt', file: (m) => `receipts_${m}.zip` },
  ]
  if (c.payroll)
    list.push({ title: 'Payroll report', type: 'payroll_report', file: (m) => `Gusto_payroll_summary_${m}.pdf` })
  if (c.loan)
    list.push({ title: 'Equipment loan statement', type: 'loan_statement', file: (m) => `Equipment_loan_${m}.pdf` })
  return list
}

// Item statuses for the open period, per scenario (cycled over the client's checklist).
const SCENARIO: Record<ClientSeed['scenario'], { status: PeriodStatus; due: number; items: ItemStatus[] }> = {
  due_soon: {
    status: 'documents',
    due: 1,
    items: ['verified', 'verified', 'received', 'missing', 'needs_replacement', 'missing'],
  },
  overdue: { status: 'documents', due: -3, items: ['received', 'missing', 'missing', 'missing', 'missing', 'missing'] },
  all_in: {
    status: 'in_progress',
    due: 2,
    items: ['verified', 'verified', 'verified', 'verified', 'verified', 'verified'],
  },
  review: {
    status: 'review',
    due: -6,
    items: ['verified', 'verified', 'verified', 'verified', 'verified', 'verified'],
  },
  filed: { status: 'filed', due: -9, items: ['verified', 'verified', 'verified', 'verified', 'verified', 'verified'] },
  just_started: {
    status: 'documents',
    due: 6,
    items: ['missing', 'missing', 'missing', 'missing', 'missing', 'missing'],
  },
  replacement: {
    status: 'documents',
    due: 2,
    items: ['verified', 'needs_replacement', 'received', 'received', 'missing', 'missing'],
  },
}

const REPLACEMENT_NOTE: Partial<Record<DocType, string>> = {
  bank_statement: 'Page 2 of 3 is missing. Please upload the full statement.',
  credit_card_statement: 'This is the October statement. We need the one for the month above.',
  invoice: 'The scan is cut off on the right side, totals are not readable.',
  receipt: 'A few receipts are too blurry to read. Please retake the photos.',
  payroll_report: 'This is the employee view. We need the employer summary report.',
}

const FAQ_LEDGERLINE: [string, string][] = [
  [
    'When are my documents due each month?',
    'Monthly documents are due by the 10th of the next month, unless your checklist shows a different date. The due date is always at the top of your checklist.',
  ],
  [
    'Which documents do you need every month?',
    'Your checklist lists them: usually your bank and credit card statements, sales invoices, expense receipts and, if you have staff, the payroll summary. Each item says what is still missing.',
  ],
  [
    'Can I upload photos of receipts?',
    'Yes. Clear phone photos (JPG or PNG) are fine, and so are PDFs. Make sure the date, the shop and the total are readable. You can upload several files at once.',
  ],
  [
    'Who can see my files?',
    'Only the people at your company who have an account, your assigned accountant and the firm admin. Other clients never see your files.',
  ],
  [
    'How long should I keep receipts?',
    'Keep the originals for at least 7 years. Once uploaded here we keep a copy as well, but please do not throw the originals away.',
  ],
  [
    'I cannot find my bank statement. What should I do?',
    'Download it from your online banking under Statements or Documents as a PDF. If your bank only offers a CSV export, upload that and add a short note.',
  ],
  [
    'When will my books be finished?',
    'Once all required documents are in, we usually finish the month within 5 working days. You can follow the progress in the status bar on your home page.',
  ],
  [
    'How do I reach my accountant?',
    'Use Messages in the menu. Your accountant usually answers within one working day.',
  ],
]
const FAQ_BRIGHTBOOK: [string, string][] = [
  ['When are documents due?', 'By the 12th of the following month.'],
  [
    'Which documents do you need?',
    'Bank statements, card statements and your sales report. Your checklist shows what is still missing.',
  ],
  ['Can I send documents by email?', 'Please upload them here instead, so nothing gets lost in email.'],
  ['How do I reach my accountant?', 'Open Messages and write to us. We answer within one working day.'],
]

export function buildDataset(base: Date = new Date()): Dataset {
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 9, 0, 0)
  const iso = (d: Date) => d.toISOString()
  const ymd = (d: Date) => format(d, 'yyyy-MM-dd')
  let seq = 0
  const next = (kind: number) => id(kind, ++seq)

  const organizations: Organization[] = [
    { id: ORG_LEDGERLINE, name: 'Ledgerline Accounting' },
    { id: ORG_BRIGHTBOOK, name: 'Brightbook CPA' },
  ]
  const profiles: Profile[] = []
  const mfa_secrets: Record<string, string> = {}
  for (const s of STAFF) {
    const pid = id(1, s.n)
    profiles.push({
      id: pid,
      org_id: s.org,
      role: s.role,
      client_id: null,
      full_name: s.name,
      email: s.email,
      title: s.title,
      mfa_enabled: true,
      created_at: iso(subMonths(today, 14 - s.n)),
    })
    mfa_secrets[pid] = DEMO_TOTP_SECRET
  }
  const staffId = (n: number) => id(1, n)

  const clients: Client[] = []
  const periods: Period[] = []
  const checklist_items: ChecklistItem[] = []
  const documents: DocumentRow[] = []
  const messages: Message[] = []
  const audit_log: AuditEntry[] = []
  let userN = 100

  const audit = (
    org: string,
    user: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    detail: string,
    at: Date,
  ) =>
    audit_log.push({
      id: next(7),
      org_id: org,
      user_id: user,
      action,
      entity,
      entity_id: entityId,
      detail,
      created_at: iso(at),
    })

  CLIENTS.forEach((c, ci) => {
    const clientId = id(2, ci + 1)
    clients.push({
      id: clientId,
      org_id: c.org,
      company_name: c.company,
      accountant_id: staffId(c.accountant),
      industry: c.industry,
      created_at: iso(subMonths(today, 10 - (ci % 6))),
    })
    const users = [c.user, ...(c.extraUser ? [c.extraUser] : [])].map(([name, email]) => {
      const p: Profile = {
        id: id(1, ++userN),
        org_id: c.org,
        role: 'client',
        client_id: clientId,
        full_name: name,
        email,
        title: 'Owner',
        mfa_enabled: false,
        created_at: iso(subMonths(today, 9 - (ci % 6))),
      }
      profiles.push(p)
      return p
    })
    const clientUser = users[0]!
    const accountantId = staffId(c.accountant)
    const template = itemTemplate(c)

    // Three periods: two closed months and the month we are collecting now.
    for (let back = 3; back >= 1; back--) {
      const month = startOfMonth(subMonths(today, back))
      const label = format(month, 'MMMM yyyy')
      const fileMonth = format(month, 'MMM_yyyy')
      const isOpen = back === 1
      const sc = SCENARIO[c.scenario]
      const status: PeriodStatus = isOpen ? sc.status : 'filed'
      const due = isOpen ? addDays(today, sc.due) : addDays(startOfMonth(subMonths(today, back - 1)), 9)
      const periodId = next(3)
      periods.push({ id: periodId, client_id: clientId, label, status, due_date: ymd(due), created_at: iso(month) })

      template.forEach((t, ti) => {
        const itemStatus: ItemStatus = isOpen ? sc.items[ti % sc.items.length]! : 'verified'
        const itemId = next(4)
        checklist_items.push({
          id: itemId,
          period_id: periodId,
          title: t.title,
          doc_type: t.type,
          required: t.type !== 'loan_statement',
          status: itemStatus,
          note: itemStatus === 'needs_replacement' ? (REPLACEMENT_NOTE[t.type] ?? 'Please upload a clearer copy.') : '',
          sort: ti,
        })
        if (itemStatus === 'missing') return
        const uploadedAt = isOpen ? addMinutes(today, -60 * (6 + ti * 9 + ci * 3)) : addDays(due, -2 - ti)
        const uploader = ti % 3 === 2 && users[1] ? users[1] : clientUser
        const docId = next(5)
        const fileName = t.file(fileMonth)
        documents.push({
          id: docId,
          client_id: clientId,
          item_id: itemId,
          file_name: fileName,
          file_path: `${c.org}/${clientId}/${docId}/${fileName}`,
          mime: fileName.endsWith('.zip') ? 'application/zip' : 'application/pdf',
          size: 180_000 + ((ti * 7919 + ci * 104_729) % 2_400_000),
          ai_type: t.type,
          ai_period: format(month, 'yyyy-MM'),
          ai_confidence: 0.82 + ((ti + ci) % 4) * 0.04,
          ai_item_id: itemId,
          ai_reason: `Looks like a ${t.title.toLowerCase()} for ${label}`,
          uploaded_by: uploader.id,
          created_at: iso(uploadedAt),
        })
        audit(
          c.org,
          uploader.id,
          'document.uploaded',
          'document',
          docId,
          `${fileName} → ${t.title} (${label})`,
          uploadedAt,
        )
        if (itemStatus === 'verified')
          audit(
            c.org,
            accountantId,
            'document.verified',
            'checklist_item',
            itemId,
            `${t.title} (${label}) verified`,
            addMinutes(uploadedAt, 95),
          )
        if (itemStatus === 'needs_replacement')
          audit(
            c.org,
            accountantId,
            'document.replacement_requested',
            'checklist_item',
            itemId,
            `${t.title}: replacement requested`,
            addMinutes(uploadedAt, 70),
          )
      })
      if (!isOpen)
        audit(
          c.org,
          accountantId,
          'period.status_changed',
          'period',
          periodId,
          `${label}: Review → Filed`,
          addDays(due, 4),
        )
      else if (status !== 'documents')
        audit(
          c.org,
          accountantId,
          'period.status_changed',
          'period',
          periodId,
          `${label}: moved to ${status.replace('_', ' ')}`,
          addMinutes(today, -60 * (20 + ci)),
        )
    }

    // One file the client was not sure about: the AI suggestion waits for the accountant.
    if (c.scenario === 'due_soon' || c.scenario === 'replacement') {
      const openPeriod = periods.filter((p) => p.client_id === clientId).at(-1)!
      const target = checklist_items.find((i) => i.period_id === openPeriod.id && i.doc_type === 'receipt')
      if (target) {
        const docId = next(5)
        const fileName = 'IMG_4471.jpg'
        const at = addMinutes(today, -60 * (3 + ci))
        documents.push({
          id: docId,
          client_id: clientId,
          item_id: null,
          file_name: fileName,
          file_path: `${c.org}/${clientId}/${docId}/${fileName}`,
          mime: 'image/jpeg',
          size: 2_310_442,
          ai_type: 'receipt',
          ai_period: format(startOfMonth(subMonths(today, 1)), 'yyyy-MM'),
          ai_confidence: 0.86,
          ai_item_id: target.id,
          ai_reason: 'Photo of a shop receipt (Costco, total $214.37) dated in ' + openPeriod.label,
          uploaded_by: clientUser.id,
          created_at: iso(at),
        })
        audit(
          c.org,
          clientUser.id,
          'document.uploaded',
          'document',
          docId,
          `${fileName} (unsorted, AI suggests ${target.title})`,
          at,
        )
      }
    }

    // A short conversation per client.
    const firstName = clientUser.full_name.split(' ')[0]
    const convo: [string, string, number][] = [
      [
        accountantId,
        `Hi ${firstName}, the checklist for ${periods.at(-1)!.label} is ready. Upload what you have and I will take it from there.`,
        60 * 24 * 9,
      ],
      [clientUser.id, 'Thanks! I will do the bank and card statements this week.', 60 * 24 * 8 + 30],
    ]
    if (c.scenario === 'due_soon')
      convo.push(
        [clientUser.id, 'I uploaded a photo of a Costco receipt but was not sure which item it goes to.', 60 * 3 + ci],
        [accountantId, 'No problem, I can see it. I will sort it in.', 60 * 2 + ci],
      )
    if (c.scenario === 'overdue')
      convo.push([
        accountantId,
        `Friendly reminder: a few documents for ${periods.at(-1)!.label} are still missing. Could you upload them this week?`,
        60 * 24 * 2,
      ])
    if (c.scenario === 'replacement')
      convo.push([clientUser.id, 'Sorry about the card statement, I will find the right month.', 60 * 5])
    if (c.scenario === 'review')
      convo.push([accountantId, 'All documents are in, thank you. The month is in final review now.', 60 * 26])
    for (const [author, body, minsAgo] of convo)
      messages.push({
        id: next(6),
        client_id: clientId,
        author_id: author,
        body,
        created_at: iso(addMinutes(today, -minsAgo)),
      })
  })

  // Sign-ins and admin actions, so the audit log has a realistic mix.
  for (const s of STAFF) {
    audit(
      s.org,
      id(1, s.n),
      'auth.signed_in',
      'profile',
      id(1, s.n),
      'Signed in with password + authenticator code',
      addMinutes(today, -60 * (2 + s.n)),
    )
  }
  audit(
    ORG_LEDGERLINE,
    staffId(1),
    'client.accountant_changed',
    'client',
    id(2, 6),
    'Copperline Electric: Marcus Bell → Priya Shah',
    addDays(today, -21),
  )
  audit(
    ORG_LEDGERLINE,
    staffId(1),
    'invite.created',
    'invite',
    null,
    'Invited jordan@ledgerline.demo as Accountant',
    addDays(today, -1),
  )
  audit(
    ORG_LEDGERLINE,
    staffId(1),
    'faq.updated',
    'faq_entry',
    null,
    'Edited answer: "When are my documents due each month?"',
    addDays(today, -12),
  )

  const faq_entries: FaqEntry[] = [
    ...FAQ_LEDGERLINE.map(([question, answer]) => ({ id: next(8), org_id: ORG_LEDGERLINE, question, answer })),
    ...FAQ_BRIGHTBOOK.map(([question, answer]) => ({ id: next(8), org_id: ORG_BRIGHTBOOK, question, answer })),
  ]

  const invites: Invite[] = [
    {
      id: next(9),
      org_id: ORG_LEDGERLINE,
      email: 'jordan@ledgerline.demo',
      role: 'accountant',
      client_id: null,
      token: 'demo-invite-accountant',
      invited_by: staffId(1),
      expires_at: iso(addDays(today, 6)),
      accepted_at: null,
      created_at: iso(addDays(today, -1)),
    },
    {
      id: next(9),
      org_id: ORG_LEDGERLINE,
      email: 'ben.k@riverbendcoffee.demo',
      role: 'client',
      client_id: id(2, 9),
      token: 'demo-invite-client',
      invited_by: staffId(3),
      expires_at: iso(addDays(today, 5)),
      accepted_at: null,
      created_at: iso(addDays(today, -2)),
    },
  ]

  audit_log.sort((a, b) => b.created_at.localeCompare(a.created_at))
  return {
    organizations,
    profiles,
    clients,
    periods,
    checklist_items,
    documents,
    messages,
    audit_log,
    faq_entries,
    invites,
    mfa_secrets,
  }
}

/** The accounts offered on the sign-in screen in demo mode. */
export const DEMO_LOGINS = [
  {
    email: 'admin@ledgerline.demo',
    name: 'Hannah Reyes',
    role: 'admin',
    note: 'Firm admin · sees all 10 clients, users, audit log',
  },
  {
    email: 'marcus@ledgerline.demo',
    name: 'Marcus Bell',
    role: 'accountant',
    note: 'Accountant · sees only the 5 clients assigned to Marcus',
  },
  { email: 'elena@juniperoak.demo', name: 'Elena Torres', role: 'client', note: 'Client · Juniper & Oak Bakery' },
  {
    email: 'sam@northsidephysio.demo',
    name: 'Sam Okafor',
    role: 'client',
    note: 'Client · Northside Physio (overdue)',
  },
  {
    email: 'admin@brightbook.demo',
    name: 'Oliver Grant',
    role: 'admin',
    note: 'Admin of another firm · sees none of the above',
  },
] as const
