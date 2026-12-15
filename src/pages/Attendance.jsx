import { Fragment, useEffect, useRef, useState } from 'react'
import { Pause, Monitor, Download, ShieldAlert, Sparkles, Puzzle, MapPin, Smartphone, LogIn, LogOut, Bell, BellOff, AlertTriangle } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { pushState, turnOnPush, sendTestPush } from '../lib/push.js'
import { useAuth } from '../auth.jsx'
import { useMyDays } from '../mobile/MyAttendance.jsx'
import MyDay from './MyDay.jsx'
import { Card, Pill, PageHeader, ViewTabs, Table, Button, Chip, StatusDot, Avatar, KpiCard, Drawer, ProgressRing, Skeleton, EmptyState, Modal, Dropdown, MonthPicker, DatePicker } from '../components/ui.jsx'
import AgentStatus, { AGENT_CODES } from '../components/AgentStatus.jsx'

// Attendance (DESIGN.md §8, design/tracker-light-prototype.html). Hours and breaks come from the desktop agent.
const KIND = {
  // Status colours (DESIGN.md §6): at desk ok, idle idle, break brk, offline off.
  work: { bar: 'bg-ok', tone: 'ok', label: 'At desk' },
  idle: { bar: 'bg-idle', tone: 'idle', label: 'Idle' },
  break: { bar: 'bg-brk', tone: 'brk', label: 'Break' },
  offline: { bar: 'bg-off', tone: 'off', label: 'Offline' },
  event: { bar: 'bg-violet', tone: 'none', label: 'Office event' }, // logged Fun Friday etc.: counted apart
  // Phone check-in before the PC came on (or after it went off, until phone check-out). Not work, not a break.
  checked_in: { bar: 'stripe-checkin', tone: 'none', label: 'Checked in, not at desk' },
}

const time = s => s ? new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }) : '–'
// Time away: breaks, idle and offline time.
const away = p => p.kind !== 'work'
const unpTitle = list => (list || []).map(u => `${u.label} ${hm(u.minutes)}${u.duringWorkMinutes ? ` (${hm(u.duringWorkMinutes)} while working)` : ''}`).join('\n')
// Check-in / check-out place, from whatever the agent could get (office network, Wi-Fi name, exact place).
const placeLine = p => !p ? '' : [p.place ? (p.label ? `${p.place} · ${p.label}` : p.place) : null, p.wifi ? `Wi-Fi ${p.wifi}` : null].filter(Boolean).join(' · ')
const MapLink = ({ p }) => p?.lat !== undefined
  ? <a className="underline" href={`https://www.google.com/maps?q=${p.lat},${p.lon}`} target="_blank" rel="noreferrer" title={`Accuracy about ${p.acc} m`}>map</a> : null
const Place = ({ p }) => (!p ? null : <span>{placeLine(p) || 'Location not available'}{p.lat !== undefined && <> · <MapLink p={p} /></>}</span>)
// The agent's pieces plus the phone check-in gaps on either side, for the timeline.
const withManual = d => {
  const m = d.manual, out = [...d.pieces]
  if (m?.in && m.beforeDeskMinutes > 0) {
    const end = d.firstIn || new Date(Date.parse(m.in.at) + m.beforeDeskMinutes * 60000).toISOString()
    out.unshift({ kind: 'checked_in', start: m.in.at, end })
  }
  if (m?.out && m.afterDeskMinutes > 0 && d.lastOut) out.push({ kind: 'checked_in', start: d.lastOut, end: m.out.at })
  return out
}
const hm = m => m == null ? '–' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
// Short "last seen" / "uninstalled" date for the agent device lines.
const fmtDev = s => new Date(s.replace(' ', 'T') + 'Z').toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })
// One physical computer can have several device records (one per sign-in). Collapse them to one row per
// machine (name + platform): keep every id to log them all out together, and show the latest version / last seen.
// lastSeen is a UTC 'YYYY-MM-DD HH:MM:SS' string, so a plain string compare gives the most recent.
function groupDevices(devices) {
  const m = new Map()
  for (const v of devices || []) {
    const k = `${v.name}\u0000${v.platform}`
    const g = m.get(k) || { name: v.name, platform: v.platform, ids: [], version: null, lastSeen: null, uninstalledAt: null, reservation: null }
    g.ids.push(v.id)
    if (v.lastSeen && (!g.lastSeen || v.lastSeen > g.lastSeen)) { g.lastSeen = v.lastSeen; g.version = v.version }
    if (v.uninstalledAt && (!g.uninstalledAt || v.uninstalledAt > g.uninstalledAt)) g.uninstalledAt = v.uninstalledAt
    if (v.reservation) g.reservation = v.reservation
    m.set(k, g)
  }
  return [...m.values()]
}

// One day as a 38px bar: segments by status colour, hover for details, "Last seen" marker, axis fitted to the day.
function DayBar({ pieces, lastSeen, gaps = [] }) {
  if (!pieces.length) return <div className="h-[38px] rounded-md bg-surface-2 grid place-items-center text-xs text-fg-3">No activity recorded</div>
  const H = 3600 * 1000
  const first = Date.parse(pieces[0].start), last = Date.parse(pieces[pieces.length - 1].end)
  // Whole hours around the worked time (at least 4 hours wide).
  let from = Math.floor(first / H) * H, to = Math.ceil(last / H) * H
  if (to - from < 4 * H) to = from + 4 * H
  const pct = t => ((t - from) / (to - from)) * 100
  const hours = []
  for (let t = from; t <= to; t += H) hours.push(t)
  const step = hours.length > 12 ? 2 : 1
  const seen = lastSeen && Date.parse(lastSeen)
  // A silent stretch already explained by a break or off-desk reason (e.g. lunch) is shown as that, not as "not tracked":
  // only the unexplained parts get the stripes.
  const explained = pieces.filter(p => p.kind === 'break' || (p.kind === 'work' && p.reason)).map(p => [Date.parse(p.start), Date.parse(p.end)])
  gaps = gaps.flatMap(g => {
    let parts = [[g.from, g.to]]
    for (const [a, b] of explained) parts = parts.flatMap(([x, y]) => b <= x || a >= y ? [[x, y]] : [[x, Math.min(a, y)], [Math.max(b, x), y]].filter(([u, v]) => v - u > 60000))
    return parts.map(([from, to]) => ({ ...g, from, to }))
  })
  return (
    <div>
      <div className="relative h-[38px] rounded-md bg-surface-2">
        <div className="absolute inset-0 rounded-md overflow-hidden">
          {pieces.map((p, i) => (
            <div key={i} className={`group absolute top-0 bottom-0 ${KIND[p.kind].bar}`}
              style={{ left: `${pct(Date.parse(p.start))}%`, width: `${Math.max(pct(Date.parse(p.end)) - pct(Date.parse(p.start)), 0.3)}%` }}
              title={`${KIND[p.kind].label}${p.reason ? ` (${p.reason})` : ''} · ${time(p.start)}–${time(p.end)}`} />
          ))}
          {/* Not tracked: the agent sent nothing (stopped, PC off without sleep…). Striped on top of whatever the day shows. */}
          {gaps.map((g, i) => (
            <div key={`g${i}`} className="absolute top-0 bottom-0 border-x border-off"
              style={{ left: `${pct(g.from)}%`, width: `${Math.max(pct(g.to) - pct(g.from), 0.3)}%`,
                background: 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--t-off) 55%, transparent) 0 4px, transparent 4px 9px)' }}
              title={`Not tracked (${g.cause}) · ${time(new Date(g.from).toISOString())}–${time(new Date(g.to).toISOString())}`} />
          ))}
        </div>
        {seen && seen >= from && seen <= to && (
          <div className="absolute -top-1.5 -bottom-1.5 w-0.5 bg-fg" style={{ left: `${pct(seen)}%` }}>
            <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[10px] text-fg-2 whitespace-nowrap">Last seen</span>
          </div>
        )}
      </div>
      <div className="relative h-5 mt-1.5 text-[11px] text-fg-3">
        {hours.map((t, i) => i % step === 0 && (
          <span key={t} className={`absolute whitespace-nowrap ${i === 0 ? '' : i === hours.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${pct(t)}%` }}>
            {new Date(t).toLocaleTimeString([], { hour: 'numeric', hour12: true })}
          </span>
        ))}
      </div>
      {/* Legend: only the colours that appear on this bar. */}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-2">
        {Object.keys(KIND).filter(k => pieces.some(p => p.kind === k)).map(k => (
          <span key={k} className="inline-flex items-center gap-1.5"><i className={`w-3 h-3 rounded-sm ${KIND[k].bar}`} />{KIND[k].label}</span>
        ))}
        {gaps.length > 0 && <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm border border-off" style={{ background: 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--t-off) 55%, transparent) 0 4px, transparent 4px 9px)' }} />Not tracked (agent silent)</span>}
      </div>
    </div>
  )
}

// The 8-hour working day as a thin gradient ring.
function DayRing({ d, size = 128 }) {
  const target = d.officeDayMinutes || 480
  return (
    <ProgressRing value={d.workMinutes / target} size={size}>
      <div className="font-display font-light text-2xl text-fg">{hm(d.workMinutes)}</div>
      <div className="text-[10px] uppercase tracking-[0.18em] text-fg-3">Worked</div>
    </ProgressRing>
  )
}

const EXT = { on: ['ok', 'Extension on'], off: ['late', 'Extension off'], other: ['risk', 'Unsupported browser'] }

