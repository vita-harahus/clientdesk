import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, Building2, MailX } from 'lucide-react'
import { useAppData } from '@/auth/AppData'
import { api, type InviteInfo, type SignInStep } from '@/lib/api'
import { ROLE_DESCRIPTION } from '@/lib/permissions'
import { homeFor } from '@/lib/routes'
import { errorText } from '@/lib/utils'
import { Button, ButtonLink } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/misc'
import { RolePill } from '@/components/bits'
import { Logo } from '@/components/layout/Logo'
import { CodeStep } from './Login'

export default function AcceptInvite() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const { reloadSession, signOut } = useAppData()
  const [invite, setInvite] = useState<InviteInfo | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState<SignInStep | null>(null)

  useEffect(() => {
    api
      .getInvite(token)
      .then(setInvite)
      .catch(() => setInvite(null))
  }, [token])

  const finish = async () => {
    await reloadSession()
    const s = await api.session()
    if (s) navigate(homeFor(s.profile.role), { replace: true })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const next = await api.acceptInvite(token, { full_name: name, password })
      if (next === 'done') await finish()
      else setStep(next)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-8">
        <Logo />
      </div>
      <Card className="w-full max-w-[440px] p-6 sm:p-7">
        {invite === undefined ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : step === 'mfa_challenge' || step === 'mfa_enroll' ? (
          <CodeStep
            mode={step}
            onDone={finish}
            onBack={async () => {
              await signOut()
              navigate('/login')
            }}
          />
        ) : !invite || invite.status !== 'valid' ? (
          <div className="py-4 text-center">
            <span className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-line-2 text-muted">
              <MailX className="size-5" />
            </span>
            <h1 className="text-[17px] font-semibold">
              {invite?.status === 'accepted'
                ? 'This invite was already used'
                : invite?.status === 'expired'
                  ? 'This invite has expired'
                  : 'Invite not found'}
            </h1>
            <p className="mt-1 text-[13px] text-muted">Ask your accountant to send a new invite link.</p>
            <ButtonLink to="/login" variant="secondary" className="mt-5">
              Go to sign in
            </ButtonLink>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <p className="flex items-center gap-1.5 text-[12.5px] text-muted">
                <Building2 className="size-3.5" /> {invite.org_name} invited you
              </p>
              <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.02em]">
                {invite.company_name ? `Join ${invite.company_name} on ClientDesk` : `Join ${invite.org_name}`}
              </h1>
              <div className="mt-2 flex items-center gap-2 text-[13px] text-muted">
                <RolePill role={invite.role} /> {ROLE_DESCRIPTION[invite.role]}
              </div>
            </div>
            <Field label="Email">
              <Input value={invite.email} disabled />
            </Field>
            <Field label="Full name">
              <Input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" autoFocus />
            </Field>
            <Field label="Choose a password" hint="At least 8 characters.">
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
            </Field>
            {invite.role !== 'client' && (
              <p className="rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-muted">
                Staff accounts also set up an authenticator app in the next step.
              </p>
            )}
            {error && <p className="text-[13px] text-danger">{error}</p>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              Accept invite <ArrowRight />
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
