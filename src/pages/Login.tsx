import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { ArrowRight, KeyRound, ShieldCheck, Smartphone, Sparkles, Upload, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { useAppData } from '@/auth/AppData'
import { homeFor } from '@/lib/routes'
import { api, type MfaEnrollment, type SignInStep } from '@/lib/api'
import { DEMO_LOGINS, DEMO_PASSWORD, DEMO_TOTP_SECRET } from '@/lib/seed'
import { totp } from '@/lib/totp'
import { cn, errorText } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Avatar } from '@/components/ui/misc'
import { RolePill } from '@/components/bits'
import { Logo } from '@/components/layout/Logo'

/** Demo only: shows the code a phone authenticator app would show right now. */
export function DemoAuthenticator({ secret, onUse }: { secret: string; onUse: (code: string) => void }) {
  const [code, setCode] = useState('······')
  const [left, setLeft] = useState(30)
  useEffect(() => {
    let alive = true
    const tick = async () => {
      const c = await totp(secret)
      if (!alive) return
      setCode(c)
      setLeft(30 - (Math.floor(Date.now() / 1000) % 30))
    }
    tick()
    const t = setInterval(tick, 1000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [secret])
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-accent bg-accent-50 px-3.5 py-3">
      <Smartphone className="size-5 shrink-0 text-[#8A5A14]" />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-[12px] font-medium text-[#8A5A14]">Demo authenticator app</p>
        <p className="num mt-0.5 font-mono text-[20px] font-semibold tracking-[0.2em]" data-testid="demo-code">
          {code.slice(0, 3)} {code.slice(3)}
        </p>
        <p className="text-[11px] text-muted">New code in {left}s</p>
      </div>
      <Button size="sm" variant="secondary" onClick={() => onUse(code)}>
        Use code
      </Button>
    </div>
  )
}

export function CodeStep({
  mode,
  onDone,
  onBack,
}: {
  mode: 'mfa_challenge' | 'mfa_enroll'
  onDone: () => Promise<void>
  onBack: () => void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [enroll, setEnroll] = useState<MfaEnrollment | null>(null)
  const [qr, setQr] = useState('')

  useEffect(() => {
    if (mode !== 'mfa_enroll') return
    api
      .startMfaEnroll()
      .then(async (e) => {
        setEnroll(e)
        setQr(e.qrSvg ?? (await QRCode.toDataURL(e.otpauth, { margin: 1, width: 168, color: { dark: '#1B2420' } })))
      })
      .catch((e) => setError(errorText(e)))
  }, [mode])

  const submit = async (value = code) => {
    setBusy(true)
    setError('')
    try {
      if (mode === 'mfa_enroll') await api.finishMfaEnroll(value.replace(/\s/g, ''))
      else await api.verifyMfa(value.replace(/\s/g, ''))
      await onDone()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const demoSecret = api.mode === 'demo' ? (mode === 'mfa_enroll' ? enroll?.secret : DEMO_TOTP_SECRET) : undefined

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="space-y-4"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand">
          <ShieldCheck className="size-5" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold">
            {mode === 'mfa_enroll' ? 'Turn on two-step sign-in' : 'Enter your authenticator code'}
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            {mode === 'mfa_enroll'
              ? 'Staff accounts see client files, so they need a code from an authenticator app as well as the password.'
              : 'Open your authenticator app and type the 6-digit code for ClientDesk.'}
          </p>
        </div>
      </div>
      {mode === 'mfa_enroll' && (
        <div className="flex items-center gap-4 rounded-xl border border-line bg-canvas p-3">
          {qr ? (
            <img src={qr} alt="QR code for your authenticator app" className="size-[120px] rounded-lg bg-white p-1" />
          ) : (
            <div className="size-[120px] animate-pulse rounded-lg bg-line-2" />
          )}
          <div className="min-w-0 text-[12.5px] text-muted">
            <p>1. Scan this with Google Authenticator, 1Password or any authenticator app.</p>
            <p className="mt-1">2. Type the code it shows.</p>
            {enroll && <p className="mt-2 break-all font-mono text-[11px] text-faint">Key: {enroll.secret}</p>}
          </div>
        </div>
      )}
      {demoSecret && (
        <DemoAuthenticator
          secret={demoSecret}
          onUse={(c) => {
            setCode(c)
            submit(c)
          }}
        />
      )}
      <Field label="6-digit code">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123 456"
          className="num font-mono tracking-[0.2em]"
          autoFocus
        />
      </Field>
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className="text-[13px] text-muted hover:text-ink">
          Use another account
        </button>
        <Button type="submit" loading={busy} disabled={code.replace(/\s/g, '').length < 6}>
          Verify <ArrowRight />
        </Button>
      </div>
    </form>
  )
}

export default function Login() {
  const { user, pendingMfa, reloadSession, signOut } = useAppData()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'signin' | 'signup'>('signin')
  const [step, setStep] = useState<SignInStep | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  if (user && !step) return <Navigate to={homeFor(user.role)} replace />
  const codeStep =
    step === 'mfa_challenge' || step === 'mfa_enroll'
      ? step
      : pendingMfa
        ? pendingMfa.mfa_enabled
          ? 'mfa_challenge'
          : 'mfa_enroll'
        : null

  const finish = async () => {
    await reloadSession()
    const s = await api.session()
    setStep(null)
    if (s) navigate(homeFor(s.profile.role), { replace: true })
  }

  const signIn = async (e?: FormEvent, as?: { email: string; password: string }) => {
    e?.preventDefault()
    const creds = as ?? { email, password }
    setBusy(as?.email ?? 'form')
    setError('')
    try {
      const next = await api.signIn(creds.email, creds.password)
      if (next === 'done') await finish()
      else setStep(next)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  const signUp = async (e: FormEvent) => {
    e.preventDefault()
    setBusy('form')
    setError('')
    try {
      await api.signUp({ full_name: name, email, password })
      toast.success('Account created')
      await finish()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-ink lg:flex lg:flex-col">
        <Logo light />
        <div className="my-auto max-w-[440px]">
          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-[-0.03em]">
            Month-end documents, <span className="text-accent">without the email chase.</span>
          </h1>
          <p className="mt-4 text-[15px] text-sidebar-muted">
            A secure portal where clients see exactly what their accountant still needs, upload it from their phone, and
            follow their books from documents to filed.
          </p>
          <ul className="mt-8 space-y-3 text-[14px]">
            {[
              { icon: Upload, text: 'Clients drop files in; AI suggests where each one belongs' },
              { icon: Lock, text: 'Each firm and each client sees only their own data' },
              { icon: ShieldCheck, text: 'Two-step sign-in for staff, every file access logged' },
            ].map((b) => (
              <li key={b.text} className="flex items-center gap-3">
                <span className="flex size-8 items-center justify-center rounded-lg bg-white/[0.08] text-accent">
                  <b.icon className="size-4" />
                </span>
                {b.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[12px] text-sidebar-muted">Portfolio project · made-up firms and clients</p>
        <div className="pointer-events-none absolute -bottom-24 -right-24 size-72 rounded-full bg-accent/10 blur-2xl" />
      </section>

      <section className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="mb-8 lg:hidden">
          <Logo />
        </div>
        <Card className="w-full max-w-[440px] p-6 sm:p-7">
          {codeStep ? (
            <CodeStep
              mode={codeStep}
              onDone={finish}
              onBack={async () => {
                await signOut()
                setStep(null)
              }}
            />
          ) : (
            <>
              <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                <TabsList className="mb-5 grid w-full grid-cols-[repeat(2,minmax(0,1fr))]">
                  <TabsTrigger value="signin" className="justify-center">
                    Sign in
                  </TabsTrigger>
                  <TabsTrigger value="signup" className="justify-center">
                    Create account
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <form onSubmit={tab === 'signin' ? signIn : signUp} className="space-y-3.5">
                {tab === 'signup' && (
                  <Field label="Full name">
                    <Input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
                  </Field>
                )}
                <Field label="Email">
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </Field>
                <Field label="Password" hint={tab === 'signup' ? 'At least 8 characters.' : undefined}>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                  />
                </Field>
                {tab === 'signup' && (
                  <p className="rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-muted">
                    A new account starts with no firm. Your accountant gives you access with an invite link.
                  </p>
                )}
                {error && <p className="text-[13px] text-danger">{error}</p>}
                <Button type="submit" className="w-full" size="lg" loading={busy === 'form'}>
                  {tab === 'signin' ? 'Sign in' : 'Create account'}
                </Button>
              </form>

              {api.mode === 'demo' && tab === 'signin' && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="mb-2.5 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2">
                    <Sparkles className="size-3.5 text-[#8A5A14]" /> Try a demo account
                    <span className="ml-auto inline-flex items-center gap-1 font-normal text-muted">
                      <KeyRound className="size-3" /> password {DEMO_PASSWORD}
                    </span>
                  </p>
                  <div className="space-y-1.5">
                    {DEMO_LOGINS.map((d) => (
                      <button
                        key={d.email}
                        onClick={() => signIn(undefined, { email: d.email, password: DEMO_PASSWORD })}
                        disabled={!!busy}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl border border-line px-3 py-2 text-left transition-colors hover:border-brand-100 hover:bg-brand-50/60 disabled:opacity-60',
                        )}
                      >
                        <Avatar name={d.name} size={30} />
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="flex items-center gap-1.5 text-[13px] font-medium">
                            {d.name} <RolePill role={d.role} />
                          </span>
                          <span className="block truncate text-[12px] text-muted">{d.note}</span>
                        </span>
                        <ArrowRight className="size-4 text-faint" />
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-[12px] text-muted">
                    Staff accounts ask for an authenticator code; the demo shows one for you.
                  </p>
                </div>
              )}
            </>
          )}
        </Card>
      </section>
    </div>
  )
}