// Where the day's time went: one proportional bar and short "● Label 1h 15m" chips. Zero values fade out.
function TimeSplit({ d }) {
  const parts = [
    { key: 'desk', label: 'At desk', min: d.workMinutes, bar: 'bg-ok',
      tip: 'Working at the computer' },
    { key: 'idle', label: 'Idle', min: d.idleMinutes, bar: 'bg-idle', tip: 'PC on, no activity', warn: d.idleMinutes > 60 },
    { key: 'break', label: 'Breaks', min: d.breakMinutes, bar: 'bg-brk', tip: 'Locked or away', warn: d.breakMinutes > 90 },
    { key: 'event', label: 'Event', min: d.eventMinutes || 0, bar: 'bg-violet', tip: 'Office event (Fun Friday, birthday…)' },
    { key: 'off', label: 'Offline', min: d.offlineMinutes, bar: 'bg-off', tip: 'Agent off or PC off during the day', warn: d.offlineMinutes > 0 },
  ]
  const total = parts.reduce((s, p) => s + p.min, 0)
  return (
    <div>
      <div className="flex h-3 rounded-full overflow-hidden bg-surface-2">
        {total > 0 && parts.filter(p => p.min > 0).map(p => (
          <div key={p.key} className={p.bar} style={{ width: `${(p.min / total) * 100}%` }} title={`${p.label} ${hm(p.min)}`} />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {parts.map(p => (
          <span key={p.key} title={p.tip} className={`inline-flex items-center gap-1.5 ${p.min ? 'text-fg' : 'text-fg-3 opacity-60'}`}>
            <span className={`w-2.5 h-2.5 rounded-full ${p.bar}`} />
            {p.label} <b className={`font-mono ${p.warn ? 'text-amber-700' : ''}`}>{hm(p.min)}</b>
          </span>
        ))}
      </div>
    </div>
  )
}

// What the working hours were spent on: Tickets + Tasks + No project = Working hours (the server counts
// timer time only inside worked time, so it never goes over). Expand a line to see each ticket / task.
const SPLIT_COLORS = { tickets: '#60A5FA', tasks: '#8C5FB1', none: 'rgba(148,163,184,.55)' }
function ProjectSplit({ d }) {
  const s = d.split
  const [open, setOpen] = useState(null)
  if (!s || !s.workMinutes) return null
  const rows = [
    { key: 'tickets', name: 'Tickets', minutes: s.ticketMinutes, items: s.tickets },
    { key: 'tasks', name: 'Tasks', minutes: s.taskMinutes, items: s.tasks },
    { key: 'none', name: 'No project selected', minutes: s.noProjectMinutes, items: [], muted: true },
  ]
  const total = s.workMinutes || 1
  return (
    <div className="mt-6">
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-xs uppercase tracking-wider text-fg-3">Working hours split</span>
        <span className="text-sm text-fg-2">Working hours <b className="font-mono text-fg">{hm(s.workMinutes)}</b></span>
      </div>
      <div className="flex h-3 rounded-full overflow-hidden bg-surface-2">
        {rows.filter(r => r.minutes > 0).map(r => (
          <div key={r.key} style={{ width: `${(r.minutes / total) * 100}%`, background: SPLIT_COLORS[r.key] }} title={`${r.name} ${hm(r.minutes)}`} />
        ))}
      </div>
      <div className="mt-2.5 space-y-1">
        {rows.map(r => (
          <div key={r.key}>
            <button type="button" disabled={!r.items.length} onClick={() => setOpen(o => o === r.key ? null : r.key)}
              className="w-full flex items-center gap-2 text-sm py-0.5 text-left disabled:cursor-default">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: SPLIT_COLORS[r.key] }} />
              <span className={`flex-1 truncate ${r.muted ? 'text-fg-3' : 'text-fg'}`}>{r.name}{r.items.length ? <span className="text-fg-3"> · {r.items.length}</span> : null}</span>
              <b className="font-mono text-fg">{hm(r.minutes)}</b>
            </button>
            {open === r.key && (
              <div className="ml-4.5 pl-3 border-l border-line space-y-1 my-1">
                {r.items.map((x, i) => (
                  <div key={i} className="flex items-center gap-2 text-[13px]">
                    <span className="flex-1 truncate text-fg-2" title={x.label}>{x.label}{x.project ? <span className="text-fg-3"> · {x.project}</span> : null}</span>
                    <span className="font-mono text-fg-2">{hm(x.minutes)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {s.noProjectMinutes > 0 && <p className="text-xs text-fg-3 mt-2">“No project selected” is working time with no ticket or task timer running.</p>}
    </div>
  )
}

export default function Attendance() {
  const { user } = useAuth()
  const [tab, setTab] = useState('day')
  const lead = user.role === 'admin' || user.role === 'tl'
  // The Day/Week/Month/… switch is rendered ONCE here as underline tabs, above every view's title,
  // so toggling never moves or remounts it — the per-view titles, filters and buttons swap below it.
  const items = MODES.map(([key, label]) => ({ key, label }))
  const switcher = <ViewTabs value={tab} onChange={setTab} items={items} />
  // Staff: their own attendance. Day = today's page; Week / Month / Custom = MyRange.
  if (!lead) {
    return <>{switcher}{tab === 'day' ? <DayView /> : <MyRange mode={tab} />}</>
  }
  // Leads and admins: the team Day view and the team Month report; Site rules are admin only.
  return <>{switcher}{tab === 'day' ? <DayView /> : <TeamRange key={tab} mode={tab} />}</>
}

// ---- Staff: My attendance for a week, a month or a custom range ----
const MODES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['custom', 'Custom']]

const MAX_RANGE = 92
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MOL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pd = s => new Date(`${s}T00:00:00`)
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d) }
const isWeekend = s => [0, 6].includes(pd(s).getDay())
const dayLabel = s => { const d = pd(s); return `${WD[d.getDay()]}, ${d.getDate()} ${MO[d.getMonth()]}` }
const short = m => (m < 60 ? `${m}m` : hm(m))
function rangeOf(mode, anchor, custom) {
  if (mode === 'custom') return [custom.from, custom.to]
  if (mode === 'week') { const mon = addD(anchor, -((pd(anchor).getDay() + 6) % 7)); return [mon, addD(mon, 6)] }
  const d = pd(anchor); return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))]
}
function rangeTitle(mode, from, to) {
  const a = pd(from), b = pd(to)
  if (mode === 'month') return `${MOL[a.getMonth()]} ${a.getFullYear()}`
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()} – ${b.getDate()} ${MO[b.getMonth()]} ${b.getFullYear()}`
  return `${a.getDate()} ${MO[a.getMonth()]}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ''} – ${b.getDate()} ${MO[b.getMonth()]} ${b.getFullYear()}`
}

function MyRange({ mode }) {
  const [today, setToday] = useState(() => ymd(new Date()))
  const [anchor, setAnchor] = useState(() => ymd(new Date()))
  const [custom, setCustom] = useState(() => ({ from: addD(ymd(new Date()), -13), to: ymd(new Date()) }))
  const [data, setData] = useState(null)
  const [holidays, setHolidays] = useState({})
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [sel, setSel] = useState(null)
  const [open, setOpen] = useState(null) // date shown in the drawer
  const [day, setDay] = useState(null)
  const [from, to] = rangeOf(mode, anchor, custom)
  const end = to > today ? today : to

  useEffect(() => {
    setErr(''); setLoading(true)
    api(`/attendance/month?from=${from}&to=${end}`)
      .then(d => { setData(d); if (d.today) setToday(d.today) })
      .catch(e => setErr(e.message)).finally(() => setLoading(false))
  }, [from, end])
  useEffect(() => { // holidays of the years on screen, so they are not counted as "no record"
    const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])]
    Promise.all(years.map(y => api(`/holidays?year=${y}`).catch(() => ({ holidays: [] }))))
      .then(list => setHolidays(Object.fromEntries(list.flatMap(x => x.holidays || []).map(h => [String(h.holiday_date).slice(0, 10), h.name]))))
  }, [from.slice(0, 4), to.slice(0, 4)])
  useEffect(() => {
    if (!open) return
    setDay(null)
    api(`/attendance/day?date=${open}`).then(setDay).catch(e => { toast.error(e.message); setOpen(null) })
  }, [open])

  const dates = []
  for (let s = from; s <= to && dates.length < 400; s = addD(s, 1)) dates.push(s)
  const byDate = Object.fromEntries((data?.rows || []).map(r => [r.date, r]))
  const noRec = s => !byDate[s] && !isWeekend(s) && !holidays[s] && s < today
  const worked = dates.filter(s => byDate[s])
  const sum = k => worked.reduce((a, s) => a + (byDate[s][k] || 0), 0)
  const T = { n: worked.length, work: sum('workMinutes'), brk: sum('breakMinutes'), idle: sum('idleMinutes'), off: sum('offlineMinutes'),
    review: worked.filter(s => byDate[s].checks > 0).length, nr: dates.filter(noRec).length }
  const workdays = dates.filter(s => !isWeekend(s) && !holidays[s] && s <= today).length
  const current = sel && dates.includes(sel) ? sel : (worked[worked.length - 1] || dates.filter(s => s <= today).pop() || dates[0])

  const step = n => mode === 'week' ? setAnchor(a => addD(a, 7 * n))
    : setAnchor(a => { const d = pd(a); return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)) })
  const setRange = (k, v) => setCustom(c => {
    let { from: a, to: b } = { ...c, [k]: v }
    if (b > today) b = today
    if (a > b) [a, b] = [b, a]
    if ((pd(b) - pd(a)) / 864e5 + 1 > MAX_RANGE) { toast.error(`Pick up to ${MAX_RANGE} days (about 3 months).`); b = addD(a, MAX_RANGE - 1) }
    return { from: a, to: b }
  })
  const title = rangeTitle(mode, from, to)
  const unit = mode === 'custom' ? 'range' : mode
  const jump = () => setSel(dates.find(noRec))

  return (
    <>
      <PageHeader title="My attendance" sub={`${mode === 'week' ? 'Week of ' : ''}${title}${mode === 'custom' ? ` · ${dates.length} days` : ''}`}
        actions={<>
          {mode === 'custom'
            ? <div className="flex items-center gap-2">
                <DatePicker value={custom.from} onChange={v => v && setRange('from', v)} maxYear={Number(today.slice(0, 4))} className="w-40" />
                <span className="text-fg-3">→</span>
                <DatePicker value={custom.to} onChange={v => v && setRange('to', v)} maxYear={Number(today.slice(0, 4))} className="w-40" />
              </div>
            : <div className="flex items-center rounded-md border border-line bg-surface p-1">
                <button onClick={() => step(-1)} className="px-2.5 py-1 rounded text-fg-2 hover:bg-violet-tint" aria-label={`Previous ${mode}`}>‹</button>
                <b className="px-2 min-w-[150px] text-center text-sm font-medium text-fg">{title}</b>
                <button onClick={() => step(1)} disabled={to >= today} className="px-2.5 py-1 rounded text-fg-2 hover:bg-violet-tint disabled:opacity-35 disabled:hover:bg-transparent" aria-label={`Next ${mode}`}>›</button>
              </div>}
          <a href={`/api/attendance/month?from=${from}&to=${end}&format=xlsx`} download
            className="border border-line bg-surface text-fg-2 hover:text-fg rounded-md px-3.5 py-2 text-sm inline-flex items-center gap-1.5"><Download size={15} />Excel</a>
        </>} />
      {err && <p className="text-off mb-4" role="alert">{err}</p>}

      {loading && !data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading your attendance">
          <Skeleton className="h-[188px] rounded-lg" /><Skeleton className="h-[300px] rounded-lg" /><Skeleton className="h-40 rounded-lg" />
        </div>
      ) : (
        <div className={`space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <Card className="p-7 flex flex-wrap items-center gap-8">
            <ProgressRing value={workdays ? Math.min(100, (T.n / workdays) * 100) : 0} size={148} stroke={8}>
              <div className="text-center"><div className="font-mono font-light text-[24px] text-fg">{hm(T.work)}</div><div className="micro mt-0.5">Worked</div></div>
            </ProgressRing>
            <div className="flex-1 min-w-[240px]">
              <h2 className="font-display font-light text-[26px] text-fg">{T.n} day{T.n === 1 ? '' : 's'} worked{mode === 'week' ? ' this week' : mode === 'custom' ? ' in this range' : ''}</h2>
              <p className="text-fg-2 mt-1.5 mb-3">{T.n ? <><b className="text-fg font-medium">{hm(Math.round(T.work / T.n))}</b> average per worked day</> : `Nothing recorded in this ${unit} yet.`}</p>
              <div className="flex flex-wrap gap-2">
                {T.nr > 0 && <button onClick={jump} className="rounded-full bg-idle/15 text-idle font-medium px-3 py-1 text-xs hover:bg-idle/25">{T.nr} day{T.nr > 1 ? 's' : ''} with no record</button>}
                {!T.nr && T.n > 0 && <span className="rounded-full bg-surface-2 text-fg-2 px-3 py-1 text-xs">All days look good</span>}
              </div>
            </div>
            <div className="flex flex-wrap">
              {[['At desk', T.work, 'bg-ok'], ['Breaks', T.brk, 'bg-brk'], ['Idle', T.idle, 'bg-idle'], ['Offline', T.off, 'bg-off']].map(([l, v, c], i) => (
                <div key={l} className={`px-6 py-0.5 ${i ? 'border-l border-line' : ''}`}>
                  <span className="micro inline-flex items-center gap-2"><i className={`w-[7px] h-[7px] rounded-full ${c}`} />{l}</span>
                  <b className="block font-mono font-light text-[22px] text-fg mt-2">{hm(v)}</b>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-7">
            <div className="micro">Hours worked</div>
            <h3 className="font-display font-light text-[24px] text-fg">{mode === 'week' ? 'This week, day by day' : mode === 'custom' ? 'Your range, day by day' : 'Overview'}</h3>
            <HoursChart dates={dates} byDate={byDate} noRec={noRec} sel={current} onPick={setSel} />
            <div className="flex gap-5 mt-3.5 text-[11px] text-fg-3">
              <span className="inline-flex items-center gap-2"><i className="w-2 h-2 rounded-full border-[1.5px] border-idle" />No record</span>
            </div>
            {current && (
              <div className="flex justify-between items-center mt-3.5 pt-3 border-t border-line text-sm">
                <span className="text-violet-strong">{dayLabel(current)}</span>
                <span>
                  <b className="font-mono font-medium text-fg">{byDate[current] ? hm(byDate[current].workMinutes) : isWeekend(current) ? 'Weekend' : holidays[current] || (current > today ? 'Upcoming' : noRec(current) ? 'No record' : 'Not started')}</b>
                  {(byDate[current] || noRec(current)) && <button onClick={() => setOpen(current)} className="ml-3 text-xs font-medium text-violet hover:underline">View day →</button>}
                </span>
              </div>
            )}
          </Card>

          <Card className="p-0 overflow-hidden">
            <div className="flex justify-between items-center px-7 py-4">
              <h3 className="font-display font-light text-[18px] text-fg">Daily log</h3>
              <span className="text-xs text-fg-3">{T.n} day{T.n === 1 ? '' : 's'} worked{T.nr ? ` · ${T.nr} no record` : ''}</span>
            </div>
            <DailyLog dates={dates.filter(s => byDate[s] || noRec(s)).reverse()} byDate={byDate} onOpen={setOpen} unit={unit} />
          </Card>
        </div>
      )}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? dayLabel(open) : ''}
        sub={open && byDate[open] ? `${byDate[open].login || '–'} → ${byDate[open].logout || '–'}` : open && noRec(open) ? 'No attendance recorded' : ''}>
        {open && !byDate[open] && noRec(open)
          ? <div className="rounded-lg border border-dashed border-idle/60 p-5 text-fg-2">The agent didn’t record any time on this working day. If you were on leave, apply for it from Leave &amp; Permission.
              <div className="mt-3"><a href="/leave" className="grad-brand text-white font-medium rounded-md px-4 py-2 inline-block text-sm">Apply leave</a></div></div>
          : !day ? <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
          : <DayDetail data={day} lead={false} isToday={open === today} onChanged={() => api(`/attendance/day?date=${open}`).then(setDay)} />}
      </Drawer>
    </>
  )
}

// One slot per day; a smooth curve joins the days that have a record.
function HoursChart({ dates, byDate, noRec, sel, onPick }) {
  const N = dates.length
  const pts = dates.map((s, i) => byDate[s] && [i, byDate[s].workMinutes]).filter(Boolean)
  const max = Math.max(600, ...pts.map(p => p[1] + 60))
  const xy = ([i, m]) => [((i + 0.5) / N) * 100, (1 - m / max) * 100]
  const P = pts.map(xy)
  let path = ''
  if (P.length) {
    path = `M${P[0][0]} ${P[0][1]}`
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], e = P[i + 2] || c
      path += ` C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c[0]} ${c[1]}`
    }
  }
  const si = dates.indexOf(sel), sr = byDate[sel], mk = sr && xy([si, sr.workMinutes])
  const few = N <= 7, every = Math.max(1, Math.ceil(N / 8))
  return (
    <>
      <div className="relative h-[220px] mt-8 flex">
        {dates.map(s => (
          <button key={s} onClick={() => onPick(s)} onMouseEnter={() => onPick(s)} title={dayLabel(s)} aria-label={dayLabel(s)}
            className={`flex-1 relative flex justify-center transition ${few ? 'rounded-xl' : 'rounded-full'} ${s === sel ? 'bg-violet-tint' : 'hover:bg-violet/5'}`}>
            <span className={`${few ? 'w-2.5' : 'w-1.5'} h-full rounded-full ${s === sel ? 'bg-violet/20' : 'bg-surface-2'}`} />
            {noRec(s) && <i className="absolute bottom-0 left-1/2 -ml-1 w-2 h-2 rounded-full border-[1.5px] border-idle bg-bg" />}
          </button>
        ))}
        {P.length > 0 && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="hrsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-violet)" stopOpacity=".26" /><stop offset="1" stopColor="var(--color-violet)" stopOpacity="0" /></linearGradient></defs>
            {P.length > 1 && <path d={`${path} L${P[P.length - 1][0]} 100 L${P[0][0]} 100Z`} fill="url(#hrsFill)" />}
            <path d={path} fill="none" stroke="var(--color-violet)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {mk && <>
          <span className="absolute w-4 h-4 rounded-full border-[3px] border-violet bg-surface -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all" style={{ left: `${mk[0]}%`, top: `${mk[1]}%` }} />
          <span className="absolute -translate-x-1/2 -translate-y-[calc(100%+16px)] bg-surface border border-line shadow-card rounded-lg px-3 py-1 text-[13px] font-medium text-fg pointer-events-none whitespace-nowrap transition-all" style={{ left: `${mk[0]}%`, top: `${mk[1]}%` }}>{short(sr.workMinutes)}</span>
        </>}
      </div>
      <div className="flex mt-2.5">
        {dates.map((s, i) => { const d = pd(s); return (
          <span key={s} className="flex-1 text-center text-[10px] text-fg-3 whitespace-nowrap">
            {few ? <>{WD[d.getDay()]}<b className="block text-xs font-medium text-fg-2">{d.getDate()}</b></>
              : N > 7 && N <= 31 && d.getDate() === 1 && i === 0 ? 1
              : N <= 31 && dates[0].slice(8) === '01' ? ([1, 5, 10, 15, 20, 25, 30].includes(d.getDate()) ? d.getDate() : '')
              : (i % every === 0 || i === N - 1) ? `${d.getDate()} ${MO[d.getMonth()]}` : ''}
          </span>) })}
      </div>
    </>
  )
}

