import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAppData } from '@/auth/AppData'
import { can } from '@/lib/permissions'
import type { Role } from '@/lib/types'
import { AppShell } from '@/components/layout/AppShell'
import { LogoMark } from '@/components/layout/Logo'
import Login from '@/pages/Login'
import AcceptInvite from '@/pages/AcceptInvite'
import NoFirm from '@/pages/NoFirm'
import { homeFor } from '@/lib/routes'

const ClientHome = lazy(() => import('@/pages/ClientHome'))
const Checklist = lazy(() => import('@/pages/Checklist'))
const UploadPage = lazy(() => import('@/pages/Upload'))
const Messages = lazy(() => import('@/pages/Messages'))
const Caseload = lazy(() => import('@/pages/Caseload'))
const ClientProfile = lazy(() => import('@/pages/ClientProfile'))
const Team = lazy(() => import('@/pages/Team'))
const Audit = lazy(() => import('@/pages/Audit'))

function Guard({ allow, children }: { allow?: (r: Role) => boolean; children: React.ReactNode }) {
  const { user } = useAppData()
  if (!user) return <Navigate to="/login" replace />
  if (!user.org_id) return <NoFirm />
  if (allow && !allow(user.role)) return <Navigate to={homeFor(user.role)} replace />
  return <>{children}</>
}

const isClient = (r: Role) => r === 'client'

export default function App() {
  const { user, booting } = useAppData()
  if (booting)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-pulse">
          <LogoMark size={40} />
        </div>
      </div>
    )
  return (
    <Suspense fallback={<div className="p-8 text-[13px] text-muted">Loading…</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/invite/:token" element={<AcceptInvite />} />
        <Route
          element={
            <Guard>
              <AppShell />
            </Guard>
          }
        >
          <Route path="/" element={<Navigate to={user ? homeFor(user.role) : '/login'} replace />} />
          <Route
            path="/home"
            element={
              <Guard allow={isClient}>
                <ClientHome />
              </Guard>
            }
          />
          <Route
            path="/checklist"
            element={
              <Guard allow={isClient}>
                <Checklist />
              </Guard>
            }
          />
          <Route
            path="/upload"
            element={
              <Guard allow={isClient}>
                <UploadPage />
              </Guard>
            }
          />
          <Route path="/messages" element={<Messages />} />
          <Route path="/messages/:clientId" element={<Messages />} />
          <Route
            path="/clients"
            element={
              <Guard allow={can.seeCaseload}>
                <Caseload />
              </Guard>
            }
          />
          <Route
            path="/clients/:id"
            element={
              <Guard allow={can.seeCaseload}>
                <ClientProfile />
              </Guard>
            }
          />
          <Route
            path="/team"
            element={
              <Guard allow={can.manageUsers}>
                <Team />
              </Guard>
            }
          />
          <Route
            path="/audit"
            element={
              <Guard allow={can.seeAudit}>
                <Audit />
              </Guard>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
