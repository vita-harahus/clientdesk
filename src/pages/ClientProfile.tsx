import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { addDays, addMonths, format } from 'date-fns'
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  FileQuestion,
  MessageSquare,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppData, useMe } from '@/auth/AppData'
import { api } from '@/lib/api'
import { ai } from '@/lib/ai'
import { currentPeriod, itemsOf, periodsOf, summarize } from '@/lib/derive'
import { can, canMovePeriod, DOC_TYPE_LABEL, PERIOD_STATUS_LABEL, PERIOD_STEPS } from '@/lib/permissions'
import type { ChecklistItem, DocType, DocumentRow, Period } from '@/lib/types'
import { dueLabel, errorText, formatDate } from '@/lib/utils'
import { Button, ButtonLink } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { Avatar, EmptyState } from '@/components/ui/misc'
import { ItemBadge, PeriodBadge, Stepper } from '@/components/bits'
import { DocLine } from '@/components/shared'
import { PageHeader } from '@/components/layout/AppShell'

async function run(fn: () => Promise<unknown>, after: () => Promise<void>, ok?: string) {
  try {
    await fn()
    await after()
    if (ok) toast.success(ok)
  } catch (e) {
    toast.error(errorText(e))
  }
}

function ItemRow({
  item,
  docs,
  editable,
  onChange,
}: {
  item: ChecklistItem
  docs: DocumentRow[]
  editable: boolean
  onChange: () => Promise<void>
}) {
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium">
            {item.title}
            {!item.required && <span className="ml-2 text-[12px] font-normal text-muted">optional</span>}
          </p>
          <p className="mt-0.5 text-[12.5px] text-muted">{DOC_TYPE_LABEL[item.doc_type]}</p>
          {item.note && <p className="mt-1 text-[12.5px] text-danger">{item.note}</p>}
        </div>
        <ItemBadge status={item.status} />
        {editable && item.status === 'received' && (
          <>
            <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
              <TriangleAlert /> Ask again
            </Button>
            <Button size="sm" onClick={() => run(() => api.reviewItem(item.id, 'verified'), onChange)}>
              <Check /> Verify
            </Button>
          </>
        )}
        {editable && item.status === 'verified' && (
          <Button size="sm" variant="ghost" onClick={() => run(() => api.reviewItem(item.id, 'received'), onChange)}>
            <RotateCcw /> Undo
          </Button>
        )}
        {editable && item.status === 'missing' && !docs.length && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Remove ${item.title}`}
            onClick={() => run(() => api.removeChecklistItem(item.id), onChange, 'Item removed')}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      {docs.length > 0 && (
        <div className="mt-3 space-y-2.5 border-l-2 border-line pl-3">
          {docs.map((d) => (
            <DocLine key={d.id} doc={d} />
          ))}
        </div>
      )}
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title="Ask the client for a new file"
        description={`${item.title} goes back on their to-do list with your note.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!note.trim()}
              onClick={() =>
                run(
                  () => api.reviewItem(item.id, 'needs_replacement', note.trim()),
                  onChange,
                  'Sent back to the client',
                ).then(() => setAsking(false))
              }
            >
              Ask for a new file
            </Button>
          </>
        }
      >
        <Field label="What's wrong with it?">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="e.g. Page 2 is missing"
            autoFocus
          />
        </Field>
      </Dialog>
    </li>
  )
}

function AddItem({ period, onChange }: { period: Period; onChange: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [type, setType] = useState<DocType>('bank_statement')
  const [required, setRequired] = useState(true)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(
      () => api.addChecklistItem(period.id, { title: title.trim(), doc_type: type, required }),
      onChange,
      'Item added',
    ).then(() => {
      setOpen(false)
      setTitle('')
    })
  }
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Plus /> Add item
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={`Add to ${period.label}`}>
        <form onSubmit={submit} className="space-y-3.5">
          <Field label="What do you need?">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Amex statement, November"
              required
              autoFocus
            />
          </Field>
          <Field label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value as DocType)}>
              {Object.entries(DOC_TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-[13.5px]">
            <input
              type="checkbox"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
              className="size-4 accent-brand"
            />
            Required to close the month
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim()}>
              Add item
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}

function NewPeriod({
  clientId,
  last,
  onDone,
}: {
  clientId: string
  last: Period | undefined
  onDone: (id: string) => void
}) {
  const [next] = useState(() => (last ? addMonths(new Date(`${last.due_date}T12:00:00`), 1) : new Date()))
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState(format(addMonths(next, -1), 'MMMM yyyy'))
  const [due, setDue] = useState(format(addDays(next, 0), 'yyyy-MM-dd'))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const p = await api.createPeriod(clientId, { label: label.trim(), due_date: due })
      setOpen(false)
      onDone(p.id)
      toast.success(`${p.label} opened with last month's checklist`)
    } catch (err) {
      toast.error(errorText(err))
    }
  }
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> New month
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Open a new month"
        description="The checklist is copied from the latest month, all set back to missing."
      >
        <form onSubmit={submit} className="space-y-3.5">
          <Field label="Name">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} required />
          </Field>
          <Field label="Documents due">
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} required />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Open month</Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}

