import { useState } from 'react'
import { CalendarClock, ListChecks, Upload } from 'lucide-react'
import { useAppData, useMe } from '@/auth/AppData'
import { currentPeriod, itemsOf, periodsOf } from '@/lib/derive'
import { DOC_TYPE_LABEL } from '@/lib/permissions'
import { dueLabel, formatDate } from '@/lib/utils'
import { ButtonLink } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/misc'
import { ItemBadge, PeriodBadge } from '@/components/bits'
import { DocLine } from '@/components/shared'
import { PageHeader } from '@/components/layout/AppShell'

export default function Checklist() {
  const me = useMe()
  const { periods, items, documents } = useAppData()
  const clientId = me.client_id ?? ''
  const list = periodsOf(periods, clientId).reverse()
  const [periodId, setPeriodId] = useState(() => currentPeriod(periods, clientId)?.id ?? '')
  const period = list.find((p) => p.id === periodId) ?? list[0]
  const rows = itemsOf(items, period?.id)
  const unsorted = documents.filter((d) => d.client_id === clientId && !d.item_id)

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Checklist"
        description="Everything your accountant needs for each month, and where it stands."
        actions={
          list.length > 1 && (
            <Select
              value={period?.id}
              onChange={(e) => setPeriodId(e.target.value)}
              aria-label="Month"
              className="w-full sm:w-48"
            >
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          )
        }
      />
      {!period ? (
        <Card>
          <EmptyState icon={ListChecks} title="No checklist yet" text="Your accountant adds one when a month starts." />
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[16px] font-semibold">{period.label}</h2>
              <PeriodBadge status={period.status} />
            </div>
            <p className="flex items-center gap-1.5 text-[13px] text-muted">
              <CalendarClock className="size-4" />
              {period.status === 'documents' ? dueLabel(period.due_date) : 'Documents were due'} ·{' '}
              {formatDate(period.due_date)}
            </p>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((i) => {
              const docs = documents.filter((d) => d.item_id === i.id)
              const open = i.status === 'missing' || i.status === 'needs_replacement'
              return (
                <li key={i.id} className="px-5 py-4">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium">
                        {i.title}
                        {!i.required && (
                          <span className="ml-2 text-[12px] font-normal text-muted">if you have one</span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-muted">{DOC_TYPE_LABEL[i.doc_type]}</p>
                      {i.note && <p className="mt-1 text-[12.5px] text-danger">{i.note}</p>}
                    </div>
                    <ItemBadge status={i.status} />
                    {open && period.status !== 'filed' && (
                      <ButtonLink to={`/upload?item=${i.id}`} size="sm" variant="secondary">
                        <Upload /> Upload
                      </ButtonLink>
                    )}
                  </div>
                  {docs.length > 0 && (
                    <div className="mt-3 space-y-2.5 border-l-2 border-line pl-3">
                      {docs.map((d) => (
                        <DocLine key={d.id} doc={d} />
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      {unsorted.length > 0 && (
        <Card className="mt-5 p-5">
          <h3 className="text-[14px] font-semibold">Waiting for your accountant to sort</h3>
          <p className="mt-0.5 text-[12.5px] text-muted">
            You weren't sure where these go, so your accountant will file them.
          </p>
          <div className="mt-3 space-y-2.5">
            {unsorted.map((d) => (
              <DocLine key={d.id} doc={d} />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