function DailyLog({ dates, byDate, onOpen, unit }) {
  if (!dates.length) return <div className="px-7 py-6 border-t border-line text-fg-3 text-sm">Nothing recorded in this {unit} yet.</div>
  const cols = 'grid grid-cols-2 lg:grid-cols-[1.1fr_1.5fr_.8fr_1.7fr_1fr] gap-x-[18px] gap-y-2 items-center px-7'
  return (
    <div>
      <div className={`${cols} hidden lg:grid py-2.5 border-t border-line micro`}><span>Date</span><span>In – out</span><span>Worked</span><span>Split</span><span /></div>
      {dates.map(s => { const r = byDate[s]; return (
        <button key={s} onClick={() => onOpen(s)} className={`${cols} w-full text-left py-3 border-t border-line text-sm hover:bg-surface-2`}>
          <span className="text-fg">{dayLabel(s)}</span>
          {r ? <>
            <span className="font-mono text-xs text-fg-2">{r.login || '–'} – {r.logout || '–'}</span>
            <span className="font-mono text-fg">{hm(r.workMinutes)}</span>
            <span className="flex h-1.5 rounded-full overflow-hidden gap-0.5 bg-surface-2">
              {[['workMinutes', 'bg-ok'], ['breakMinutes', 'bg-brk'], ['idleMinutes', 'bg-idle'], ['offlineMinutes', 'bg-off']].map(([k, c]) => r[k] > 0 && <i key={k} className={`block h-full ${c}`} style={{ flex: r[k] }} />)}
            </span>
            <span />
          </> : <>
            <span className="text-idle text-xs">No attendance recorded</span><span className="font-mono text-fg-3">—</span><span className="h-1.5 rounded-full bg-surface-2" />
            <span><span className="rounded-full bg-idle/15 text-idle font-medium px-2.5 py-0.5 text-xs">No record</span></span>
          </>}
        </button>) })}
    </div>
  )
}

