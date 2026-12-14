import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronRight, FileQuestion, Inbox, Search, Users } from 'lucide-react'
import { useMe } from '@/auth/AppData'
import { caseloadOrder, type ClientSummary } from '@/lib/derive'
import { cn, dueLabel } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/field'
import { Avatar, EmptyState } from '@/components/ui/misc'
import { PeriodBadge, Progress } from '@/components/bits'
import { useSummaries } from '@/lib/summaries'
import { PageHeader } from '@/components/layout/AppShell'

type Filter = 'all' | 'me' | 'overdue' | 'waiting'

const needsMe = (s: ClientSummary) => s.toReview.length > 0 || s.unsorted.length > 0
const waiting = (s: ClientSummary) => s.period?.status === 'documents' && (s.missing.length > 0 || s.replace.length > 0)

function Stat({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string
  value: number
  tone: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded-[14px] border bg-surface p-4 text-left shadow-card transition-colors',
        active ? 'border-brand ring-2 ring-brand-100' : 'border-line hover:border-brand-100',
      )}
    >
      <p className="text-[12.5px] text-muted">{label}</p>
      <p className={cn('num mt-1 text-[26px] font-semibold tracking-[-0.02em]', tone)}>{value}</p>
    </button>
  )
}

export default function Caseload() {
  const me = useMe()
  const navigate = useNavigate()
  const summaries = useSummaries()
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')

  const sorted = useMemo(() => [...summaries].sort(caseloadOrder), [summaries])
  const counts = {
    all: summaries.length,
    me: summaries.filter(needsMe).length,
    overdue: summaries.filter((s) => s.overdue).length,
    waiting: summaries.filter(waiting).length,
  }
  const rows = sorted
    .filter((s) =>
      filter === 'me' ? needsMe(s) : filter === 'overdue' ? s.overdue : filter === 'waiting' ? waiting(s) : true,
    )
    .filter((s) => s.client.company_name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={me.role === 'admin' ? 'All clients' : 'My clients'}
        description={
          me.role === 'admin'
            ? 'Every client of the firm, most urgent first.'
            : 'Only the clients assigned to you, most urgent first.'
        }
        actions={
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clients" className="pl-8" />
          </div>
        }
      />

      <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3 lg:grid-cols-4">
        <Stat
          label="Clients"
          value={counts.all}
          tone="text-ink"
          active={filter === 'all'}
          onClick={() => setFilter('all')}
        />
        <Stat
          label="Need your review"
          value={counts.me}
          tone="text-brand"
          active={filter === 'me'}
          onClick={() => setFilter('me')}
        />
        <Stat
          label="Overdue"
          value={counts.overdue}
          tone="text-danger"
          active={filter === 'overdue'}
          onClick={() => setFilter('overdue')}
        />
        <Stat
          label="Waiting on client"
          value={counts.waiting}
          tone="text-warn"
          active={filter === 'waiting'}
          onClick={() => setFilter('waiting')}
        />
      </div>

      <Card className="mt-5 overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_24px] gap-4 border-b border-line bg-canvas px-5 py-2.5 text-[12px] font-medium text-muted md:grid">
          <span>Client</span>
          <span>Month</span>
          <span>Documents</span>
          <span>What's next</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {rows.map((s) => {
            const got = s.items.length - s.missing.length - s.replace.length
            return (
              <li key={s.client.id}>
                <button
                  onClick={() => navigate(`/clients/${s.client.id}`)}
                  className="grid w-full grid-cols-[minmax(0,1fr)] gap-2 px-5 py-3.5 text-left hover:bg-canvas md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_24px] md:items-center md:gap-4"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={s.client.company_name} size={32} />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[14px] font-medium">{s.client.company_name}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {s.client.industry}
                        {me.role === 'admin' && ` · ${s.accountant?.full_name ?? 'No accountant'}`}
                      </span>
                    </span>
                  </span>
                  <span className="flex items-center gap-2 text-[13px]">
                    {s.period ? (
                      <>
                        <span className="text-ink-2">{s.period.label}</span>
                        <PeriodBadge status={s.period.status} />
                      </>
                    ) : (
                      <span className="text-muted">No month open</span>
                    )}
                  </span>
                  <span className="flex items-center gap-2.5">
                    <Progress value={s.progress} className="w-20" />
                    <span className="num text-[12.5px] text-muted">
                      {got}/{s.items.length}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                    {s.overdue && (
                      <span className="flex items-center gap-1 font-medium text-danger">
                        <AlertTriangle className="size-3.5" /> {s.period && dueLabel(s.period.due_date)}
                      </span>
                    )}
                    {s.toReview.length > 0 && (
                      <span className="flex items-center gap-1 text-brand">
                        <Inbox className="size-3.5" /> {s.toReview.length} to review
                      </span>
                    )}
                    {s.unsorted.length > 0 && (
                      <span className="flex items-center gap-1 text-[#8A5A14]">
                        <FileQuestion className="size-3.5" /> {s.unsorted.length} to sort
                      </span>
                    )}
                    {!s.overdue && !s.toReview.length && !s.unsorted.length && (
                      <span className="text-muted">
                        {waiting(s) && s.period
                          ? dueLabel(s.period.due_date)
                          : s.period?.status === 'filed'
                            ? 'Done'
                            : 'With you'}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="hidden size-4 text-faint md:block" />
                </button>
              </li>
            )
          })}
        </ul>
        {!rows.length && (
          <EmptyState
            icon={Users}
            title={summaries.length ? 'Nothing here' : 'No clients yet'}
            text={summaries.length ? 'No client matches this filter.' : 'Clients assigned to you show up here.'}
          />
        )}
      </Card>
    </div>
  )
}
