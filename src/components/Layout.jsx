import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Users, Shield, FolderKanban, CalendarDays, PartyPopper, ChevronDown, ChevronLeft, Database, Sparkles, Clock, LogOut, Menu, X, CalendarOff, FolderGit2, Wallet, Briefcase, Ticket, Fingerprint, MonitorDown, Building2, Settings, ShieldCheck, ClipboardList, ListPlus, FlaskConical, Megaphone } from 'lucide-react'
import { Modal } from './ui.jsx'
import UpdateBanner from './UpdateBanner.jsx'
import NotificationBell from './NotificationBell.jsx'
import { FingerprintSetting } from './Fingerprint.jsx'
import { ProfileForm } from './ProfileForm.jsx'
import { useAuth } from '../auth.jsx'
import { ThemeToggle } from '../lib/theme.jsx'
import { api } from '../lib/api.js'

export const makeGroups = (user) => [
  {
    key: 'masters', label: 'Masters', icon: Database,
    items: [
      { to: '/employees', label: 'Employees', icon: Users, permission: 'employees' },
      { to: '/departments', label: 'Departments', icon: Building2, permission: 'departments' },
      { to: '/roles', label: 'Roles', icon: Shield, permission: 'roles' },
      { to: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects' },
      { to: '/project-repository', label: 'Project Repository', icon: FolderGit2, permission: 'project_repository' },
    ],
  },
  {
    key: 'company', label: 'Company', icon: Sparkles,
    items: [
      { to: '/holiday-calendar', label: 'Holiday Calendar', icon: CalendarDays, permission: 'holiday_calendar' },
      { to: '/events', label: 'Events', icon: PartyPopper, permission: 'events' },
      { to: '/announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements' },
    ],
  },
  {
    key: 'work', label: 'Work', icon: Clock, team: true,
    items: [
      { to: '/attendance', label: 'Attendance', icon: Clock, permission: 'attendance' },
      { to: '/leave', label: 'Leave & Permission', icon: CalendarOff, permission: 'leave' },
      { to: '/my-tasks', label: 'My Tasks', icon: Briefcase, permission: 'work_allotment', notAdmin: true, notQa: true },
      { to: '/testing-queue', label: 'Testing Queue', icon: FlaskConical, permission: 'work_allotment', qaOnly: true },
      { to: '/allot-work', label: 'Work Allotment', icon: ListPlus, permission: 'work_allotment', action: 'create' },
      { to: '/eod', label: 'EOD Reports', icon: ClipboardList, permission: 'work_allotment' },
      { to: '/tickets', label: 'Ticketing System', icon: Ticket, permission: 'tickets' },
      { to: '/reimbursements', label: 'Reimbursements', icon: Wallet, permission: 'reimbursements' },
    ],
  },
  {
    key: 'config', label: 'Configuration', icon: Settings,
    items: [
      { to: '/manage-roles', label: 'Manage Roles', icon: ShieldCheck, adminOnly: true },
    ],
  },
]

// ImagiNET Ventures logo (public/brand): Brand = full logo with the name; Mark = the W icon wherever a single icon is needed.
export const Brand = ({ compact = false }) => (
  <div className="flex flex-col items-start gap-1">
    <img src="/brand/imaginet-logo-clear.png" alt="ImagiNET Ventures" className={`brand-word self-start object-contain ${compact ? 'h-6 w-auto' : 'h-8 w-auto max-w-[200px]'}`} draggable="false" />
    <div className="text-[11px] uppercase tracking-[0.2em] text-fg-3 pl-0.5">Tracker</div>
  </div>
)

export const Mark = ({ size = 36 }) => (
  <img src="/brand/imaginet-mark.png" alt="ImagiNET" width={size} height={size} className="shrink-0 object-contain" draggable="false" />
)

// Label that appears beside an icon when the sidebar is collapsed.
const Tip = ({ children }) => (
  <span role="tooltip"
    className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 z-50 whitespace-nowrap rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-fg shadow-pop
      opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition duration-150">
    {children}
  </span>
)

const isTyping = el => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

export default function Layout() {
  const { pathname } = useLocation()
  const { user, logout } = useAuth()
  const client = user.role === 'client' // clients have no desktop agent
  const [fpOpen, setFpOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [permissions, setPermissions] = useState(null)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('nav.collapsed') === 'true')
  useEffect(() => { api('/permissions/me').then(setPermissions).catch(() => setPermissions({ modules: {} })) }, [user?.id])
  const groups = makeGroups(user)
    .map(g => ({ ...g, items: g.items.filter(i => (user.role !== 'client' || i.permission === 'tickets') && !(i.notAdmin && user.role === 'admin') && !(i.notQa && user.isQa) && (!i.qaOnly || user.isQa) && (i.adminOnly ? user.role === 'admin' : (i.always || permissions?.modules?.[i.permission]?.[i.action || 'view']))) }))
    .filter(g => g.items.length)

  // Which groups are expanded; remembered on this computer. Default: all open.
  const [open, setOpen] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nav.groups')) || { masters: true, company: true, work: true } } catch { return { masters: true, company: true, work: true } }
  })
  useEffect(() => { localStorage.setItem('nav.groups', JSON.stringify(open)) }, [open])
  useEffect(() => { localStorage.setItem('nav.collapsed', String(collapsed)) }, [collapsed])
  // Sidebar width for panels that fill the rest of the screen (full-screen drawer keeps the menu visible).
  useEffect(() => { document.documentElement.style.setProperty('--nav-w', collapsed ? '72px' : '230px') }, [collapsed])

  // Accordion: only the group that holds the current page stays open.
  useEffect(() => {
    const g = groups.find(g => g.items.some(i => pathname.startsWith(i.to)))
    if (g) setOpen({ [g.key]: true })
  }, [pathname])

  // Ctrl+B (⌘B on Mac) folds / unfolds the sidebar, except while typing.
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && !isTyping(document.activeElement)) {
        e.preventDefault()
        setCollapsed(c => !c)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'
  const initial = (user.name || user.email || '?').trim()[0]?.toUpperCase()

  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar (desktop) */}
      <aside aria-label="Main menu"
        className={`relative z-40 hidden md:flex flex-col shrink-0 sticky top-0 h-screen bg-surface border-r border-line transition-[width] duration-200 ease-out ${collapsed ? 'w-[72px]' : 'w-[230px]'}`}>

        {/* Edge toggle */}
        <button type="button" onClick={() => setCollapsed(c => !c)} aria-label={toggleLabel} aria-expanded={!collapsed} title={`${toggleLabel} (Ctrl+B)`}
          className="absolute -right-3 top-[26px] z-40 grid place-items-center w-6 h-6 rounded-full border border-line bg-surface text-fg-2 shadow-pop
            hover:text-fg hover:border-violet hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet transition">
          <ChevronLeft size={14} strokeWidth={2.5} className={`transition-transform duration-200 ${collapsed ? 'rotate-180' : ''}`} />
        </button>

        {/* Brand */}
        <div className={`h-[76px] shrink-0 flex items-center border-b border-line ${collapsed ? 'justify-center px-2' : 'px-5'}`}>
          {collapsed ? <Mark size={38} /> : <Brand />}
        </div>

        {/* Navigation */}
        <nav aria-label="Main" className={`flex-1 py-4 ${collapsed ? 'px-3 overflow-visible' : 'px-3 overflow-y-auto overflow-x-hidden'}`}>
          {permissions === null && (
            <div className="space-y-2" aria-hidden="true">
              {[0, 1, 2, 3].map(i => <div key={i} className={`h-9 rounded-lg bg-surface-2 animate-pulse ${collapsed ? 'w-11 mx-auto' : ''}`} />)}
            </div>
          )}

          {collapsed ? (
            // Collapsed: one icon per group; hovering (or focusing) it opens a flyout with the group's pages.
            <div className="flex flex-col items-center gap-2">
              {groups.map(g => {
                const active = g.items.some(i => pathname.startsWith(i.to))
                const GIcon = g.icon
                return (
                  <div key={g.key} className="group/fly relative">
                    <button type="button" aria-label={g.label} aria-haspopup="menu"
                      className={`grid place-items-center w-11 h-11 rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet
                        ${active ? 'bg-violet-tint text-violet-strong' : 'text-fg-2 hover:bg-surface-2 hover:text-fg group-hover/fly:bg-surface-2 group-hover/fly:text-fg'}`}>
                      <GIcon size={19} />
                    </button>
                    {/* pl-3 bridges the gap so the flyout stays open while the pointer moves into it */}
                    <div role="menu" aria-label={g.label}
                      className="absolute left-full top-0 pl-3 z-50 invisible opacity-0 -translate-x-1 transition duration-150
                        group-hover/fly:visible group-hover/fly:opacity-100 group-hover/fly:translate-x-0
                        group-focus-within/fly:visible group-focus-within/fly:opacity-100 group-focus-within/fly:translate-x-0">
                      <div className="min-w-[220px] rounded-xl border border-line bg-surface p-1.5 shadow-card">
                        <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">{g.label}</div>
                        {g.items.map(({ to, label, icon: Icon }) => (
                          <NavLink key={to} to={to} role="menuitem"
                            onClick={e => e.currentTarget.blur()}
                            className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium whitespace-nowrap transition
                              ${isActive ? 'bg-violet-tint text-violet-strong' : 'text-fg-2 hover:bg-surface-2 hover:text-fg'}`}>
                            <Icon size={16} className="shrink-0" />{label}
                          </NavLink>
                        ))}
                      </div>
                    </div>
                  </div>
                )
              })}
              {!client && <div className="group relative pt-2 mt-1 border-t border-line">
                <NavLink to="/download" aria-label="Desktop Agent"
                  className={({ isActive }) => `grid place-items-center w-11 h-11 rounded-xl transition ${isActive ? 'bg-violet-tint text-violet-strong' : 'text-fg-2 hover:bg-surface-2 hover:text-fg'}`}>
                  <MonitorDown size={19} />
                </NavLink>
                <Tip>Desktop Agent</Tip>
              </div>}
            </div>
          ) : (
            // Expanded: collapsible groups with labels.
            <div className="space-y-4">
              {groups.map(g => {
                const isOpen = !!open[g.key]
                const hasActive = g.items.some(i => pathname.startsWith(i.to))
                return (
                  <div key={g.key}>
                    <button type="button" onClick={() => setOpen(o => ({ ...o, [g.key]: !o[g.key] }))} aria-expanded={isOpen}
                      className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition hover:bg-surface-2 ${hasActive ? 'text-violet-strong' : 'text-fg-3 hover:text-fg-2'}`}>
                      <span className="flex-1 text-left">{g.label}</span>
                      <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${isOpen ? '' : '-rotate-90'}`} />
                    </button>
                    <div className={`grid transition-[grid-template-rows] duration-200 ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                      <div className="overflow-hidden">
                        <div className="space-y-1 pt-1.5">
                          {g.items.map(({ to, label, icon: Icon }) => (
                            <NavLink key={to} to={to}
                              className={({ isActive }) => `relative flex items-center gap-3 rounded-md px-3 py-2 text-[13px] whitespace-nowrap transition duration-200
                                ${isActive ? 'bg-violet-tint text-violet-strong before:absolute before:-left-3 before:top-2 before:bottom-2 before:w-[3px] before:rounded before:bg-violet' : 'text-fg-2 hover:bg-surface-2 hover:text-fg'}`}>
                              <Icon size={18} className="shrink-0" />
                              <span className="truncate">{label}</span>
                            </NavLink>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
              {/* Desktop Agent: on its own at the end, not inside a group. */}
              {!client && <div className="pt-3 border-t border-line">
                <NavLink to="/download"
                  className={({ isActive }) => `relative flex items-center gap-3 rounded-md px-3 py-2 text-[13px] whitespace-nowrap transition duration-200
                    ${isActive ? 'bg-violet-tint text-violet-strong before:absolute before:-left-3 before:top-2 before:bottom-2 before:w-[3px] before:rounded before:bg-violet' : 'text-fg-2 hover:bg-surface-2 hover:text-fg'}`}>
                  <MonitorDown size={18} className="shrink-0" />
                  <span className="truncate">Desktop Agent</span>
                </NavLink>
              </div>}
            </div>
          )}
        </nav>

        {/* User + actions */}
        <div className={`shrink-0 border-t border-line ${collapsed ? 'px-3 py-3 flex flex-col items-center gap-1' : 'px-3 py-3'}`}>
          {collapsed ? (<>
            <div className="group relative mb-1">
              <button type="button" onClick={() => setProfileOpen(true)} className="w-9 h-9 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-sm font-semibold" aria-label="My profile">{initial}</button>
              <Tip>My profile · {user.name}</Tip>
            </div>
            <div className="group relative"><NotificationBell /><Tip>Notifications</Tip></div>
            <div className="group relative"><ThemeToggle /><Tip>Switch theme</Tip></div>
            <div className="group relative">
              <button type="button" onClick={logout} aria-label="Sign out" className="p-2 rounded-lg text-fg-2 hover:bg-surface-2 hover:text-fg transition"><LogOut size={17} /></button>
              <Tip>Sign out</Tip>
            </div>
            <div className="group relative">
              <button type="button" onClick={() => setFpOpen(true)} aria-label="Fingerprint sign-in" className="p-2 rounded-lg text-fg-2 hover:bg-surface-2 hover:text-fg transition"><Fingerprint size={17} /></button>
              <Tip>Fingerprint sign-in</Tip>
            </div>
          </>) : (
            <div className="px-1.5 py-1">
              {/* Who is signed in: full name and email on their own row so nothing is cut off. */}
              <button type="button" onClick={() => setProfileOpen(true)} className="w-full text-left flex items-center gap-2.5 rounded-lg p-1 -m-1 hover:bg-violet-tint transition" title="My profile">
                <div className="w-9 h-9 shrink-0 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-sm font-semibold">{initial}</div>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-sm font-medium text-fg break-words">{user.name}</div>
                  <div className="text-xs text-fg-3 break-all">{user.email}</div>
                </div>
              </button>
              <div className="mt-2.5 flex items-center justify-between gap-1">
                <ThemeToggle />
                <NotificationBell />
                <button type="button" onClick={() => setFpOpen(true)} aria-label="Fingerprint sign-in" title="Fingerprint sign-in" className="p-1.5 rounded-md text-fg-2 hover:bg-violet-tint hover:text-fg transition"><Fingerprint size={16} strokeWidth={1.5} /></button>
                <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-fg-2 hover:bg-violet-tint hover:text-fg transition"><LogOut size={15} strokeWidth={1.5} />Sign out</button>
              </div>
            </div>
          )}
        </div>
      </aside>
      {profileOpen && <Modal title="My profile" onClose={() => setProfileOpen(false)} size="max-w-3xl"><ProfileForm onClose={() => setProfileOpen(false)} /></Modal>}
      {fpOpen && <Modal title="Fingerprint sign-in" onClose={() => setFpOpen(false)}><FingerprintSetting /></Modal>}

      {/* Phones: slim top bar + bottom tab bar (the 4 main pages) + "More" sheet with everything else. */}
      <header className="md:hidden sticky top-0 z-30 bg-surface/95 backdrop-blur border-b border-line px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <Brand compact />
          <div className="flex items-center gap-1"><NotificationBell /><ThemeToggle />
            <button type="button" onClick={() => setProfileOpen(true)} className="w-8 h-8 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-sm font-semibold" aria-label="My profile">{initial}</button>
          </div>
        </div>
      </header>
      <MobileTabs groups={groups} pathname={pathname} user={user} logout={logout} />

      <main className="flex-1 min-w-0 w-full px-4 md:px-8 pt-5 md:pt-7 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-7 fade-up">{!client && <UpdateBanner />}<Outlet /></main>
    </div>
  )
}

// Bottom tab bar on phones: the pages people open every day, thumb-reachable. Everything else is under More.
const TAB_ORDER = ['/attendance', '/leave', '/tickets', '/my-tasks', '/testing-queue', '/allot-work', '/reimbursements', '/employees']
function MobileTabs({ groups, pathname, user, logout }) {
  const client = user?.role === 'client'
  const [more, setMore] = useState(false)
  useEffect(() => { setMore(false) }, [pathname])
  const all = groups.flatMap(g => g.items)
  const tabs = TAB_ORDER.map(t => all.find(i => i.to === t)).filter(Boolean).slice(0, 4)
  const rest = groups.map(g => ({ ...g, items: g.items.filter(i => !tabs.includes(i)) })).filter(g => g.items.length)
  const short = { 'Leave & Permission': 'Leave', 'Ticketing System': 'Tickets', 'Work Allotment': 'Allot', 'My Tasks': 'Tasks', 'Reimbursements': 'Claims' }
  const moreActive = rest.some(g => g.items.some(i => pathname.startsWith(i.to)))
  const tab = 'flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] font-medium transition'
  return (
    <>
      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur border-t border-line flex pb-[env(safe-area-inset-bottom)]">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `${tab} ${isActive ? 'text-violet-strong' : 'text-fg-3'}`}>
            {({ isActive }) => <>
              <span className={`grid place-items-center w-12 h-7 rounded-full transition ${isActive ? 'bg-violet-tint' : ''}`}><Icon size={19} /></span>
              {short[label] || label}
            </>}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMore(m => !m)} aria-expanded={more} className={`${tab} ${more || moreActive ? 'text-violet-strong' : 'text-fg-3'}`}>
          <span className={`grid place-items-center w-12 h-7 rounded-full ${more || moreActive ? 'bg-violet-tint' : ''}`}>{more ? <X size={19} /> : <Menu size={19} />}</span>
          More
        </button>
      </nav>

      {more && <div className="md:hidden fixed inset-0 z-30 bg-black/50" onClick={() => setMore(false)} aria-hidden="true" />}
      <div role="dialog" aria-label="More pages" aria-hidden={!more}
        className={`md:hidden fixed inset-x-0 bottom-0 z-[35] rounded-t-2xl border-t border-line bg-surface shadow-pop pb-[calc(4.5rem+env(safe-area-inset-bottom))] max-h-[80vh] overflow-y-auto transition-transform duration-200 ease-out ${more ? 'translate-y-0' : 'translate-y-full pointer-events-none'}`}>
        <div className="mx-auto mt-2.5 mb-1 h-1 w-10 rounded-full bg-line" />
        <div className="px-4 py-3 flex items-center gap-3 border-b border-line">
          <div className="min-w-0 flex-1"><div className="text-sm font-medium text-fg truncate">{user.name}</div><div className="text-xs text-fg-3 truncate">{user.email}</div></div>
          <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm text-fg-2 hover:bg-violet-tint"><LogOut size={16} />Sign out</button>
        </div>
        {rest.map(g => (
          <div key={g.key} className="px-3 pt-3">
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">{g.label}</div>
            {g.items.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] ${isActive ? 'bg-violet-tint text-violet-strong' : 'text-fg'}`}>
                <Icon size={19} className="shrink-0 text-fg-2" />{label}
              </NavLink>
            ))}
          </div>
        ))}
        {!client && <div className="px-3 pt-3">
          <NavLink to="/download" className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] ${isActive ? 'bg-violet-tint text-violet-strong' : 'text-fg'}`}>
            <MonitorDown size={19} className="shrink-0 text-fg-2" />Desktop Agent
          </NavLink>
        </div>}
      </div>
    </>
  )
}