// Month: totals per person and one row per day worked; downloadable as Excel.
// Leads and admins: everyone's attendance for a week, a month or a custom range (design/admin-team-month-prototype.html).
function TeamRange({ mode }) {
  const [today, setToday] = useState(() => ymd(new Date()))
  const [anchor, setAnchor] = useState(() => ymd(new Date()))
  const [custom, setCustom] = useState(() => ({ from: addD(ymd(new Date()), -13), to: ymd(new Date()) }))
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [only, setOnly] = useState('all') // all | review
  const [sort, setSort] = useState('work')
  const [open, setOpen] = useState(null) // person in the drawer
  const [sel, setSel] = useState(null) // day picked on the chart
  const [dayOf, setDayOf] = useState(null) // { date, data } the drawer drills into
  const { user } = useAuth()
  const openDay = date => { setDayOf({ date }); api(`/attendance/day?userId=${open}&date=${date}`).then(d => setDayOf({ date, data: d })).catch(e => { toast.error(e.message); setDayOf(null) }) }
  const [from, to] = rangeOf(mode, anchor, custom)
  const end = to > today ? today : to
  useEffect(() => {
    setErr(''); setLoading(true)
    api(`/attendance/month?from=${from}&to=${end}`)
      .then(d => { setData(d); if (d.today) setToday(d.today) })
      .catch(e => setErr(e.message)).finally(() => setLoading(false))
  }, [from, end])

  const step = n => mode === 'week' ? setAnchor(a => addD(a, 7 * n))
    : setAnchor(a => { const d = pd(a); return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)) })
  const setRange = (k, v) => setCustom(c => {
    let { from: a, to: b } = { ...c, [k]: v }
    if (b > today) b = today
    if (a > b) [a, b] = [b, a]
    if ((pd(b) - pd(a)) / 864e5 + 1 > MAX_RANGE) { toast.error(`Pick up to ${MAX_RANGE} days (about 3 months).`); b = addD(a, MAX_RANGE - 1) }
    return { from: a, to: b }
  })
  const title = rangeTitle(mode, from, to)
  const workdays = (() => { let n = 0; for (let s = from; s <= end; s = addD(s, 1)) if (!isWeekend(s)) n++; return n })()

  const rows = data?.rows || []
  const dates = []
  for (let s = from; s <= to && dates.length < 400; s = addD(s, 1)) dates.push(s)
  const teamDay = {} // date -> team total, for the chart
  for (const r of rows) { const t = teamDay[r.date] ||= { workMinutes: 0, people: 0 }; t.workMinutes += r.workMinutes; if (r.workMinutes > 0) t.people++ }
  const pickDay = sel && dates.includes(sel) ? sel : (dates.filter(s => teamDay[s]).pop() || dates[0])
  const review = id => rows.filter(r => r.userId === id && r.checks > 0).length
  const people = (data?.people || []).map(p => ({ ...p, review: review(p.userId) }))
  const on = people.filter(p => p.daysWorked > 0), off = people.filter(p => !p.daysWorked)
  const teamWork = on.reduce((a, p) => a + p.workMinutes, 0), teamDays = on.reduce((a, p) => a + p.daysWorked, 0)
  const toReview = on.reduce((a, p) => a + p.review, 0)
  const match = p => p.name.toLowerCase().includes(q.toLowerCase())
  const key = { name: p => p.name, days: p => -p.daysWorked, work: p => -p.workMinutes, avg: p => -(p.workMinutes / p.daysWorked) }[sort]
  const list = on.filter(p => match(p) && (only === 'all' || p.review)).sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
  const person = open && people.find(p => p.userId === open)
  const cols = 'grid grid-cols-[2fr_.7fr_1fr_2fr_.9fr_1fr_16px] gap-4 items-center px-6'
  const Head = ({ k, children }) => <button onClick={() => setSort(k)} className={`text-left uppercase hover:text-fg ${sort === k ? 'text-fg' : ''}`}>{children}</button>

  return (
    <>
      <PageHeader title="Attendance" sub={`Team ${mode === 'custom' ? 'report' : `${mode} report`} · ${mode === 'week' ? 'Week of ' : ''}${title}`}
        actions={<>
          {mode === 'custom'
            ? <div className="flex items-center gap-2">
                <DatePicker value={custom.from} onChange={v => v && setRange('from', v)} maxYear={Number(today.slice(0, 4))} className="w-40" />
                <span className="text-fg-3">→</span>
                <DatePicker value={custom.to} onChange={v => v && setRange('to', v)} maxYear={Number(today.slice(0, 4))} className="w-40" />
              </div>
            : <div className="flex items-center rounded-md border border-line bg-surface p-1">
                <button onClick={() => step(-1)} className="px-2.5 py-1 rounded text-fg-2 hover:bg-violet-tint" aria-label={`Previous ${mode}`}>‹</button>
                <b className="px-2 min-w-[150px] text-center text-sm font-medium text-fg">{title}</b>
                <button onClick={() => step(1)} disabled={to >= today} className="px-2.5 py-1 rounded text-fg-2 hover:bg-violet-tint disabled:opacity-35 disabled:hover:bg-transparent" aria-label={`Next ${mode}`}>›</button>
              </div>}
          <a href={`/api/attendance/month?from=${from}&to=${end}&format=xlsx`} download
            className="border border-line bg-surface text-fg-2 hover:text-fg rounded-md px-3.5 py-2 text-sm inline-flex items-center gap-1.5"><Download size={15} />Excel</a>
        </>} />
      {err && <p className="text-off mb-4" role="alert">{err}</p>}
      {loading && !data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading team attendance"><Skeleton className="h-28 rounded-lg" /><Skeleton className="h-80 rounded-lg" /></div>
      ) : data && !people.length ? (
        <Card><EmptyState text="No one is tracked yet. Only tracked staff have attendance." /></Card>
      ) : data && (<>
        <Card className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-line">
          {[['Team hours', hm(teamWork), `${on.length} of ${people.length} people recorded time`],
            ['Average per day', teamDays ? hm(Math.round(teamWork / teamDays)) : '–', 'per person, per worked day'],
            ['Days to review', toReview, 'idle or offline needing a reason'],
            ['Not tracked', off.length, `no attendance in this ${mode === 'custom' ? 'range' : mode}`]].map(([l, v, n]) => (
            <div key={l} className="px-6 py-5"><div className="micro">{l}</div><div className="font-mono font-extralight tabular-nums text-[30px] text-fg mt-1">{v}</div><div className="text-xs text-fg-3">{n}</div></div>))}
        </Card>

        <Card className="mt-5 px-6 py-5">
          <div className="micro">Team hours worked</div>
          <h3 className="font-display font-light text-[24px] text-fg">{mode === 'month' ? 'Overview' : 'Day by day'}</h3>
          <HoursChart dates={dates} byDate={teamDay} noRec={() => false} sel={pickDay} onPick={setSel} />
          {pickDay && <div className="flex justify-between items-center mt-3.5 pt-3 border-t border-line text-sm">
            <span className="text-violet-strong">{dayLabel(pickDay)}</span>
            <span>{teamDay[pickDay] ? <><b className="font-mono font-medium">{hm(teamDay[pickDay].workMinutes)}</b><span className="text-fg-3"> · {teamDay[pickDay].people} {teamDay[pickDay].people === 1 ? 'person' : 'people'}</span></> : <span className="text-fg-3">{isWeekend(pickDay) ? 'Weekend' : pickDay > today ? 'Upcoming' : 'No one recorded time'}</span>}</span>
          </div>}
        </Card>

        <Card className="mt-5">
          <div className="flex items-center justify-between gap-3 flex-wrap px-6 py-4">
            <h3 className="font-display text-[17px]">Everyone</h3>
            <div className="flex items-center gap-2 flex-wrap">
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search people" aria-label="Search people"
                className="bg-surface-2 rounded-md px-3 py-2 text-sm text-fg placeholder:text-fg-3 outline-none focus:ring-4 focus:ring-violet/20 w-56" />
              <div className="flex rounded-md border border-line bg-surface p-0.5">
                {[['all', 'All'], ['review', `To review${toReview ? ` · ${toReview}` : ''}`]].map(([k, l]) => (
                  <button key={k} onClick={() => setOnly(k)} className={`px-3 py-1 rounded text-sm ${only === k ? 'bg-violet-tint text-violet-strong font-medium' : 'text-fg-2'}`}>{l}</button>))}
              </div>
            </div>
          </div>
          <div className={`${cols} py-2.5 border-t border-line micro`}>
            <Head k="name">Name</Head><Head k="days">Days</Head><Head k="work">Worked</Head><span>Split</span><Head k="avg">Avg / day</Head><span>Flags</span><span />
          </div>
          {list.map(p => (
            <button key={p.userId} onClick={() => setOpen(p.userId)} className={`${cols} w-full text-left py-3 border-t border-line text-sm hover:bg-surface-2`}>
              <span className="flex items-center gap-3 min-w-0"><Avatar name={p.name} size={34} /><span className="min-w-0"><span className="block truncate text-fg">{p.name}</span><span className="block text-[11px] text-fg-3 capitalize">{p.role}</span></span></span>
              <span className="font-mono tabular-nums">{p.daysWorked}<span className="text-fg-3">/{workdays}</span></span>
              <span className="font-mono tabular-nums">{hm(p.workMinutes)}</span>
              <SplitBar p={p} />
              <span className="font-mono tabular-nums">{hm(Math.round(p.workMinutes / p.daysWorked))}</span>
              <span>{p.review > 0 && <Chip tone="warn">{p.review} to review</Chip>}</span>
              <span className="text-fg-3">›</span>
            </button>))}
          {!list.length && <p className="px-6 py-4 border-t border-line text-sm text-fg-3">{on.length ? 'No one matches.' : 'No activity recorded yet.'}</p>}
          {off.filter(match).length > 0 && only === 'all' && <p className="px-6 py-3.5 border-t border-line text-xs text-fg-3">
            <b className="text-fg-2 font-medium">{off.filter(match).length} with no attendance:</b> {off.filter(match).map(p => p.name).join(', ')}</p>}
        </Card>
        <div className="flex gap-4 mt-3 text-[11px] text-fg-3">{[['bg-ok', 'At desk'], ['bg-brk', 'Breaks'], ['bg-idle', 'Idle'], ['bg-off', 'Offline']].map(([c, l]) => <span key={l} className="inline-flex items-center gap-1.5"><i className={`w-2 h-2 rounded-full ${c}`} />{l}</span>)}</div>
      </>)}

      <Drawer open={!!person} onClose={() => { setOpen(null); setDayOf(null) }} title={person?.name} sub={person && `${person.role} · ${mode === 'week' ? 'Week of ' : ''}${title}`}>
        {person && dayOf ? <>
          <button onClick={() => setDayOf(null)} className="text-sm text-violet hover:underline mb-3">‹ All days</button>
          <div className="font-display text-xl mb-3">{dayLabel(dayOf.date)}</div>
          {dayOf.data ? <DayDetail data={dayOf.data} lead admin={user.role === 'admin'} isToday={dayOf.date === today} onChanged={() => openDay(dayOf.date)} /> : <Skeleton className="h-60 rounded-lg" />}
        </> : person && <>
          <div className="grid grid-cols-2 gap-2.5">
            {[['At desk', person.workMinutes, 'bg-ok'], ['Breaks', person.breakMinutes, 'bg-brk'], ['Idle', person.idleMinutes, 'bg-idle'], ['Offline', person.offlineMinutes, 'bg-off']].map(([l, m, c]) => (
              <div key={l} className="bg-surface-2 rounded-lg px-3.5 py-3"><div className="micro flex items-center gap-1.5"><i className={`w-2 h-2 rounded-full ${c}`} />{l}</div><div className="font-mono font-light tabular-nums text-[22px] text-fg">{hm(m)}</div></div>))}
          </div>
          <div className="micro mt-6 mb-1">Days</div>
          {rows.filter(r => r.userId === person.userId).map(r => (
            <button key={r.date} onClick={() => openDay(r.date)} className="w-full text-left grid grid-cols-[1.1fr_1.5fr_.8fr_auto_12px] gap-3 items-center py-2.5 px-1 border-t border-line text-sm hover:bg-surface-2">
              <span>{dayLabel(r.date)}</span>
              <span className="font-mono text-xs text-fg-2 tabular-nums">{r.login || '–'} – {r.logout || '–'}</span>
              <span className="font-mono tabular-nums">{hm(r.workMinutes)}</span>
              <span>{r.checks > 0 && <Chip tone="warn">{r.checks} to review</Chip>}</span>
              <span className="text-fg-3">›</span>
            </button>))}
        </>}
      </Drawer>
    </>
  )
}

