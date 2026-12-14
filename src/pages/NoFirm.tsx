import { LinkIcon, LogOut } from 'lucide-react'
import { useAppData } from '@/auth/AppData'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Logo } from '@/components/layout/Logo'

/** A signed-up account that no firm has invited yet. It can see nothing until an invite links it. */
export default function NoFirm() {
  const { user, signOut } = useAppData()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="mb-8">
        <Logo />
      </div>
      <Card className="w-full max-w-[440px] p-7 text-center">
        <span className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand">
          <LinkIcon className="size-5" />
        </span>
        <h1 className="text-[18px] font-semibold">You're signed in, but not linked to a firm yet</h1>
        <p className="mt-2 text-[13.5px] text-muted">
          ClientDesk shows documents only to people a firm has invited. Ask your accountant for an invite link sent to{' '}
          <span className="font-medium text-ink">{user?.email}</span>, then open it to get access.
        </p>
        <Button variant="secondary" className="mt-5" onClick={() => signOut()}>
          <LogOut /> Sign out
        </Button>
      </Card>
    </div>
  )
}
