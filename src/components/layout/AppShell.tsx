import { Suspense, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Briefcase,
  ClipboardCheck,
  Home,
  LogOut,
  Menu,
  MessagesSquare,
  RotateCcw,
  ScrollText,
  Upload,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppData, useMe } from '@/auth/AppData'
import { api } from '@/lib/api'
import { can, isStaff } from '@/lib/permissions'
import type { Role } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Avatar } from '@/components/ui/misc'
import { RolePill } from '@/components/bits'
import { Logo } from './Logo'

const NAV: { to: string; label: string; icon: typeof Home; show: (r: Role) => boolean }[] = [
  { to: '/home', label: 'Home', icon: Home, show: (r) => r === 'client' },
  { to: '/checklist', label: 'Checklist', icon: ClipboardCheck, show: (r) => r === 'client' },
  { to: '/upload', label: 'Upload', icon: Upload, show: (r) => r === 'client' },
  { to: '/clients', label: 'Clients', icon: Briefcase, show: can.seeCaseload },
  { to: '/messages', label: 'Messages', icon: MessagesSquare, show: () => true },
  { to: '/team', label: 'Users & roles', icon: Users, show: can.manageUsers },
  { to: '/audit', label: 'Audit log', icon: ScrollText, show: can.seeAudit },
]

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe()
  const { org, clients, signOut, byId } = useAppData()
  const navigate = useNavigate()
  const company = me.client_id ? byId.client.get(me.client_id)?.company_name : null

  return (
    <div className="flex h-full flex-col text-sidebar-ink">
      <div className="flex h-16 items-center px-5">
        <Logo light />
      </div>
      <div className="mx-3 mb-4 rounded-xl bg-white/[0.06] px-3 py-2.5">
        <p className="truncate text-[13px] font-semibold">{org?.name ?? 'No firm yet'}</p>
        <p className="truncate text-[11.5px] text-sidebar-muted">
          {company ??
            (isStaff(me.role)
              ? `${clients.length} client${clients.length === 1 ? '' : 's'} you can see`
              : 'Client portal')}
        </p>
      </div>
      <nav className="flex-1 space-y-0.5 px-3">
        {NAV.filter((n) => n.show(me.role)).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors',
                isActive
                  ? 'bg-white/[0.12] text-white'
                  : 'text-sidebar-muted hover:bg-white/[0.06] hover:text-sidebar-ink',
              )
            }
          >
            <n.icon className="size-[18px]" strokeWidth={1.8} />
            {n.label}
          </NavLink>
        ))}
      </nav>
      {api.mode === 'demo' && (
        <div className="mx-3 mb-3 rounded-xl border border-dashed border-white/15 p-3 text-[12px] text-sidebar-muted">
          <p className="font-medium text-sidebar-ink">Demo data</p>
          <p className="mt-0.5">Made-up firms. Changes stay in this browser.</p>
          <button
            className="mt-2 inline-flex items-center gap-1 font-medium text-accent hover:underline"
            onClick={async () => {
              await api.resetDemo?.()
              await signOut()
              navigate('/login')
              toast.success('Demo data restored')
            }}
          >
            <RotateCcw className="size-3" /> Reset demo
          </button>
        </div>
      )}
      <div className="flex items-center gap-2.5 border-t border-white/10 px-4 py-3">
        <Avatar name={me.full_name} size={32} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[13px] font-semibold">{me.full_name}</p>
          <RolePill role={me.role} className="mt-0.5 inline-block" />
        </div>
        <button
          className="rounded-md p-1.5 text-sidebar-muted hover:bg-white/10 hover:text-white"
          title="Sign out"
          onClick={async () => {
            await signOut()
            navigate('/login')
          }}
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  )
}

export function AppShell() {
  const [open, setOpen] = useState(false)
  return (
    <div className="min-h-screen lg:pl-[248px]">
      <aside className="fixed inset-y-0 left-0 hidden w-[248px] bg-sidebar lg:block">
        <Sidebar />
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur lg:hidden">
        <button className="-ml-1 rounded-md p-1.5 hover:bg-line-2" onClick={() => setOpen(true)} aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        <Logo />
        <span className="w-8" />
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-sidebar shadow-pop">
            <button
              className="absolute right-3 top-4 rounded-md p-1.5 text-sidebar-ink hover:bg-white/10"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            >
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <Suspense fallback={<div className="py-10 text-[13px] text-muted">Loading…</div>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
