import { useEffect, useState } from 'react'
import { Pause } from 'lucide-react'
import { api } from '../lib/api.js'
import Attendance, { Reminders } from '../pages/Attendance.jsx'
// The phone app: its own screens and bottom tabs, not the desktop pages made smaller.
// Home is the full-screen check-in. Screens not rebuilt for phones yet show the existing page in the app frame.
import { NavLink, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Home, Clock, CalendarOff, ListChecks, User, LogOut, ChevronRight } from 'lucide-react'
import { makeGroups } from '../components/Layout.jsx'
import Employees from '../pages/Employees.jsx'
import Roles from '../pages/Roles.jsx'
import Departments from '../pages/Departments.jsx'
import Projects from '../pages/Projects.jsx'
import ProjectRepository from '../pages/ProjectRepository.jsx'
import HolidayCalendar from '../pages/HolidayCalendar.jsx'
import Events from '../pages/Events.jsx'
import Reimbursements from '../pages/Reimbursements.jsx'
import WorkAllotment from '../pages/WorkAllotment.jsx'
import TestingQueue from '../pages/TestingQueue.jsx'
import AllotWork from '../pages/AllotWork.jsx'
import Download from '../pages/Download.jsx'
import { useAuth } from '../auth.jsx'
import { ThemeToggle } from '../lib/theme.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import { FingerprintSetting } from '../components/Fingerprint.jsx'
import { ProfileForm } from '../components/ProfileForm.jsx'
import { Modal } from '../components/ui.jsx'
import MyAttendance from './MyAttendance.jsx'
import CheckIn from './CheckIn.jsx'
import LeavePermission from '../pages/LeavePermission.jsx'
import Tickets from '../pages/Tickets.jsx'
import TicketDetail from '../pages/TicketDetail.jsx'

const TABS = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/attendance', label: 'Attendance', icon: Clock },
  { to: '/leave', label: 'Leave', icon: CalendarOff, badge: 'leave' },
  { to: '/tickets', label: 'Tasks', icon: ListChecks, badge: 'tasks' },
  { to: '/me', label: 'More', icon: User },
]

// Existing desktop page inside the phone frame, until it gets its own phone screen.
const Framed = ({ children }) => <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] overflow-x-auto">{children}</div>

// Every page the person can open on a computer, so nothing is missing on the phone.
const TAB_PATHS = new Set(TABS.map(t => t.to))
function AllPages() {
  const { user } = useAuth()
  const [permissions, setPermissions] = useState(null)
  useEffect(() => { api('/permissions/me').then(setPermissions).catch(() => setPermissions({ modules: {} })) }, [user?.id])
  if (!permissions) return null
  const groups = makeGroups(user)
    .map(g => ({ ...g, items: g.items.filter(i => !TAB_PATHS.has(i.to) && !(i.notQa && user.isQa) && (!i.qaOnly || user.isQa) && (i.adminOnly ? user.role === 'admin' : (i.always || permissions.modules?.[i.permission]?.view))) }))
    .filter(g => g.items.length)
  return groups.map(g => (
    <div key={g.key} className="mt-6">
      <div className="px-1 mb-2 text-[11px] uppercase tracking-[0.16em] text-fg-3">{g.label}</div>
      <div className="rounded-2xl border border-line bg-surface divide-y divide-line">
        {g.items.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className="flex items-center gap-3 px-4 py-3.5 text-fg"><Icon size={18} className="text-fg-3" /><span className="flex-1">{label}</span><ChevronRight size={16} className="text-fg-3" /></NavLink>
        ))}
      </div>
    </div>
  ))
}

function Me() {
  const { user, logout } = useAuth()
  const [profileOpen, setProfileOpen] = useState(false)
  const initial = (user.name || user.email || '?').trim()[0]?.toUpperCase()
  return (
    <div className="px-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="flex flex-col items-center text-center">
        <div className="w-20 h-20 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-3xl font-display">{initial}</div>
        <div className="mt-3 text-xl text-fg">{user.name}</div>
        <div className="text-sm text-fg-3">{user.email}</div>
      </div>
      <div className="mt-8 rounded-2xl border border-line bg-surface divide-y divide-line">
        <button type="button" onClick={() => setProfileOpen(true)} className="w-full flex items-center justify-between px-4 py-3.5 text-fg">Edit my profile<ChevronRight size={18} className="text-fg-3" /></button>
        <NotificationBell row />
        <div className="flex items-center justify-between px-4 py-3.5"><span className="text-fg">Theme</span><ThemeToggle /></div>
        <div className="px-4 py-3.5"><span className="text-fg">Check-in reminders</span><Reminders /></div>
        <div className="px-4 py-3.5"><FingerprintSetting /></div>
        <button type="button" onClick={logout} className="w-full flex items-center gap-3 px-4 py-3.5 text-off"><LogOut size={18} />Sign out</button>
      </div>
      <AllPages />
      {profileOpen && <Modal title="My profile" onClose={() => setProfileOpen(false)}><ProfileForm onClose={() => setProfileOpen(false)} /></Modal>}
    </div>
  )
}

