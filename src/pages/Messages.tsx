import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, MessageSquare, Search, Send } from 'lucide-react'
import { toast } from 'sonner'
import { useAppData, useMe } from '@/auth/AppData'
import { api } from '@/lib/api'
import { isStaff } from '@/lib/permissions'
import type { Message } from '@/lib/types'
import { cn, errorText, formatDateTime, timeAgo } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/field'
import { Avatar, EmptyState } from '@/components/ui/misc'
import { PageHeader } from '@/components/layout/AppShell'

function Thread({ clientId }: { clientId: string }) {
  const me = useMe()
  const { byId, refresh } = useAppData()
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      api
        .listMessages(clientId)
        .then((m) => alive && setMessages(m))
        .catch(() => alive && setMessages([]))
    load()
    const t = setInterval(load, 15000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [clientId])

  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [messages])

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!body.trim()) return
    setBusy(true)
    try {
      const m = await api.sendMessage(clientId, body.trim())
      setMessages((list) => [...(list ?? []), m])
      setBody('')
      refresh()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6">
        {messages === null && <p className="text-[13px] text-muted">Loading…</p>}
        {messages?.length === 0 && (
          <EmptyState
            icon={MessageSquare}
            title="No messages yet"
            text="Questions about documents go here, so nothing gets lost in email."
          />
        )}
        {messages?.map((m) => {
          const author = byId.profile.get(m.author_id)
          const mine = m.author_id === me.id
          return (
            <div key={m.id} className={cn('flex gap-2.5', mine && 'flex-row-reverse')}>
              <Avatar name={author?.full_name ?? '?'} size={30} />
              <div className={cn('min-w-0 max-w-[78%]', mine && 'text-right')}>
                <p className="mb-1 text-[11.5px] text-muted">
                  {mine ? 'You' : (author?.full_name ?? 'Former team member')} ·{' '}
                  <span title={formatDateTime(m.created_at)}>{timeAgo(m.created_at)}</span>
                </p>
                <div
                  className={cn(
                    'inline-block max-w-full whitespace-pre-line rounded-2xl px-3.5 py-2 text-left text-[13.5px] [overflow-wrap:anywhere]',
                    mine ? 'rounded-tr-md bg-brand text-white' : 'rounded-tl-md bg-canvas text-ink',
                  )}
                >
                  {m.body}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          rows={2}
          placeholder="Write a message…"
          className="min-h-0 min-w-0 flex-1 resize-none"
          aria-label="Message"
        />
        <Button type="submit" loading={busy} disabled={!body.trim()} aria-label="Send">
          {!busy && <Send />}
        </Button>
      </form>
    </div>
  )
}

export default function Messages() {
  const me = useMe()
  const { clients, latest, byId } = useAppData()
  const params = useParams()
  const navigate = useNavigate()
  const [q, setQ] = useState('')

  if (!isStaff(me.role)) {
    const client = me.client_id ? byId.client.get(me.client_id) : undefined
    const acc = client?.accountant_id ? byId.profile.get(client.accountant_id) : undefined
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Messages"
          description={acc ? `With ${acc.full_name}, your accountant` : 'With your accountant'}
        />
        <Card className="h-[calc(100vh-220px)] min-h-[420px] overflow-hidden">
          {client && <Thread clientId={client.id} />}
        </Card>
      </div>
    )
  }

  const rows = clients
    .filter((c) => c.company_name.toLowerCase().includes(q.toLowerCase()))
    .map((c) => ({ c, last: latest.find((m) => m.client_id === c.id) }))
    .sort((a, b) => (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? ''))
  const active = params.clientId ? byId.client.get(params.clientId) : undefined

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Messages" description="One thread per client, kept next to their documents." />
      <Card className="grid h-[calc(100vh-220px)] min-h-[460px] grid-cols-[minmax(0,1fr)] overflow-hidden md:grid-cols-[300px_minmax(0,1fr)]">
        <aside className={cn('flex min-h-0 flex-col border-r border-line', active && 'hidden md:flex')}>
          <div className="relative border-b border-line p-3">
            <Search className="pointer-events-none absolute left-5.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a client" className="pl-8" />
          </div>
          <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            {rows.map(({ c, last }) => (
              <li key={c.id}>
                <Link
                  to={`/messages/${c.id}`}
                  className={cn(
                    'block border-b border-line px-4 py-3 hover:bg-canvas',
                    active?.id === c.id && 'bg-brand-50',
                  )}
                >
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13.5px] font-medium">{c.company_name}</span>
                    {last && <span className="shrink-0 text-[11px] text-faint">{timeAgo(last.created_at)}</span>}
                  </p>
                  <p className="mt-0.5 truncate text-[12.5px] text-muted">{last?.body ?? 'No messages yet'}</p>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
        <section className={cn('flex min-h-0 flex-col', !active && 'hidden md:flex')}>
          {active ? (
            <>
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <button
                  onClick={() => navigate('/messages')}
                  className="rounded-md p-1 text-muted hover:bg-line-2 md:hidden"
                  aria-label="Back"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <Link to={`/clients/${active.id}`} className="min-w-0 truncate font-medium hover:text-brand">
                  {active.company_name}
                </Link>
              </div>
              <div className="min-h-0 flex-1">
                <Thread key={active.id} clientId={active.id} />
              </div>
            </>
          ) : (
            <EmptyState icon={MessageSquare} title="Pick a client" text="Choose a conversation on the left." />
          )}
        </section>
      </Card>
    </div>
  )
}
