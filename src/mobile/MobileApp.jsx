// The phone app: its own screens and bottom tabs, not the desktop pages made smaller.
// Home is the full-screen check-in. Screens not rebuilt for phones yet show the existing page in the app frame.
import { NavLink, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Home, Clock, CalendarOff, ListChecks, User, LogOut, Monitor } from 'lucide-react'
import { useAuth } from '../auth.jsx'
import { ThemeToggle } from '../lib/theme.jsx'
import CheckIn from './CheckIn.jsx'
import Attendance from '../pages/Attendance.jsx'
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
        <div className="flex items-center gap-3 px-4 py-3.5 text-sm text-fg-2"><Monitor size={18} />Admin setup (employees, roles, rules) is on a computer.</div>
        <button type="button" onClick={logout} className="w-full flex items-center gap-3 px-4 py-3.5 text-off"><LogOut size={18} />Sign out</button>
      </div>
    </div>
  )
}

export default function MobileApp() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const staff = user.role !== 'client'
  return (
    <div className="min-h-[100dvh] bg-bg">
      <AnimatePresence mode="wait">
        <motion.main key={pathname.split('/')[1]} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          className="pb-[calc(64px+env(safe-area-inset-bottom))]">
          <Routes location={pathname}>
            <Route path="/home" element={<CheckIn />} />
            {staff && <Route path="/attendance" element={<Framed><Attendance /></Framed>} />}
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
