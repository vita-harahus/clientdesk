import { useEffect, useState, type FormEvent } from 'react'
import {
  Building2,
  Copy,
  HelpCircle,
  MailPlus,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCog,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppData, useMe } from '@/auth/AppData'
import { api } from '@/lib/api'
import { ROLE_DESCRIPTION, ROLE_LABEL } from '@/lib/permissions'
import { inviteUrl } from '@/lib/routes'
import type { FaqEntry, Invite, Profile, Role } from '@/lib/types'
import { errorText, formatDate, timeAgo } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { Avatar } from '@/components/ui/misc'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RolePill } from '@/components/bits'
import { PageHeader } from '@/components/layout/AppShell'

const ROLES: Role[] = ['admin', 'accountant', 'client']

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Link copied')
  } catch {
    toast.info(text)
  }
}

function RoleDialog({ person, onClose }: { person: Profile | null; onClose: () => void }) {
  const { clients, refresh } = useAppData()
  const [role, setRole] = useState<Role>('client')
  const [clientId, setClientId] = useState('')
  const [shown, setShown] = useState<string | null>(null)
  if (person && person.id !== shown) {
    setShown(person.id)
    setRole(person.role)
    setClientId(person.client_id ?? '')
  }
  const save = async () => {
    if (!person) return
    try {
      await api.setRole(person.id, role, role === 'client' ? clientId || null : null)
      await refresh()
      toast.success(`${person.full_name} is now ${ROLE_LABEL[role].toLowerCase()}`)
      onClose()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  return (
    <Dialog
      open={!!person}
      onOpenChange={(o) => !o && onClose()}
      title={`Change role: ${person?.full_name ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save</Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="Role" hint={ROLE_DESCRIPTION[role]}>
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        {role === 'client' && (
          <Field label="Company">
            <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Choose…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </Dialog>
  )
}

function People() {
  const me = useMe()
  const { profiles, byId } = useAppData()
  const [editing, setEditing] = useState<Profile | null>(null)
  const order: Record<Role, number> = { admin: 0, accountant: 1, client: 2 }
  const sorted = [...profiles].sort((a, b) => order[a.role] - order[b.role] || a.full_name.localeCompare(b.full_name))
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-line">
        {sorted.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <Avatar name={p.full_name} size={34} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="flex items-center gap-2 text-[14px] font-medium">
                {p.full_name} {p.id === me.id && <span className="text-[12px] font-normal text-muted">(you)</span>}
              </p>
              <p className="truncate text-[12.5px] text-muted">
                {p.email}
                {p.client_id && ` · ${byId.client.get(p.client_id)?.company_name ?? ''}`}
              </p>
            </div>
            {p.role !== 'client' && (
              <span className={`flex items-center gap-1 text-[12px] ${p.mfa_enabled ? 'text-ok' : 'text-warn'}`}>
                {p.mfa_enabled ? <ShieldCheck className="size-3.5" /> : <ShieldOff className="size-3.5" />}
                {p.mfa_enabled ? '2-step on' : '2-step not set up'}
              </span>
            )}
            <RolePill role={p.role} />
            {p.id !== me.id && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Change role of ${p.full_name}`}
                onClick={() => setEditing(p)}
              >
                <UserCog />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <RoleDialog person={editing} onClose={() => setEditing(null)} />
    </Card>
  )
}

function Invites() {
  const { clients } = useAppData()
  const [invites, setInvites] = useState<Invite[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('client')
  const [clientId, setClientId] = useState('')
  const [busy, setBusy] = useState(false)
  const [now] = useState(() => new Date().toISOString())
  const load = () =>
    api
      .listInvites()
      .then(setInvites)
      .catch(() => setInvites([]))
  useEffect(() => {
    load()
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const inv = await api.createInvite({ email, role, client_id: role === 'client' ? clientId || null : null })
      await load()
      setEmail('')
      await copy(inviteUrl(inv.token))
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
      <Card className="h-fit p-5">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold">
          <MailPlus className="size-4 text-brand" /> Invite someone
        </h3>
        <p className="mt-1 text-[12.5px] text-muted">
          You get a link to send them. It works once and expires in 7 days.
        </p>
        <form onSubmit={submit} className="mt-4 space-y-3.5">
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Role" hint={ROLE_DESCRIPTION[role]}>
            <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
          {role === 'client' && (
            <Field label="Company">
              <Select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
                <option value="">Choose…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Button type="submit" className="w-full" loading={busy}>
            Create invite link
          </Button>
        </form>
      </Card>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line">
          {invites.map((i) => {
            const state = i.accepted_at ? 'Joined' : i.expires_at < now ? 'Expired' : 'Waiting'
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-[13.5px] font-medium">{i.email}</p>
                  <p className="text-[12px] text-muted">
                    {i.client_id ? clients.find((c) => c.id === i.client_id)?.company_name : ROLE_LABEL[i.role]} · sent{' '}
                    {timeAgo(i.created_at)}
                    {state === 'Waiting' && ` · expires ${formatDate(i.expires_at.slice(0, 10))}`}
                  </p>
                </div>
                <RolePill role={i.role} />
                <span
                  className={`text-[12px] font-medium ${state === 'Joined' ? 'text-ok' : state === 'Expired' ? 'text-faint' : 'text-warn'}`}
                >
                  {state}
                </span>
                {state === 'Waiting' && (
                  <Button size="sm" variant="secondary" onClick={() => copy(inviteUrl(i.token))}>
                    <Copy /> Copy link
                  </Button>
                )}
              </li>
            )
          })}
          {!invites.length && <li className="px-5 py-8 text-center text-[13px] text-muted">No invites yet.</li>}
        </ul>
      </Card>
    </div>
  )
}

function Clients() {
  const { clients, profiles, byId, refresh } = useAppData()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [industry, setIndustry] = useState('')
  const [acc, setAcc] = useState('')
  const staff = profiles.filter((p) => p.role !== 'client')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api.createClient({ company_name: name.trim(), industry: industry.trim(), accountant_id: acc || null })
      await refresh()
      setOpen(false)
      setName('')
      setIndustry('')
      toast.success('Client added. Invite their contact from the Invites tab.')
    } catch (err) {
      toast.error(errorText(err))
    }
  }
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <p className="text-[13px] text-muted">{clients.length} client companies</p>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus /> Add client
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {[...clients]
          .sort((a, b) => a.company_name.localeCompare(b.company_name))
          .map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-5 py-3">
              <Building2 className="size-4 text-faint" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{c.company_name}</span>
              <span className="hidden text-[12.5px] text-muted sm:block">{c.industry}</span>
              <span className="w-28 shrink-0 truncate text-right sm:w-36 text-[12.5px] text-ink-2">
                {c.accountant_id ? byId.profile.get(c.accountant_id)?.full_name : 'No accountant'}
              </span>
            </li>
          ))}
      </ul>
      <Dialog open={open} onOpenChange={setOpen} title="Add a client company">
        <form onSubmit={submit} className="space-y-3.5">
          <Field label="Company name">
            <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </Field>
          <Field label="Industry">
            <Input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="e.g. Restaurant" />
          </Field>
          <Field label="Accountant">
            <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
              <option value="">Assign later</option>
              {staff.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Add client
            </Button>
          </div>
        </form>
      </Dialog>
    </Card>
  )
}

function Faq() {
  const { faq, refresh } = useAppData()
  const [editing, setEditing] = useState<Partial<FaqEntry> | null>(null)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    try {
      await api.saveFaq({ id: editing.id, question: editing.question ?? '', answer: editing.answer ?? '' })
      await refresh()
      setEditing(null)
    } catch (err) {
      toast.error(errorText(err))
    }
  }
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <p className="text-[13px] text-muted">
          The client assistant answers only from these notes. Anything else goes to the accountant.
        </p>
        <Button size="sm" onClick={() => setEditing({ question: '', answer: '' })}>
          <Plus /> Add
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {faq.map((f) => (
          <li key={f.id} className="flex items-start gap-3 px-5 py-3.5">
            <HelpCircle className="mt-0.5 size-4 shrink-0 text-faint" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-medium">{f.question}</p>
              <p className="mt-0.5 text-[13px] text-muted">{f.answer}</p>
            </div>
            <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(f)}>
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Delete"
              onClick={async () => {
                try {
                  await api.deleteFaq(f.id)
                  await refresh()
                } catch (err) {
                  toast.error(errorText(err))
                }
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Dialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing?.id ? 'Edit note' : 'New note'}
        className="max-w-lg"
      >
        <form onSubmit={save} className="space-y-3.5">
          <Field label="Question">
            <Input
              value={editing?.question ?? ''}
              onChange={(e) => setEditing((x) => ({ ...x, question: e.target.value }))}
              required
            />
          </Field>
          <Field label="Answer">
            <Textarea
              rows={5}
              value={editing?.answer ?? ''}
              onChange={(e) => setEditing((x) => ({ ...x, answer: e.target.value }))}
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Dialog>
    </Card>
  )
}

export default function Team() {
  const { org } = useAppData()
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Team & settings"
        description={`People, invites, clients and help notes for ${org?.name ?? 'your firm'}.`}
      />
      <Tabs defaultValue="people">
        <TabsList className="mb-5">
          <TabsTrigger value="people">People</TabsTrigger>
          <TabsTrigger value="invites">Invites</TabsTrigger>
          <TabsTrigger value="clients">Clients</TabsTrigger>
          <TabsTrigger value="faq">Help notes</TabsTrigger>
        </TabsList>
        <TabsContent value="people">
          <People />
        </TabsContent>
        <TabsContent value="invites">
          <Invites />
        </TabsContent>
        <TabsContent value="clients">
          <Clients />
        </TabsContent>
        <TabsContent value="faq">
          <Faq />
        </TabsContent>
      </Tabs>
    </div>
  )
}
