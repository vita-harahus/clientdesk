import { useState, type FormEvent } from 'react'
import { ArrowRight, CalendarClock, CheckCircle2, MessageSquare, RefreshCw, Send, Sparkles, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useAppData, useMe } from '@/auth/AppData'
import { api } from '@/lib/api'
import { ai, type AssistantAnswer } from '@/lib/ai'
import { summarize } from '@/lib/derive'
import { PERIOD_STATUS_LABEL } from '@/lib/permissions'
import { cn, dueLabel, errorText, formatDate } from '@/lib/utils'
import { Button, ButtonLink } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/field'
import { Avatar, EmptyState } from '@/components/ui/misc'
import { ItemBadge, Progress, Stepper } from '@/components/bits'
import { DocLine } from '@/components/shared'
import { PageHeader } from '@/components/layout/AppShell'

const STATUS_TEXT = {
  documents: 'Your accountant is waiting for the documents below.',
  in_progress: 'Your accountant has what they need and is doing the books.',
  review: 'The books are done and being checked before filing.',
  filed: 'This month is filed. Nothing more to do.',
} as const

function Assistant({ clientId, accountantName }: { clientId: string; accountantName: string }) {
  const [q, setQ] = useState('')
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const { refresh } = useAppData()

  const ask = async (e: FormEvent) => {
    e.preventDefault()
    if (!q.trim()) return
    setBusy(true)
    setSent(false)
    try {
      setAnswer(await ai.askAssistant({ client_id: clientId, question: q.trim() }))
      setAsked(q.trim())
      setQ('')
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const forward = async () => {
    try {
      await api.sendMessage(clientId, asked)
      await refresh()
      setSent(true)
      toast.success(`Sent to ${accountantName}`)
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="size-4 text-[#8A5A14]" /> Quick questions
          </span>
        }
        description={`Answers come from your firm's help notes. Anything about your own numbers goes to ${accountantName}.`}
      />
      <div className="px-5 pb-5">
        <form onSubmit={ask} className="flex gap-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. Can I upload photos of receipts?"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary" loading={busy} aria-label="Ask">
            {!busy && <ArrowRight />}
          </Button>
        </form>
        {answer && (
          <div className="mt-3 rounded-xl bg-canvas p-3.5 text-[13.5px]">
            <p className="text-[12px] font-medium text-muted">{asked}</p>
            <p className="mt-1.5 whitespace-pre-line">{answer.answer}</p>
            {answer.sources.length > 0 && (
              <p className="mt-2 text-[12px] text-muted">From: {answer.sources.join(' · ')}</p>
            )}
            {answer.ask_accountant && (
              <Button size="sm" className="mt-3" onClick={forward} disabled={sent}>
                {sent ? <CheckCircle2 /> : <Send />} {sent ? 'Sent' : `Send this question to ${accountantName}`}
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

export default function ClientHome() {
  const me = useMe()
  const { byId, periods, items, documents, profiles, latest, refresh } = useAppData()
  const client = me.client_id ? byId.client.get(me.client_id) : undefined
  if (!client)
    return <EmptyState icon={RefreshCw} title="No company linked" text="Ask your accountant to check your invite." />

  const s = summarize(client, { periods, items, documents, profiles, latest })
  const todo = [...s.replace, ...s.missing]
  const mine = documents.filter((d) => d.client_id === client.id).slice(0, 5)
  const accountantName = s.accountant?.full_name ?? 'your accountant'
  const first = me.full_name.split(' ')[0]

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={`Hi ${first}`}
        description={client.company_name}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => refresh()}>
              <RefreshCw /> Refresh
            </Button>
            <ButtonLink to="/upload">
              <Upload /> Upload documents
            </ButtonLink>
          </>
        }
      />

      {s.period ? (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 className="text-[17px] font-semibold">{s.period.label} books</h2>
            <p
              className={cn(
                'flex items-center gap-1.5 text-[13px]',
                s.overdue ? 'font-medium text-danger' : 'text-muted',
              )}
            >
              <CalendarClock className="size-4" />
              {s.period.status === 'documents'
                ? `${dueLabel(s.period.due_date)} · ${formatDate(s.period.due_date)}`
                : PERIOD_STATUS_LABEL[s.period.status]}
            </p>
          </div>
          <p className="mt-1 text-[13.5px] text-muted">{STATUS_TEXT[s.period.status]}</p>
          <div className="mt-5">
            <Stepper status={s.period.status} />
          </div>
          <div className="mt-6 flex items-center gap-3">
            <Progress value={s.progress} className="flex-1" />
            <span className="num text-[12.5px] text-muted">
              {s.items.length - s.missing.length - s.replace.length} of {s.items.length} in
            </span>
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={CalendarClock}
            title="Nothing open yet"
            text="Your accountant opens each month here when it starts."
          />
        </Card>
      )}

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title={todo.length ? `${todo.length} ${todo.length === 1 ? 'thing' : 'things'} to send` : 'All sent'}
            description={
              todo.length
                ? 'Upload these and they tick off on their own.'
                : 'Your accountant has everything for this month.'
            }
            action={
              <ButtonLink to="/checklist" variant="ghost" size="sm">
                Full checklist
              </ButtonLink>
            }
          />
          <ul className="divide-y divide-line px-5 pb-2">
            {todo.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium">{i.title}</p>
                  {i.note && <p className="mt-0.5 text-[12.5px] text-danger">{i.note}</p>}
                </div>
                <ItemBadge status={i.status} />
                <ButtonLink to={`/upload?item=${i.id}`} size="sm" variant="secondary">
                  <Upload /> Upload
                </ButtonLink>
              </li>
            ))}
            {!todo.length && (
              <li className="flex items-center gap-2 py-6 text-[13.5px] text-ok">
                <CheckCircle2 className="size-4" /> Nothing missing. Thank you!
              </li>
            )}
          </ul>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <p className="text-[12px] font-medium uppercase tracking-wide text-muted">Your accountant</p>
            <div className="mt-3 flex items-center gap-3">
              <Avatar name={accountantName} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.accountant?.full_name ?? 'Not assigned yet'}</p>
                <p className="truncate text-[12.5px] text-muted">{s.accountant?.title}</p>
              </div>
              <ButtonLink to="/messages" variant="secondary" size="sm">
                <MessageSquare /> Message
              </ButtonLink>
            </div>
            {s.lastMessage && (
              <p className="mt-3 line-clamp-2 rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-ink-2">
                <span className="font-medium">
                  {byId.profile.get(s.lastMessage.author_id)?.full_name.split(' ')[0] ?? 'Someone'}:
                </span>{' '}
                {s.lastMessage.body}
              </p>
            )}
          </Card>
          <Assistant clientId={client.id} accountantName={accountantName} />
        </div>
      </div>

      <Card className="mt-5">
        <CardHeader title="Recent uploads" />
        <div className="space-y-3 px-5 pb-5">
          {mine.map((d) => (
            <DocLine key={d.id} doc={d} />
          ))}
          {!mine.length && <p className="text-[13px] text-muted">Nothing uploaded yet.</p>}
        </div>
      </Card>
    </div>
  )
}
