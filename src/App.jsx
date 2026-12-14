import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './auth.jsx'
import Layout from './components/Layout.jsx'
import MobileApp from './mobile/MobileApp.jsx'
import { useIsPhone } from './mobile/useIsPhone.js'
import Toaster from './components/Toaster.jsx'
import { Login, ChangePassword, ResetPassword } from './pages/Login.jsx'
import Employees from './pages/Employees.jsx'
import Roles from './pages/Roles.jsx'
import ManageRoles from './pages/ManageRoles.jsx'
import Departments from './pages/Departments.jsx'
import Projects from './pages/Projects.jsx'
import ProjectRepository from './pages/ProjectRepository.jsx'
import HolidayCalendar from './pages/HolidayCalendar.jsx'
import Events from './pages/Events.jsx'
import Attendance from './pages/Attendance.jsx'
import LeavePermission from './pages/LeavePermission.jsx'
import Reimbursements from './pages/Reimbursements.jsx'
import WorkAllotment from './pages/WorkAllotment.jsx'
import TestingQueue from './pages/TestingQueue.jsx'
import Eod from './pages/Eod.jsx'
import AllotWork from './pages/AllotWork.jsx'
import Tickets from './pages/Tickets.jsx'
import TicketDetail from './pages/TicketDetail.jsx'
import Download from './pages/Download.jsx'
import Announcements from './pages/Announcements.jsx'

// Opened by the desktop agent as /portal-entry?u=<agent user id>&to=<path>. Signs the browser out only when
// a different user is signed in than the agent's user, then sends the browser to the requested in-app page.
function PortalEntry() {
  const { user, loading, logout } = useAuth()
  useEffect(() => {
    if (loading) return
    const q = new URLSearchParams(window.location.search)
    const want = q.get('u')
    const raw = q.get('to') || '/'
    const to = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/' // same-origin paths only
    const go = () => window.location.replace(to)
    if (user && want && String(user.id) !== String(want)) logout().finally(go) // borrowed computer: sign the old user out
    else go()
  }, [loading, user]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="min-h-screen grid place-items-center text-fg-3">Opening the portal…</div>
}

export default function App() {
  const { user, loading, offline, retry } = useAuth()
  const phone = useIsPhone()
  if (loading) return <div className="min-h-screen grid place-items-center text-slate-400">Loading…</div>
  if (offline) return (
    <div className="min-h-screen grid place-items-center p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Can't reach the server</h1>
        <p className="text-slate-500 mt-1 mb-4">It may be restarting. You are still signed in.</p>
        <button onClick={retry} className="rail text-ink font-medium rounded-xl px-4 py-2">Try again</button>
      </div>
    </div>
  )
  // Entry point when the desktop agent opens the portal. If a DIFFERENT person is signed in on this
  // browser than the one signed in on the agent (e.g. a borrowed computer), sign them out first so the
  // agent's user can sign in as themselves, then go to the requested page.
  if (location.pathname === '/portal-entry') return <PortalEntry />
  // The reset link from the email works whether or not someone is signed in on this browser.
  if (location.pathname === '/reset-password') return <ResetPassword />
  if (!user) return <Login />
  if (user.mustChangePassword) return <ChangePassword />
  const admin = user.role === 'admin'
  const client = user.role === 'client'
  const home = admin ? '/employees' : client ? '/tickets' : '/attendance'

  // Phones get the mobile app (own screens and tabs). Clients keep the normal pages.
  if (phone && user.role !== 'client') return <><Toaster /><MobileApp /></>

  return (
    <>
      <Toaster />
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to={home} replace />} />
          {admin && <Route path="/employees" element={<Employees />} />}
          {/* Clients get the Ticketing System only. */}
          {!client && <Route path="/departments" element={<Departments />} />}
          {!client && <Route path="/roles" element={<Roles />} />}
          {admin && <Route path="/manage-roles" element={<ManageRoles />} />}
          {!client && <Route path="/projects" element={<Projects />} />}
          {!client && <Route path="/project-repository" element={<ProjectRepository />} />}
          {!client && <Route path="/holiday-calendar" element={<HolidayCalendar />} />}
          {!client && <Route path="/events" element={<Events />} />}
          {!client && <Route path="/announcements" element={<Announcements />} />}
          {user.role !== 'client' && <Route path="/attendance" element={<Attendance />} />}
          {user.role !== 'client' && <Route path="/leave" element={<LeavePermission />} />}
          <Route path="/tickets" element={<Tickets />} />
          <Route path="/tickets/:id" element={<TicketDetail />} />
          {user.role !== 'client' && <Route path="/my-tasks" element={user.isQa ? <Navigate to="/testing-queue" replace /> : <WorkAllotment />} />}
          {/* Old path kept so existing links/bookmarks still work. */}
          {user.role !== 'client' && <Route path="/work-allotment" element={<Navigate to="/my-tasks" replace />} />}
          {user.isQa && <Route path="/testing-queue" element={<TestingQueue />} />}
          {user.role !== 'client' && <Route path="/eod" element={<Eod />} />}
          {user.role !== 'client' && <Route path="/allot-work" element={<AllotWork />} />}
          {user.role !== 'client' && <Route path="/reimbursements" element={<Reimbursements />} />}
          {user.role !== 'client' && <Route path="/download" element={<Download />} />}
          <Route path="*" element={<Navigate to={home} replace />} />
        </Route>
      </Routes>
    </>
  )
}