function Reminder({
  draft,
  onClose,
  onSend,
}: {
  draft: string | null
  onClose: () => void
  onSend: (body: string) => Promise<void>
}) {
  const [body, setBody] = useState('')
  const [seen, setSeen] = useState<string | null>(null)
  if (draft !== seen) {
    setSeen(draft)
    setBody(draft ?? '')
  }
  return (
    <Dialog
      open={draft !== null}
      onOpenChange={(o) => !o && onClose()}
      title="Reminder for the client"
      description="Drafted by AI from the checklist. Edit it, then send it as a message."
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSend(body.trim())} disabled={!body.trim()}>
            <MessageSquare /> Send message
          </Button>
        </>
      }
    >
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} />
    </Dialog>
  )
}

export default function ClientProfile() {
  const { id = '' } = useParams()
  const me = useMe()
  const data = useAppData()
  const { byId, periods, items, documents, profiles, refresh } = data
  const client = byId.client.get(id)
  const [periodId, setPeriodId] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [sortPick, setSortPick] = useState<Record<string, string>>({})

  if (!client)
    return (
      <EmptyState
        icon={FileQuestion}
        title="Client not found"
        text="It doesn't exist, or it isn't one of your clients."
        action={<ButtonLink to="/clients">Back to clients</ButtonLink>}
      />
    )

  const list = periodsOf(periods, client.id)
  const period = list.find((p) => p.id === periodId) ?? currentPeriod(periods, client.id)
  const rows = itemsOf(items, period?.id)
  const summary = summarize(client, data)
  const unsorted = documents.filter((d) => d.client_id === client.id && !d.item_id)
  const people = profiles.filter((p) => p.client_id === client.id)
  const staff = profiles.filter((p) => p.org_id === client.org_id && (p.role === 'accountant' || p.role === 'admin'))
  const openItems = list
    .filter((p) => p.status !== 'filed')
    .flatMap((p) => itemsOf(items, p.id).map((i) => ({ ...i, period_label: p.label })))
  const editable = can.editChecklist(me.role) && period?.status !== 'filed'
  const at = period ? PERIOD_STEPS.indexOf(period.status) : -1
  const prev = at > 0 ? PERIOD_STEPS[at - 1] : null
  const next = at >= 0 && at < PERIOD_STEPS.length - 1 ? PERIOD_STEPS[at + 1] : null
  const contact = people[0]

  const draftReminder = async () => {
    if (!summary.period) return
    setDrafting(true)
    try {
      const { body } = await ai.draftReminder({
        client_id: client.id,
        company_name: client.company_name,
        contact_name: contact?.full_name.split(' ')[0] ?? 'there',
        accountant_name: me.full_name,
        period_label: summary.period.label,
        due_date: summary.period.due_date,
        missing: summary.missing.filter((i) => i.required).map((i) => i.title),
        replace: summary.replace.map((i) => ({ title: i.title, note: i.note })),
      })
      setDraft(body)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setDrafting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Link to="/clients" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> Clients
      </Link>
      <PageHeader
        title={client.company_name}
        description={`${client.industry} · client since ${formatDate(client.created_at.slice(0, 10))}`}
        actions={
          <>
            <ButtonLink to={`/messages/${client.id}`} variant="secondary">
              <MessageSquare /> Messages
            </ButtonLink>
            {can.sendReminder(me.role) &&
              summary.period?.status === 'documents' &&
              (summary.missing.length > 0 || summary.replace.length > 0) && (
                <Button variant="ai" onClick={draftReminder} loading={drafting}>
                  {!drafting && <Sparkles />} Draft reminder
                </Button>
              )}
          </>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5">
          {period ? (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {list.length > 1 ? (
                    <Select
                      value={period.id}
                      onChange={(e) => setPeriodId(e.target.value)}
                      aria-label="Month"
                      className="h-8 w-44 max-w-full font-semibold"
                    >
                      {[...list].reverse().map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <h2 className="text-[16px] font-semibold">{period.label}</h2>
                  )}
                  <PeriodBadge status={period.status} />
                </div>
                <p className="flex items-center gap-1.5 text-[13px] text-muted">
                  <CalendarClock className="size-4" />
                  {period.status === 'documents' ? dueLabel(period.due_date) : 'Due'} · {formatDate(period.due_date)}
                </p>
              </div>
              <div className="mt-5">
                <Stepper status={period.status} />
              </div>
              {can.reviewDocuments(me.role) && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                  <div>
                    {prev && canMovePeriod(me.role, period.status, prev) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => run(() => api.setPeriodStatus(period.id, prev), refresh)}
                      >
                        <ArrowLeft /> Back to {PERIOD_STATUS_LABEL[prev]}
                      </Button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <NewPeriod
                      clientId={client.id}
                      last={list[list.length - 1]}
                      onDone={async (pid) => {
                        await refresh()
                        setPeriodId(pid)
                      }}
                    />
                    {next && canMovePeriod(me.role, period.status, next) && (
                      <Button
                        size="sm"
                        onClick={() =>
                          run(
                            () => api.setPeriodStatus(period.id, next),
                            refresh,
                            `Moved to ${PERIOD_STATUS_LABEL[next]}`,
                          )
                        }
                      >
                        Move to {PERIOD_STATUS_LABEL[next]} <ArrowRight />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon={CalendarClock}
                title="No month open yet"
                action={<NewPeriod clientId={client.id} last={undefined} onDone={async () => refresh()} />}
              />
            </Card>
          )}

          {unsorted.length > 0 && (
            <Card className="border-accent">
              <CardHeader
                title={`${unsorted.length} ${unsorted.length === 1 ? 'file' : 'files'} to sort`}
                description="The client wasn't sure where these go. The AI's guess is preselected; you decide."
              />
              <ul className="divide-y divide-line">
                {unsorted.map((d) => {
                  const pick = sortPick[d.id] ?? d.ai_item_id ?? ''
                  return (
                    <li key={d.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                      <DocLine doc={d} showAi className="min-w-0 flex-1" />
                      <div className="flex w-full gap-2 sm:w-auto">
                        <Select
                          value={pick}
                          onChange={(e) => setSortPick((s) => ({ ...s, [d.id]: e.target.value }))}
                          className="flex-1 sm:w-56 sm:flex-none"
                          aria-label="Checklist item"
                        >
                          <option value="">Choose an item…</option>
                          {openItems.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.title} · {i.period_label}
                            </option>
                          ))}
                        </Select>
                        <Button
                          size="md"
                          disabled={!pick}
                          onClick={() => run(() => api.sortDocument(d.id, pick), refresh, 'Filed')}
                        >
                          File
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}

          {period && (
            <Card>
              <CardHeader
                title="Checklist"
                description={`${rows.filter((i) => i.status === 'verified').length} verified · ${rows.filter((i) => i.status === 'received').length} to review · ${rows.filter((i) => i.status === 'missing' || i.status === 'needs_replacement').length} open`}
                action={editable && <AddItem period={period} onChange={refresh} />}
              />
              <ul className="divide-y divide-line border-t border-line">
                {rows.map((i) => (
                  <ItemRow
                    key={i.id}
                    item={i}
                    docs={documents.filter((d) => d.item_id === i.id)}
                    editable={editable}
                    onChange={refresh}
                  />
                ))}
                {!rows.length && <li className="px-5 py-6 text-[13px] text-muted">No items yet.</li>}
              </ul>
            </Card>
          )}
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <p className="text-[12px] font-medium uppercase tracking-wide text-muted">Accountant</p>
            {me.role === 'admin' ? (
              <Select
                className="mt-2"
                value={client.accountant_id ?? ''}
                onChange={(e) =>
                  run(() => api.assignAccountant(client.id, e.target.value), refresh, 'Accountant changed')
                }
                aria-label="Accountant"
              >
                {!client.accountant_id && <option value="">Not assigned</option>}
                {staff.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="mt-2 flex items-center gap-2 text-[14px] font-medium">
                <Avatar name={summary.accountant?.full_name ?? '?'} size={26} />{' '}
                {summary.accountant?.full_name ?? 'Not assigned'}
              </p>
            )}
          </Card>
          <Card className="p-5">
            <p className="text-[12px] font-medium uppercase tracking-wide text-muted">Client contacts</p>
            <ul className="mt-3 space-y-3">
              {people.map((p) => (
                <li key={p.id} className="flex items-center gap-2.5">
                  <Avatar name={p.full_name} size={30} />
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[13.5px] font-medium">{p.full_name}</p>
                    <p className="truncate text-[12px] text-muted">{p.email}</p>
                  </div>
                </li>
              ))}
              {!people.length && <li className="text-[13px] text-muted">No one has joined yet.</li>}
            </ul>
          </Card>
          {summary.lastMessage && (
            <Card className="p-5">
              <p className="text-[12px] font-medium uppercase tracking-wide text-muted">Latest message</p>
              <p className="mt-2 line-clamp-4 text-[13px] text-ink-2">{summary.lastMessage.body}</p>
              <Link
                to={`/messages/${client.id}`}
                className="mt-2 inline-block text-[12.5px] font-medium text-brand hover:underline"
              >
                Open thread
              </Link>
            </Card>
          )}
        </aside>
      </div>

      <Reminder
        draft={draft}
        onClose={() => setDraft(null)}
        onSend={async (body) => {
          await run(() => api.sendMessage(client.id, body), refresh, 'Reminder sent')
          setDraft(null)
        }}
      />
    </div>
  )
}
