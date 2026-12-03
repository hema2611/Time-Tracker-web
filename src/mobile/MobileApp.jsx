import { useEffect, useState } from 'react'
import { Pause } from 'lucide-react'
import { api } from '../lib/api.js'
import Attendance, { Reminders } from '../pages/Attendance.jsx'
// The phone app: its own screens and bottom tabs, not the desktop pages made smaller.
// Home is the full-screen check-in. Screens not rebuilt for phones yet show the existing page in the app frame.
import { NavLink, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Home, Clock, CalendarOff, ListChecks, User, LogOut, Monitor } from 'lucide-react'
import { useAuth } from '../auth.jsx'
import { ThemeToggle } from '../lib/theme.jsx'
import { FingerprintSetting } from '../components/Fingerprint.jsx'
import MyAttendance from './MyAttendance.jsx'
import CheckIn from './CheckIn.jsx'
import LeavePermission from '../pages/LeavePermission.jsx'
import Tickets from '../pages/Tickets.jsx'
import TicketDetail from '../pages/TicketDetail.jsx'

const TABS = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/attendance', label: 'Attendance', icon: Clock },
  { to: '/leave', label: 'Leave', icon: CalendarOff },
  { to: '/tickets', label: 'Tasks', icon: ListChecks },
  { to: '/me', label: 'Me', icon: User },
]

// Existing desktop page inside the phone frame, until it gets its own phone screen.
const Framed = ({ children }) => <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))]">{children}</div>

function Me() {
  const { user, logout } = useAuth()
  const initial = (user.name || user.email || '?').trim()[0]?.toUpperCase()
  return (
    <div className="px-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="flex flex-col items-center text-center">
        <div className="w-20 h-20 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-3xl font-display">{initial}</div>
        <div className="mt-3 text-xl text-fg">{user.name}</div>
        <div className="text-sm text-fg-3">{user.email}</div>
      </div>
      <div className="mt-8 rounded-2xl border border-line bg-surface divide-y divide-line">
        <div className="flex items-center justify-between px-4 py-3.5"><span className="text-fg">Theme</span><ThemeToggle /></div>
        <div className="px-4 py-3.5"><span className="text-fg">Check-in reminders</span><Reminders /></div>
        <div className="px-4 py-3.5"><FingerprintSetting /></div>
        <div className="flex items-center gap-3 px-4 py-3.5 text-sm text-fg-2"><Monitor size={18} />Admin setup (employees, roles, rules) is on a computer.</div>
        <button type="button" onClick={logout} className="w-full flex items-center gap-3 px-4 py-3.5 text-off"><LogOut size={18} />Sign out</button>
      </div>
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
  const at = new Date(out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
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

export default function MobileApp() {
  const { user } = useAuth()
  const { pathname } = useLocation()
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
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Routes>
        </motion.main>
      </AnimatePresence>

      <nav aria-label="Main" className="fixed bottom-0 inset-x-0 z-30 flex border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `flex-1 h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${isActive ? 'text-violet-strong' : 'text-fg-3'}`}>
            {({ isActive }) => <>
              <span className="relative grid place-items-center w-14 h-7">
                {isActive && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-violet-tint" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
                <Icon size={20} className="relative" />
              </span>
              {label}
            </>}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
