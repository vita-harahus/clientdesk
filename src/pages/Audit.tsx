import { useEffect, useMemo, useState } from 'react'
import { Eye, FileUp, KeyRound, ListChecks, ScrollText, Settings2, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAppData } from '@/auth/AppData'
import { api } from '@/lib/api'
import type { AuditEntry } from '@/lib/types'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/field'
import { EmptyState, Skeleton } from '@/components/ui/misc'
import { PageHeader } from '@/components/layout/AppShell'

const GROUPS: { key: string; label: string; icon: LucideIcon; match: (a: string) => boolean }[] = [
  { key: 'opened', label: 'Files opened', icon: Eye, match: (a) => a === 'document.opened' },
  {
    key: 'documents',
    label: 'Uploads and reviews',
    icon: FileUp,
    match: (a) => a.startsWith('document.') && a !== 'document.opened',
  },
  {
    key: 'books',
    label: 'Months and checklists',
    icon: ListChecks,
    match: (a) => a.startsWith('period.') || a.startsWith('checklist.'),
  },
  { key: 'access', label: 'Sign-ins', icon: KeyRound, match: (a) => a.startsWith('auth.') },
  {
    key: 'people',
    label: 'People and access',
    icon: Users,
    match: (a) => a.startsWith('user.') || a.startsWith('invite.') || a.startsWith('client.'),
  },
  { key: 'settings', label: 'Help notes', icon: Settings2, match: (a) => a.startsWith('faq.') },
]

const ACTION_LABEL: Record<string, string> = {
  'auth.signed_in': 'Signed in',
  'auth.mfa_enabled': 'Turned on 2-step sign-in',
  'document.uploaded': 'Uploaded',
  'document.opened': 'Opened file',
  'document.sorted': 'Sorted file',
  'document.verified': 'Verified',
  'document.received': 'Marked received',
  'document.replacement_requested': 'Asked for a new file',
  'checklist.item_added': 'Added checklist item',
  'checklist.item_removed': 'Removed checklist item',
  'checklist.status_changed': 'Checklist item changed',
  'period.created': 'Opened a month',
  'period.status_changed': 'Moved a month',
  'client.created': 'Added client',
  'client.accountant_changed': 'Changed accountant',
  'user.role_changed': 'Changed role',
  'invite.created': 'Sent invite',
  'invite.accepted': 'Accepted invite',
  'faq.updated': 'Edited help notes',
}

export default function Audit() {
  const { byId } = useAppData()
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [group, setGroup] = useState('all')
  const [who, setWho] = useState('all')

  useEffect(() => {
    api
      .listAudit(500)
      .then(setRows)
      .catch(() => setRows([]))
  }, [])

  const people = useMemo(() => [...new Set((rows ?? []).map((r) => r.user_id).filter(Boolean))] as string[], [rows])
  const shown = (rows ?? []).filter(
    (r) =>
      (group === 'all' || GROUPS.find((g) => g.key === group)!.match(r.action)) && (who === 'all' || r.user_id === who),
  )

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Audit log"
        description="Every sign-in, upload, file open and change of access. Written by the database, nobody can edit it."
        actions={
          <>
            <Select
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              className="w-full sm:w-48"
              aria-label="Kind"
            >
              <option value="all">Everything</option>
              {GROUPS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </Select>
            <Select value={who} onChange={(e) => setWho(e.target.value)} className="w-full sm:w-44" aria-label="Person">
              <option value="all">Anyone</option>
              {people.map((id) => (
                <option key={id} value={id}>
                  {byId.profile.get(id)?.full_name ?? 'Unknown'}
                </option>
              ))}
            </Select>
          </>
        }
      />
      <Card className="overflow-hidden">
        {rows === null ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : shown.length ? (
          <ul className="divide-y divide-line">
            {shown.map((r) => {
              const g = GROUPS.find((x) => x.match(r.action))
              const Icon = g?.icon ?? ScrollText
              return (
                <li key={r.id} className="flex items-start gap-3 px-5 py-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-canvas text-muted">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px]">
                      <span className="font-medium">
                        {r.user_id ? (byId.profile.get(r.user_id)?.full_name ?? 'Former user') : 'System'}
                      </span>{' '}
                      <span className="text-ink-2">{(ACTION_LABEL[r.action] ?? r.action).toLowerCase()}</span>
                    </p>
                    <p className="truncate text-[12.5px] text-muted">{r.detail}</p>
                  </div>
                  <span className="shrink-0 text-[12px] text-faint" title={formatDateTime(r.created_at)}>
                    {timeAgo(r.created_at)}
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState icon={ScrollText} title="Nothing logged" text="Nothing matches these filters." />
        )}
      </Card>
    </div>
  )
}