const SplitBar = ({ p }) => (
  <span className="flex h-1.5 rounded-full overflow-hidden gap-0.5 bg-surface-2">
    {[['workMinutes', 'bg-ok'], ['breakMinutes', 'bg-brk'], ['idleMinutes', 'bg-idle'], ['offlineMinutes', 'bg-off']].map(([k, c]) => p[k] > 0 && <i key={k} className={c} style={{ flex: p[k] }} />)}
  </span>
)

// Unproductive sites/apps on this day (from the agent + browser extension). Shown, not taken off working hours.
const HOW = { active: 'in front', playing: 'video playing', visible: 'on screen' }
function Unproductive({ d }) {
  if (!d.unproductive?.length) return null
  return (
    <div className="mt-4 rounded-xl border border-line bg-red-50 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium text-fg">Unproductive sites and apps · {hm(d.unproductiveMinutes)}</div>
        <div className="text-xs text-fg-3">Shown for review; not taken off working time</div>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {d.unproductive.map(u => (
          <li key={u.label} className="flex flex-wrap justify-between gap-2 py-1.5 text-sm">
            <span><span className="inline-block w-2.5 h-2.5 rounded-full mr-2 bg-off" />{u.label}
              <span className="ml-2 text-xs text-fg-3">{u.how.map(h => HOW[h] || h).join(', ')}</span></span>
            <span className="tabular-nums text-fg-2">{hm(u.minutes)}{u.duringWorkMinutes ? <span className="text-xs text-fg-3"> · {hm(u.duringWorkMinutes)} while counted as work</span> : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Admin: the company list of unproductive / productive sites and apps.
function RulesView() {
  const [rules, setRules] = useState(null)
  const [f, setF] = useState({ kind: 'site', pattern: '', label: '', rating: 'unproductive' })
  const [err, setErr] = useState('')
  const load = () => api('/site-rules').then(d => setRules(d.rules)).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  const add = async e => {
    e.preventDefault(); setErr('')
    try { await api('/site-rules', { method: 'POST', body: f }); setF({ ...f, pattern: '', label: '' }); load() } catch (x) { setErr(x.message) }
  }
  const remove = async id => { try { await api(`/site-rules/${id}`, { method: 'DELETE' }); load() } catch (x) { setErr(x.message) } }
  const field = 'border border-line rounded-md px-3 py-2 bg-surface'
  return (
    <>
      <PageHeader title="Attendance" sub="Site rules: which websites and programs count as unproductive" />
      <Card className="p-4 mb-4">
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-fg-2">Type<br />
            <select className={field} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="site">Website</option><option value="app">Program</option></select></label>
          <label className="text-xs text-fg-2">{f.kind === 'site' ? 'Website (e.g. youtube.com)' : 'Program name (e.g. steam)'}<br />
            <input className={field} required value={f.pattern} onChange={e => setF({ ...f, pattern: e.target.value })} placeholder={f.kind === 'site' ? 'youtube.com' : 'steam'} /></label>
          <label className="text-xs text-fg-2">Shown as<br />
            <input className={field} required value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="YouTube" /></label>
          <label className="text-xs text-fg-2">Counts as<br />
            <select className={field} value={f.rating} onChange={e => setF({ ...f, rating: e.target.value })}><option value="unproductive">Unproductive</option><option value="productive">Productive</option></select></label>
          <Button variant="primary" type="submit">Add</Button>
        </form>
        {err && <p className="text-off text-sm mt-2" role="alert">{err}</p>}
        <p className="text-xs text-fg-3 mt-2">Only sites and programs on this list are ever recorded (name and minutes). Agents pick up changes within an hour.</p>
      </Card>
      {rules && (
        <Card>
          <Table head={['Shown as', 'Type', 'Website / program', 'Counts as', '']} filters={[r => r.label, { select: true, get: r => r.kind === 'site' ? 'Website' : 'Program' }, r => r.pattern, { select: true, get: r => r.rating === 'unproductive' ? 'Unproductive' : 'Productive' }, null]} rows={rules} render={r => (
              <tr key={r.id}>
                <td className="font-medium">{r.label}</td>
                <td className="text-fg-3">{r.kind === 'site' ? 'Website' : 'Program'}</td>
                <td className="tabular-nums">{r.pattern}</td>
                <td><Pill tone={r.rating === 'unproductive' ? 'late' : 'ok'}>{r.rating === 'unproductive' ? 'Unproductive' : 'Productive'}</Pill></td>
                <td className="text-right"><Button variant="ghost" onClick={() => remove(r.id)}>Remove</Button></td>
              </tr>
            )} />
        </Card>
      )}
      <OfficeNetworks />
    </>
  )
}

// Admin: what counts as "Office" for check-in / check-out (office internet address or Wi-Fi name).
function OfficeNetworks() {
  const [list, setList] = useState(null)
  const [f, setF] = useState({ kind: 'wifi', value: '', label: '' })
  const [err, setErr] = useState('')
  const load = () => api('/office-networks').then(d => setList(d.networks)).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  const add = async e => {
    e.preventDefault(); setErr('')
    try { await api('/office-networks', { method: 'POST', body: f }); setF({ ...f, value: '' }); load() } catch (x) { setErr(x.message) }
  }
  const remove = async id => { try { await api(`/office-networks/${id}`, { method: 'DELETE' }); load() } catch (x) { setErr(x.message) } }
  const field = 'border border-line rounded-md px-3 py-2 bg-surface'
  return (
    <Card className="p-4 mt-4">
      <h2 className="font-semibold text-fg">Office networks</h2>
      <p className="text-xs text-fg-3 mb-3">Check-in and check-out show <b>Office</b> when the computer is on one of these, otherwise <b>Remote</b>. Leave empty to show only the Wi-Fi name and place.</p>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-fg-2">Type<br />
          <select className={field} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="wifi">Wi-Fi name</option><option value="ip">Internet address</option></select></label>
        <label className="text-xs text-fg-2">{f.kind === 'wifi' ? 'Wi-Fi name (e.g. ImagiNET Hub 2)' : 'Office internet address'}<br />
          <input className={field} required value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></label>
        <label className="text-xs text-fg-2">Office<br />
          <input className={field} required value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="Chennai office" /></label>
        <Button variant="primary" type="submit">Add</Button>
      </form>
      {err && <p className="text-off text-sm mt-2" role="alert">{err}</p>}
      {list?.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {list.map(n => (
            <li key={n.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
              <span><b>{n.label}</b> <span className="text-fg-3">· {n.kind === 'wifi' ? 'Wi-Fi' : 'Internet address'} {n.value}</span></span>
              <Button variant="ghost" onClick={() => remove(n.id)}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// Live status → status token + label (DESIGN.md §6).
const LIVE = { working: ['ok', 'Working'], idle: ['idle', 'Idle'], on_break: ['brk', 'On break'], offline: ['off', 'Logged out'] }

// One person in the team list: who, in → out, progress to 9 h, and anything to check.
function TeamRow({ p, isToday, active, onOpen, admin = false, onChanged }) {
  const target = p.officeDayMinutes || 480
  const st = !p.firstIn && p.manual?.in ? ['idle', 'Checked in (phone)'] : !p.hasAgent ? ['none', 'No agent yet'] : !p.firstIn ? ['none', 'Not checked in'] : isToday && p.status ? LIVE[p.status] : ['ok', 'Worked']
  // Admins can log a person's computer out straight from the list; it opens the manage modal (no inline expansion).
  const [manage, setManage] = useState(false)
  return (
    <li className="relative">
      <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }}
        className={`w-full cursor-pointer text-left px-5 py-3.5 grid gap-x-6 gap-y-2 items-center sm:grid-cols-[2.2fr_1.6fr_2.4fr_1fr] hover:bg-surface-2 transition duration-150 ${active ? 'bg-surface-2' : ''}`}>
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={p.name} size={34} />
          <div className="min-w-0">
            <div className="font-medium text-fg truncate">{p.name}</div>
            <div className="flex items-center gap-1.5 text-xs text-fg-3"><StatusDot tone={st[0]} live={isToday && p.status === 'working'} />{st[1]}</div>
          </div>
        </div>
        <div className="min-w-0">
          <div className="font-mono font-light text-[13px] text-fg whitespace-nowrap">{p.official?.start ? <>{time(p.official.start)} → {isToday && p.stillWorking ? 'now' : time(p.official.end)}</> : 'Not checked in'}</div>
          {p.location?.in?.place && <div className="text-xs text-fg-3 truncate">{p.location.in.label || p.location.in.place}</div>}
          {p.manual?.in && <div className="text-xs text-fg-3 truncate flex items-center gap-1" title={p.manual.notAtDeskMinutes ? `Checked in, not at desk ${hm(p.manual.notAtDeskMinutes)}` : undefined}>
            <Smartphone size={11} strokeWidth={1.5} />Phone {time(p.manual.in.at)}{p.manual.out ? ` → ${time(p.manual.out.at)}` : ''}
            {p.manual.notAtDeskMinutes > 0 && <span className="text-amber-700"> · {hm(p.manual.notAtDeskMinutes)} not at desk</span>}</div>}
        </div>
        <div className="min-w-0">
          {p.firstIn ? <>
            <div className="flex items-baseline justify-between gap-2"><span className="font-mono text-[13px] text-fg">{hm(p.workMinutes)}</span><span className="text-[11px] text-fg-3">worked</span></div>
            <div className="mt-1.5 h-[5px] rounded-full bg-surface-2 overflow-hidden flex">
              <i className="block h-full bg-ok" style={{ width: `${Math.min(100, p.workMinutes / target * 100)}%` }} />
            </div>
          </> : <span className="text-fg-3">–</span>}
        </div>
        <div className="flex flex-wrap gap-1.5 sm:justify-end items-center">
          {/* Unproductive: hidden for now */ false && p.unproductiveMinutes > 0 && <Chip tone="bad" title={unpTitle(p.unproductive)}>Unproductive {hm(p.unproductiveMinutes)}</Chip>}
          {p.flags?.length > 0 && <Chip tone="warn" title={p.flags.map(f => f.text).join('\n')}>{p.flags.length} to review</Chip>}
          {admin && p.hasAgent && (
            <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={e => { e.stopPropagation(); setManage(true) }}>
              <LogOut size={13} strokeWidth={1.5} />Log out
            </Button>
          )}
        </div>
      </div>
      {manage && <DeviceManageModal userId={p.id} name={p.name} working={isToday && p.status === 'working'} onClose={() => setManage(false)} onChanged={onChanged} />}
    </li>
  )
}

// Admin: computers whose next sign-in has been reserved for one person (after the owner was logged out).
// Stays visible until the reserved person signs in or an admin cancels it.
function ReservationsBanner({ items, onChanged }) {
  const [busy, setBusy] = useState(0)
  const [err, setErr] = useState('')
  const cancel = async id => {
    setBusy(id); setErr('')
    try { await api(`/attendance/reservations/${id}`, { method: 'DELETE' }); onChanged?.() }
    catch (e) { setErr(e.message) } finally { setBusy(0) }
  }
  return (
    <Card className="mb-3 px-4 py-3">
      <div className="flex items-center gap-2">
        <AlertTriangle size={15} strokeWidth={1.5} className="text-idle" />
        <div className="text-sm font-medium text-fg">Reserved computers</div>
      </div>
      <p className="text-xs text-fg-3 mt-0.5">Only the named person can sign in on these computers next. Cancel to free a computer for anyone again.</p>
      {err && <p className="text-xs text-off mt-1" role="alert">{err}</p>}
      <ul className="mt-2.5 divide-y divide-line">
        {items.map(r => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm text-fg-2">
            <span className="inline-flex items-center gap-1.5 min-w-0"><Monitor size={14} strokeWidth={1.5} className="text-fg-3" /><b className="text-fg truncate">{r.device}</b><span className="text-fg-3">· reserved for {r.forName}</span></span>
            <Button variant="ghost" className="!px-2 !py-1 text-xs" disabled={busy === r.id} onClick={() => cancel(r.id)}>{busy === r.id ? 'Cancelling…' : 'Cancel'}</Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// Phone check-in / check-out next to the PC's in → out, with the gap between them.
function ManualLine({ m }) {
  if (!m?.in && !m?.out) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-fg-2">
      {m.in && <Chip title={placeLine(m.in) || undefined}><Smartphone size={12} strokeWidth={1.5} />Checked in {time(m.in.at)}
        {m.in.place && <> · {m.in.label || m.in.place}</>}{m.in.lat !== undefined && <> · <MapLink p={m.in} /></>}</Chip>}
      {m.out && <Chip><Pause size={12} strokeWidth={1.5} />Checked out {time(m.out.at)}</Chip>}
      {m.out && m.pcAfterCheckoutMinutes > 0 && (
        <Chip tone="warn" title="The PC was still in use after the phone check-out.">PC used after check-out {hm(m.pcAfterCheckoutMinutes)}</Chip>
      )}
      {m.notAtDeskMinutes > 0 && (
        <Chip tone="warn" title="Time checked in on the phone while the PC was not in use. Not counted as work or as a break.">
          <span className="w-2.5 h-2.5 rounded-full stripe-checkin" />Checked in, not at desk {hm(m.notAtDeskMinutes)}
        </Chip>
      )}
    </div>
  )
}

// Push reminders on this device: turn on once, then "Send test" checks it end to end.
// Push reminders on / off. Shown on the phone app's Me tab.
export function Reminders() {
  const [st, setSt] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { pushState().then(setSt) }, [])
  if (!st) return null
  // Say why, instead of hiding: usually the page is not on HTTPS (or not in the Chrome test flag).
  if (st === 'unsupported') {
    const why = !window.isSecureContext ? 'this address is not secure (needs HTTPS or the Chrome test flag)'
      : !('serviceWorker' in navigator) ? 'no app worker in this browser' : !('PushManager' in window) ? 'no push in this browser' : 'no notifications in this browser'
    return <p className="mt-2 inline-flex items-center gap-1 text-xs text-fg-3"><BellOff size={13} />Reminders not available here: {why}.</p>
  }
  const run = async f => {
    setBusy(true); setMsg('')
    try { await f() } catch (e) { setMsg(e.message) } finally { setBusy(false); setSt(await pushState()) }
  }
  const link = 'inline-flex items-center gap-1 text-xs font-medium text-violet hover:underline disabled:opacity-50'
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      {st === 'on' ? <>
        <span className="inline-flex items-center gap-1 text-xs text-ok"><Bell size={13} />Reminders on</span>
        <button type="button" className={link} disabled={busy} onClick={() => run(async () => { await sendTestPush(); setMsg('Test sent. It should appear in a few seconds.') })}>Send test</button>
      </> : st === 'blocked'
        ? <span className="inline-flex items-center gap-1 text-xs text-amber-700"><BellOff size={13} />Notifications blocked. Allow them in the browser's site settings.</span>
        : <button type="button" className={link} disabled={busy} onClick={() => run(turnOnPush)}><Bell size={13} />{busy ? 'Turning on…' : 'Turn on reminders'}</button>}
      {msg && <span className="text-xs text-fg-3 basis-full">{msg}</span>}
    </div>
  )
}

// One computer inside the "Sign out of the agent" modal: its details, an optional reservation to free,
// and the log-out action (with a warning only while the person is working). All theme tokens, no raw colours.
function DeviceCard({ device, ownerId, working, name, people, onChanged }) {
  const [assignTo, setAssignTo] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const run = async (key, fn) => { setBusy(key); setErr(''); try { await fn(); await onChanged?.() } catch (e) { setErr(e.message); setBusy('') } }
  const logout = () => run('out', () => api('/attendance/devices/logout', { method: 'POST', body: { ids: device.ids, ...(assignTo ? { assignToUserId: +assignTo } : {}) } }))
  const cancelReservation = () => run('resv', () => api(`/attendance/reservations/${device.reservation.id}`, { method: 'DELETE' }))
  const opts = [{ value: '', label: 'Anyone can sign in next' }, ...(people || []).map(p => ({ value: p.id, label: p.name }))]
  return (
    <div className="rounded-lg border border-line bg-surface-2/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium text-fg"><Monitor size={16} strokeWidth={1.5} className="text-fg-3 shrink-0" /><span className="truncate">{device.name}</span></div>
          <div className="text-xs text-fg-3 mt-1 font-mono tabular-nums">agent {device.version || '—'} · last seen {device.lastSeen ? fmtDev(device.lastSeen) : 'never'}{device.ids.length > 1 ? ` · ${device.ids.length} sign-ins` : ''}</div>
          {device.uninstalledAt && <div className="text-xs text-off mt-0.5">Uninstalled {fmtDev(device.uninstalledAt)}</div>}
        </div>
        {device.reservation && <Chip tone="warn">Reserved · {device.reservation.name}</Chip>}
      </div>

      {device.reservation ? (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
          <span className="text-xs text-fg-2">Only {device.reservation.name} can sign in on this computer next.</span>
          <Button variant="ghost" className="!px-2.5 !py-1 text-xs" disabled={busy} onClick={cancelReservation}>{busy === 'resv' ? 'Cancelling…' : 'Cancel reservation'}</Button>
        </div>
      ) : (
        <div className="mt-3 border-t border-line pt-3 space-y-3">
          {working && (
            <div className="flex items-start gap-2 rounded-md border border-idle/30 bg-idle/10 px-3 py-2 text-xs text-fg-2">
              <AlertTriangle size={14} strokeWidth={1.5} className="text-idle shrink-0 mt-0.5" />
              <span><b className="text-fg">{name} is working right now.</b> Logging out stops their running timer immediately — do this only if someone else is using this computer.</span>
            </div>
          )}
          <Dropdown label="Reserve the next sign-in for (optional)" value={assignTo} onChange={setAssignTo} options={opts}
            placeholder="Anyone can sign in next" hint="Pick someone when a colleague is borrowing this computer, so only they can sign in next." />
          {err && <p className="text-off text-xs" role="alert">{err}</p>}
          <div className="flex justify-end">
            <Button variant="danger" disabled={busy} onClick={logout}>
              <LogOut size={15} strokeWidth={1.5} />{busy === 'out' ? 'Logging out…' : assignTo ? 'Log out & reserve' : working ? 'Log out anyway' : 'Log out'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// Admin: "Sign out of the agent" for one person — opened from a Team-now row or the day drawer (never an
// inline expansion in the list, per the design system). Lists that person's computers, each with its own
// log-out and optional "reserve the next sign-in for …" exception.
function DeviceManageModal({ userId, name, working, onClose, onChanged }) {
  const [devs, setDevs] = useState(null)
  const [people, setPeople] = useState([])
  const [err, setErr] = useState('')
  const load = async () => {
    try {
      const [d, a] = await Promise.all([api(`/attendance/day?userId=${userId}`), api('/attendance/assignable').catch(() => ({ people: [] }))])
      setDevs(groupDevices(d.devices)); setPeople((a.people || []).filter(p => p.id !== userId))
    } catch (e) { setErr(e.message); setDevs([]) }
  }
  useEffect(() => { load() }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps
  const changed = async () => { await load(); onChanged?.() }
  return (
    <Modal title="Sign out of the agent" sub={name} onClose={onClose}>
      <div className="px-5 py-4 space-y-3">
        <p className="text-sm text-fg-2">Logging a computer out signs it out of the desktop agent and stops any timers still running for {name}. The agent returns to the PIN screen on its next sync.</p>
        {err && <p className="text-off text-sm" role="alert">{err}</p>}
        {!devs ? <div className="py-6 text-center text-sm text-fg-3">Loading computers…</div>
          : !devs.length ? <div className="py-6 text-center text-sm text-fg-3">No computer is signed in for {name}.</div>
          : devs.map(g => <DeviceCard key={g.name} device={g} ownerId={userId} working={working} name={name} people={people} onChanged={changed} />)}
      </div>
      <div className="flex justify-end px-5 py-3.5 border-t border-line">
        <Button variant="default" onClick={onClose}>Close</Button>
      </div>
    </Modal>
  )
}

// Today's phone check-in / check-out for the signed-in person. Location is asked for, but optional.
function DayDetail({ data, lead, isToday, hideRing = false, admin = false, onChanged }) {
  const d = data.day
  const [showDev, setShowDev] = useState(false) // non-admin: plain device details on demand
  const [manageOpen, setManageOpen] = useState(false) // admin: the "Sign out of the agent" modal
  const groups = groupDevices(data.devices) // one row per physical computer
  const newest = groups.map(v => v.version).filter(Boolean).sort().pop()
  const old = groups.filter(v => v.version && v.version !== newest).length
  const gone = groups.filter(v => v.uninstalledAt).length
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center gap-6 my-5">
        {!hideRing && <DayRing d={d} />}
        <div className="min-w-0 space-y-3">
          <div className="font-display font-light text-[28px] text-fg">{d.official?.start ? <>{time(d.official.start)} → {isToday && d.stillWorking && d.official?.endBy !== 'phone' ? 'now' : time(d.official.end)}</> : <span className="text-fg-3">Not checked in</span>}</div>
          <ManualLine m={d.manual} />
          {d.location?.in && (
            <Chip title={placeLine(d.location.in)}>
              <MapPin size={12} strokeWidth={1.5} />{d.location.in.place ? (d.location.in.label ? `${d.location.in.place} · ${d.location.in.label}` : d.location.in.place) : (d.location.in.wifi ? `Wi-Fi ${d.location.in.wifi}` : 'Location unknown')}
              {d.location.in.lat !== undefined && <MapLink p={d.location.in} />}
            </Chip>
          )}
          <TimeSplit d={d} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Claude indicator: hidden for now (not deleted) */ false && d.claudeMinutes > 0 && <Chip title="Claude Code was working; counted as work"><Sparkles size={12} strokeWidth={1.5} />Claude {hm(d.claudeMinutes)}</Chip>}
        {d.extension && <Chip tone={d.extension === 'on' ? 'neutral' : 'warn'}><Puzzle size={12} strokeWidth={1.5} />{EXT[d.extension][1]}</Chip>}
        {lead && (() => {
          // Agent-running flags are shown in the AgentStatus card below; the rest stay here as review hints.
          const other = (d.flags || []).filter(f => !AGENT_CODES.includes(f.code))
          return other.length > 0 && (
            <details className="group basis-full">
              <summary className="list-none cursor-pointer w-fit"><Chip tone="warn"><ShieldAlert size={12} strokeWidth={1.5} />{other.length === 1 ? '1 thing to look at' : `${other.length} things to look at`}</Chip></summary>
              <ul className="mt-2 text-sm text-fg-2 space-y-1">{other.map(f => <li key={f.code}>• {f.text}</li>)}</ul>
              <p className="text-xs text-fg-3 mt-1">Hints from the activity pattern, not proof. Ask the person if unsure.</p>
            </details>
          )
        })()}
      </div>

      {/* Whether the tracker stopped, was killed, uninstalled or reinstalled this day. */}
      <AgentStatus day={d} className="mt-5" />
      <div className="mt-7"><DayBar pieces={withManual(d)} lastSeen={isToday ? d.lastOut : null} gaps={(d.flags || []).find(f => f.code === 'untracked')?.gaps || []} /></div>
      <ProjectSplit d={d} />
      {/* Unproductive: hidden for now
      <Unproductive d={d} /> */}
      {d.pieces.some(away) && (
        <Card className="mt-5 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line text-sm font-medium text-fg">Time away from the desk ({d.pieces.filter(away).length})</div>
          <ul className="divide-y divide-line">
            {d.pieces.filter(away).map((p, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex items-center gap-2 text-fg"><StatusDot tone={KIND[p.kind].tone} />{p.reason || KIND[p.kind].label}</span>
                <span className="font-mono font-light text-[13px] text-fg-2">{time(p.start)} – {time(p.end)} · {hm(Math.round((Date.parse(p.end) - Date.parse(p.start)) / 60000))}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!data.devices.length
        ? <p className="mt-5 text-sm text-amber-700 bg-amber-50 rounded-md px-3 py-2">No computer is signed in to the desktop agent for {data.person.name} yet, so nothing is recorded.</p>
        : <div className="mt-5 pt-3.5 border-t border-line text-xs text-fg-2">
            {groups.length} {groups.length === 1 ? 'computer' : 'computers'}
            {old > 0 && <> · <span className="text-idle font-medium">{old} outdated</span></>}
            {gone > 0 && <> · <span className="text-off font-medium">{gone} uninstalled</span></>}
            {groups.some(v => v.reservation) && <> · <span className="text-idle font-medium">{groups.filter(v => v.reservation).length} reserved</span></>}
            {' · '}{admin
              ? <button type="button" className="text-violet hover:underline" onClick={() => setManageOpen(true)}>Manage</button>
              : <button type="button" className="text-violet hover:underline" onClick={() => setShowDev(s => !s)}>{showDev ? 'Hide' : 'Details'}</button>}
            {!admin && showDev && <div className="mt-2 leading-7 text-fg-3">{groups.map(g => (
              <div key={g.name} className="flex items-center gap-1.5"><Monitor size={12} strokeWidth={1.5} />{g.name}{g.version ? ` · agent ${g.version}` : ''} · last seen {g.lastSeen ? fmtDev(g.lastSeen) : 'never'}{g.uninstalledAt && <span className="text-off font-medium"> · Uninstalled {fmtDev(g.uninstalledAt)}</span>}</div>
            ))}</div>}
            {admin && manageOpen && <DeviceManageModal userId={data.person.id} name={data.person.name} working={isToday && d.status === 'working'} onClose={() => setManageOpen(false)} onChanged={onChanged} />}
          </div>}
    </>
  )
}

// ‹ Fri, 27 Nov 2026 › Today — the date itself opens the calendar to pick any day.
function DateStepper({ date, today, onChange }) {
  const shift = n => { const t = new Date(`${date}T00:00:00`); t.setDate(t.getDate() + n); const v = t.toLocaleDateString('en-CA'); if (v <= today) onChange(v) }
  const label = date && new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const btn = 'px-3 py-1.5 rounded-md text-sm text-fg-2 hover:bg-violet-tint transition duration-150 disabled:opacity-40 disabled:hover:bg-transparent'
  return (
    <div className="flex items-center gap-1 bg-surface border border-line rounded-md p-1 shadow-card">
      <button type="button" className={btn} onClick={() => shift(-1)} aria-label="Previous day">‹</button>
      <label className="relative px-2 min-w-[140px] text-center font-medium text-fg cursor-pointer">{label}
        <input type="date" value={date} max={today} onChange={e => e.target.value && onChange(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Pick a day" />
      </label>
      <button type="button" className={btn} onClick={() => shift(1)} disabled={date >= today} aria-label="Next day">›</button>
      <button type="button" className={`${btn} !text-violet`} onClick={() => onChange(today)} disabled={date === today}>Today</button>
    </div>
  )
}

// Five numbers on top of the team list.
function Kpis({ people, isToday }) {
  const started = people.filter(p => p.firstIn)
  const n = s => started.filter(p => p.status === s).length
  const avg = started.length ? Math.round(started.reduce((s, p) => s + p.workMinutes, 0) / started.length) : null
  const list = isToday
    ? [['Working', n('working'), 'ok'], ['Idle / Break', n('on_break') + n('idle'), 'idle'], ['Not checked in', people.length - started.length, 'none'], ['Logged out', n('offline'), 'off'], ['Avg. hours', hm(avg)]]
    : [['Worked', started.length, 'ok'], ['Did not work', people.length - started.length, 'none'], ['Avg. hours', hm(avg)]]
  return (
    <div className={`grid grid-cols-2 gap-3 mb-5 ${isToday ? 'md:grid-cols-5' : 'md:grid-cols-3'}`}>
      {list.map(([l, v, dot]) => <KpiCard key={l} label={l} value={v} dot={dot} />)}
    </div>
  )
}

function DayView() {
  const { user } = useAuth()
  const lead = user.role === 'admin' || user.role === 'tl'
  const [date, setDate] = useState('')
  const [who, setWho] = useState(user.id)
  const [data, setData] = useState(null)
  const [team, setTeam] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const my = useMyDays() // today's cards + the week / month curve (same as the phone)

  const teamFor = useRef(null) // the date the team list was last read for: opening a person doesn't re-read it
  const load = async (fresh = true) => {
    setBusy(true); setErr('')
    try {
      const q = `?userId=${who}${date ? `&date=${date}` : ''}`
      const needTeam = lead && (fresh || teamFor.current !== date)
      const [d, t] = await Promise.all([api(`/attendance/day${q}`), needTeam ? api(`/attendance/team${date ? `?date=${date}` : ''}`) : null])
      setData(d); if (needTeam) { setTeam(t); teamFor.current = date || d.today }
      if (d.date === d.today) my.reload()
      if (!date) setDate(d.today)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const prevDate = useRef(date)
  useEffect(() => { const dateChanged = prevDate.current !== date; prevDate.current = date; load(dateChanged || !team) }, [date, who]) // eslint-disable-line react-hooks/exhaustive-deps
  // Today's view refreshes itself every minute.
  useEffect(() => {
    if (!data || data.date !== data.today) return
    const t = setInterval(load, 60 * 1000)
    return () => clearInterval(t)
  }, [data?.date, data?.today, who]) // eslint-disable-line react-hooks/exhaustive-deps

  const d = data?.day
  const isToday = data && data.date === data.today
  const mine = data && data.person?.id === user.id
  const untracked = data && data.tracked === false // admin: no day of their own, only the team
  const dayLabel = data && new Date(`${data.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
  const closeDrawer = () => setWho(user.id)
  // Opens the moment a row is clicked; the person's day fills in when it arrives.
  const drawerOpen = !!(data && who !== user.id)
  const drawerReady = !!(data?.person && data.person.id === who)
  const drawerName = drawerReady ? data.person.name : team?.people.find(p => p.id === who)?.name
  // Checked out on the phone = the day has ended, even if the PC is still sending activity.
  const checkedOut = d?.official?.endBy === 'phone'
  // Check out / check in again from the PC. A check-out pauses the hours until the person checks in again
  // (here or on the phone). Starting the PC starts the day on its own; only a check-out needs a check-in after it.
  const [askOut, setAskOut] = useState(false)
  const [saving, setSaving] = useState(false)
  const punch = async kind => {
    setSaving(true); setErr(''); setAskOut(false)
    // kind 'undo' takes back a check-out made a moment ago. Returns true when it worked.
    try {
      let at = new Date().toISOString()
      if (kind === 'undo') await api('/attendance/checkin/out', { method: 'DELETE' })
      else at = (await api('/attendance/checkin', { method: 'POST', body: { kind } })).at || at
      // Show the new state at once; the day's totals take a few seconds to add up, so they refresh in the background.
      setData(x => x && ({ ...x, day: { ...x.day,
        official: kind === 'out' ? { ...x.day.official, end: at, endBy: 'phone' } : { ...x.day.official, end: null, endBy: null },
        status: kind === 'out' ? 'offline' : 'working', stillWorking: kind !== 'out' } }))
      load(); my.reload(); return true
    } catch (e) { setErr(e.message); return false } finally { setSaving(false) }
  }
  const liveChip = isToday && d && (checkedOut
    ? <Chip><Pause size={12} strokeWidth={1.5} />Paused since {time(d.official.end)}</Chip>
    : <Chip><StatusDot tone={LIVE[d.status][0]} live={d.status === 'working'} />{LIVE[d.status][1]}</Chip>)

  return (
    <>
      {lead && <PageHeader title="Attendance"
        sub="Login, logout and breaks, recorded by the desktop agent on each computer."
        actions={lead && data && <DateStepper date={date} today={data.today} onChange={setDate} />} />}

      {err && <p className="text-off mb-4" role="alert">{err}</p>}

      {!data && !err && (
        <div className="space-y-3" aria-label="Loading">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">{[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-[84px] rounded-lg" />)}</div>
          <Skeleton className="h-64 rounded-lg" />
        </div>
      )}

      {data && (
        <>
          {team && <Kpis people={team.people} isToday={isToday} />}


          {/* My own day (tracked roles): the "My day" design: hero, timeline + time away, overview. */}
          {!untracked && mine && (
            <MyDay data={data} rows={my.rows} isToday={isToday} checkedOut={checkedOut} punch={punch} saving={saving}
              showTitle={!lead} title="My attendance" sub={isToday ? 'Today' : 'Day view'} extra={<ProjectSplit d={data.day} />}
              dateControl={!lead && <DateStepper date={date} today={data.today} onChange={setDate} />} />
          )}

          {user.role === 'admin' && team?.reservations?.length > 0 && <ReservationsBanner items={team.reservations} onChanged={load} />}

          {team && (
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-line">
                <h3 className="text-sm font-medium text-fg">{isToday ? 'Team now' : 'Team on this day'}</h3>
                <span className="text-xs text-fg-3">Click a person to open their day</span>
              </div>
              {team.people.length
                ? <ul className="divide-y divide-line">
                    {team.people.map(p => <TeamRow key={p.id} p={p} isToday={isToday} active={p.id === who && !mine} onOpen={() => setWho(p.id)} admin={user.role === 'admin'} onChanged={load} />)}
                  </ul>
                : <EmptyState text="No one is set up for attendance yet." />}
            </Card>
          )}

          {/* Someone else's day: right-hand drawer. */}
          <Drawer open={drawerOpen} onClose={closeDrawer} title={drawerName} sub={dayLabel} aside={drawerReady ? liveChip : null}>
            {drawerOpen && !drawerReady && <div className="mt-7 space-y-5" aria-busy="true"><div className="flex gap-6 items-center"><Skeleton className="w-32 h-32 !rounded-full" /><div className="flex-1 space-y-3"><Skeleton className="h-8 w-1/2" /><Skeleton className="h-3 w-full" /><Skeleton className="h-4 w-2/3" /></div></div><Skeleton className="h-24 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-40 w-full" /></div>}
            {drawerReady && <DayDetail data={data} lead={lead} isToday={isToday} admin={user.role === 'admin'} onChanged={load} />}
          </Drawer>
        </>
      )}
    </>
  )
}