// While checked out, every other tab shows a strip: hours are paused, tap to check in again.
function PausedBanner() {
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const load = () => api('/attendance/checkin').then(d => setOut(d.tracked ? d.out : null)).catch(() => {})
    load(); const t = setInterval(load, 60000)
    const onShow = () => { if (document.visibilityState === 'visible') load() }
    window.addEventListener('tracker:checkin', load); document.addEventListener('visibilitychange', onShow)
    return () => { clearInterval(t); window.removeEventListener('tracker:checkin', load); document.removeEventListener('visibilitychange', onShow) }
  }, [])
  if (!out) return null
  const at = new Date(out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })
  const checkIn = async () => {
    setBusy(true)
    try { await api('/attendance/checkin', { method: 'POST', body: { kind: 'in' } }); window.dispatchEvent(new Event('tracker:checkin')) } catch { /* Home shows errors */ } finally { setBusy(false) }
  }
  return (
    <button type="button" onClick={checkIn} disabled={busy}
      className="sticky top-0 z-30 w-full flex items-center justify-between gap-2 bg-brk text-white text-[13px] font-medium px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <span className="inline-flex items-center gap-1.5"><Pause size={13} fill="currentColor" />Hours paused since {at}</span>
      <span className="font-semibold underline underline-offset-2">{busy ? 'Checking in…' : 'Check in again'}</span>
    </button>
  )
}

// Red numbers on the tabs: leave requests waiting, open tasks. Refreshed every minute and when the app comes back.
function useBadges(pathname) {
  const [b, setB] = useState({})
  useEffect(() => {
    const load = () => api('/badges').then(setB).catch(() => {})
    load(); const t = setInterval(load, 60000)
    const onShow = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onShow)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow) }
  }, [pathname])
  return b
}

export default function MobileApp() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const badges = useBadges(pathname)
  const navigate = useNavigate()
  // The installed app always opens on Home, whatever start page an older install saved
  // (early installs saved /attendance). Only on a fresh start, not when moving between tabs.
  useEffect(() => {
    const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
    if (installed && pathname !== '/home') navigate('/home', { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const staff = user.role !== 'client'
  // Admins and team leads get the real team view (everyone's day + the admin device controls),
  // not the personal "my hours" screen — admins have no attendance of their own.
  const lead = user.role === 'admin' || user.role === 'tl'
  return (
    <div className="min-h-[100dvh] bg-bg">
      {pathname !== '/home' && user.role !== 'client' && <PausedBanner />}
      <AnimatePresence mode="wait">
        <motion.main key={pathname.split('/')[1]} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          className="pb-[calc(64px+env(safe-area-inset-bottom))]">
          <Routes location={pathname}>
            <Route path="/home" element={user.role === 'admin' ? <Navigate to="/attendance" replace /> : <CheckIn />} />
            {staff && <Route path="/attendance" element={lead ? <Framed><Attendance /></Framed> : <MyAttendance />} />}
            {staff && <Route path="/leave" element={<Framed><LeavePermission /></Framed>} />}
            {staff && <Route path="/tickets" element={<Framed><Tickets /></Framed>} />}
            {staff && <Route path="/tickets/:id" element={<Framed><TicketDetail /></Framed>} />}
            <Route path="/me" element={<Me />} />
            {user.role === 'admin' && <Route path="/employees" element={<Framed><Employees /></Framed>} />}
            {staff && <Route path="/departments" element={<Framed><Departments /></Framed>} />}
            {staff && <Route path="/roles" element={<Framed><Roles /></Framed>} />}
            {staff && <Route path="/projects" element={<Framed><Projects /></Framed>} />}
            {staff && <Route path="/project-repository" element={<Framed><ProjectRepository /></Framed>} />}
            {staff && <Route path="/holiday-calendar" element={<Framed><HolidayCalendar /></Framed>} />}
            {staff && <Route path="/events" element={<Framed><Events /></Framed>} />}
            {staff && <Route path="/my-tasks" element={user.isQa ? <Navigate to="/testing-queue" replace /> : <Framed><WorkAllotment /></Framed>} />}
            {user.isQa && <Route path="/testing-queue" element={<Framed><TestingQueue /></Framed>} />}
            {staff && <Route path="/work-allotment" element={<Navigate to="/my-tasks" replace />} />}
            {staff && <Route path="/allot-work" element={<Framed><AllotWork /></Framed>} />}
            {staff && <Route path="/reimbursements" element={<Framed><Reimbursements /></Framed>} />}
            {staff && <Route path="/download" element={<Framed><Download /></Framed>} />}
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Routes>
        </motion.main>
      </AnimatePresence>

      <nav aria-label="Main" className="fixed bottom-0 inset-x-0 z-30 flex border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ to, label, icon: Icon, badge }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `flex-1 h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${isActive ? 'text-violet-strong' : 'text-fg-3'}`}>
            {({ isActive }) => <>
              <span className="relative grid place-items-center w-14 h-7">
                {isActive && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-violet-tint" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
                <Icon size={20} className="relative" />
                {badges[badge] > 0 && <span aria-label={`${badges[badge]} waiting`}
                  className="absolute -top-1 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-semibold leading-[18px] text-center">{badges[badge] > 99 ? '99+' : badges[badge]}</span>}
              </span>
              {label}
            </>}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
