// Phone Attendance tab: today first, then an overview chart, history on request.
// Layout: "Today" cards you can swipe (desk / away / breaks / idle), a review banner when needed,
// an Overview curve (Week | Month) with the tapped day's hours, and "See history" for the day list.
import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Monitor, Coffee, Moon, Briefcase, ShieldAlert, X, LogIn, LogOut } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../auth.jsx'
import { AwayGroups } from '../pages/MyDay.jsx'
import AgentStatus from '../components/AgentStatus.jsx'

const p2 = n => String(n).padStart(2, '0')
const hm = m => `${Math.floor((m || 0) / 60)}h ${p2((m || 0) % 60)}m`
// Chart bubble: minutes under an hour, else hours to one decimal ("37m", "6.4h").
const hShort = m => { m = m || 0; if (m < 60) return `${m}m`; const h = m / 60; return `${Number.isInteger(h) || h >= 10 ? Math.round(h) : h.toFixed(1)}h` }
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const prevMonth = m => { const d = new Date(`${m}-01T00:00:00`); d.setMonth(d.getMonth() - 1); return iso(d).slice(0, 7) }
const TARGET = 480 // 8 working hours (the 9–6 shift includes a 1-hour break)

// Smooth line through the points (Catmull-Rom turned into cubic Béziers).
// floorY keeps the curve from dipping below the zero line between a 0 and a big value.
function smooth(pts, floorY = Infinity) {
  const c = y => Math.min(y, floorY)
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : ''
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] || pts[i], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = pts[i + 2] || pts[i + 1]
    d += ` C${x1 + (x2 - x0) / 6},${c(y1 + (y2 - y0) / 6)} ${x2 - (x3 - x1) / 6},${c(y2 - (y3 - y1) / 6)} ${x2},${y2}`
  }
  return d
}

// Overview curve. Day = today hour by hour (minutes worked in each hour), Week = the weeks of this month
// (1–7, 8–14, 15–21, 22–end), Month = each month of this year. Points still to come are drawn faded, not on the curve. Opens on Day with today picked; tap a point to see its hours.
const MONTH_NAMES = i => new Date(2000, i, 1).toLocaleDateString('en-GB', { month: 'short' })
export function Overview({ rows, today, fill = false }) {
  const [range, setRange] = useState('day')
  const [months, setMonths] = useState(null) // { 'YYYY-MM': minutes } for Month, loaded when first opened
  const { user } = useAuth()
  const byDate = useMemo(() => Object.fromEntries(rows.map(r => [r.date, r.workMinutes || 0])), [rows])
  const [y, m, dToday] = today.split('-').map(Number)
  const [pieces, setPieces] = useState(null) // today's work pieces, for the hour-by-hour Day curve
  useEffect(() => { api(`/attendance/day?userId=${user.id}`).then(d => setPieces(d.day?.pieces || [])).catch(() => setPieces([])) }, [user.id, rows.length, today]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (range !== 'month' || months) return
    const keys = Array.from({ length: m }, (_, i) => `${y}-${p2(i + 1)}`)
    Promise.all(keys.map(k => api(`/attendance/month?month=${k}`).then(d => {
      const me = d.people.find(p => p.userId === user.id) || (d.people.length === 1 ? d.people[0] : null)
      return [k, me?.workMinutes || 0]
    }).catch(() => [k, 0]))).then(e => setMonths(Object.fromEntries(e)))
  }, [range]) // eslint-disable-line react-hooks/exhaustive-deps

  // Points: { label, title, minutes }, plus the target line for one point (8h day, 40h week).
  const { points, target } = useMemo(() => {
    if (range === 'day') {
      // Shift hours 9 → 18 (stretched if work started earlier / went later). Worked = at desk + away work.
      const day0 = new Date(y, m - 1, dToday), now = Date.now()
      const work = (pieces || []).filter(p => p.kind === 'work' || p.kind === 'away_work').map(p => [Date.parse(p.start), Date.parse(p.end)])
      const hrs = work.flatMap(([a, b]) => [new Date(a).getHours(), new Date(b - 1).getHours()])
      const from = Math.min(9, ...hrs), to = Math.max(18, ...hrs)
      const pts = []
      for (let h = from; h <= to; h++) {
        const a = day0.getTime() + h * 36e5, b = a + 36e5
        const min = Math.round(work.reduce((t, [s, e]) => t + Math.max(0, Math.min(e, b) - Math.max(s, a)), 0) / 6e4)
        const lbl = new Date(a).toLocaleTimeString([], { hour: 'numeric' }).replace(/\s/g, '').toLowerCase()
        pts.push({ label: lbl, title: `${lbl} – ${new Date(b).toLocaleTimeString([], { hour: 'numeric' }).replace(/\s/g, '').toLowerCase()}`, minutes: min, future: a > now })
      }
      return { points: pts, target: 60 }
    }
    if (range === 'week') {
      const last = new Date(y, m, 0).getDate(), weeks = []
      for (let w = 0; w < 4; w++) {
        const from = w * 7 + 1, to = w === 3 ? last : from + 6
        let min = 0
        for (let d = from; d <= Math.min(to, dToday); d++) min += byDate[`${y}-${p2(m)}-${p2(d)}`] || 0
        weeks.push({ label: `W${w + 1}`, title: `Week ${w + 1} · ${from}–${to} ${MONTH_NAMES(m - 1)}`, minutes: min, future: from > dToday })
      }
      return { points: weeks, target: TARGET * 5 }
    }
    return { points: Array.from({ length: m }, (_, i) => ({ label: MONTH_NAMES(i), title: new Date(y, i, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), minutes: months?.[`${y}-${p2(i + 1)}`] || 0 })), target: null }
  }, [range, byDate, months, pieces, y, m, dToday])

  const [sel, setSel] = useState(null)
  const lastPast = Math.max(0, points.findLastIndex(p => !p.future))
  useEffect(() => setSel(null), [range])
  const n = points.length
  const W = 320, H = 150, padX = 16, top = 34, bottom = 18
  const max = Math.max(target || 1, ...points.map(p => p.minutes))
  const step = n > 1 ? (W - padX * 2) / (n - 1) : 0
  const x0 = n > 1 ? padX : W / 2
  const pts = points.map((p, i) => [x0 + i * step, top + (1 - p.minutes / max) * (H - top - bottom)])
  const s = Math.min(sel ?? lastPast, n - 1)
  const done = pts.slice(0, lastPast + 1) // the curve stops at now
  const showLabel = i => n <= 7 || (n <= 12 && i % 2 === 0) || i === 0 || i === n - 1 || (i + 1) % 5 === 0
  const targetY = target && top + (1 - target / max) * (H - top - bottom)
  const loading = (range === 'month' && !months) || (range === 'day' && !pieces)

  return (
    <section className={`rounded-[28px] border border-line bg-surface p-4 shadow-card ${fill ? 'flex-1 flex flex-col justify-between' : ''}`}>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-surface-2">
        {['day', 'week', 'month'].map(r => (
          <button key={r} type="button" onClick={() => setRange(r)} className="relative h-10 rounded-xl text-sm font-medium capitalize">
            {range === r && <motion.span layoutId="ov-pill" className="absolute inset-0 rounded-xl grad-brand shadow-pop" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
            <span className={`relative ${range === r ? 'text-white' : 'text-fg-2'}`}>{r}</span>
          </button>
        ))}
      </div>

      {loading ? <div className="h-[168px] mt-3 grid place-items-center text-sm text-fg-3">Loading…</div> : (
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full mt-3 select-none" role="img" aria-label="Hours worked">
        <defs>
          <linearGradient id="ov-line" x1="0" x2="1"><stop offset="0" stopColor="#68428C" /><stop offset="1" stopColor="#B98FD7" /></linearGradient>
          <linearGradient id="ov-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8C5FB1" stopOpacity=".28" /><stop offset="1" stopColor="#8C5FB1" stopOpacity="0" /></linearGradient>
        </defs>
        {pts.map(([x], i) => <line key={i} x1={x} x2={x} y1={top - 8} y2={H - bottom} className="stroke-line" strokeWidth={n <= 12 ? 6 : 2} strokeLinecap="round" opacity={i === s ? 0 : 0.5} />)}
        {targetY && <line x1={padX} x2={W - padX} y1={targetY} y2={targetY} className="stroke-fg-3" strokeDasharray="3 4" strokeWidth="1" opacity=".5" />}
        {done.length > 1 && <path d={`${smooth(done, H - bottom)} L${done.at(-1)[0]},${H - bottom} L${done[0][0]},${H - bottom} Z`} fill="url(#ov-fill)" />}
        <motion.path key={range} d={smooth(done, H - bottom)} fill="none" stroke="url(#ov-line)" strokeWidth="3.5" strokeLinecap="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: 'easeOut' }} />
        {points.map((p, i) => p.future && <circle key={`f${i}`} cx={pts[i][0]} cy={H - bottom} r="2.5" className="fill-fg-3" opacity=".4" />)}
        <rect x={pts[s][0] - 10} y={top - 8} width="20" height={H - bottom - top + 8} rx="10" fill="#8C5FB1" opacity=".15" />
        <circle cx={pts[s][0]} cy={pts[s][1]} r="7" className="fill-surface" stroke="#8C5FB1" strokeWidth="3.5" />
        <g transform={`translate(${Math.min(W - 26, Math.max(26, pts[s][0]))},${Math.max(14, pts[s][1] - 22)})`}>
          <rect x="-24" y="-13" width="48" height="24" rx="8" className="fill-surface stroke-line" />
          <text textAnchor="middle" y="4" className="fill-fg" fontSize="12" fontWeight="600">{hShort(points[s].minutes)}</text>
        </g>
        {points.map((p, i) => showLabel(i) && (
          <text key={i} x={pts[i][0]} y={H + 12} textAnchor="middle" fontSize="10" className={i === s ? 'fill-fg' : 'fill-fg-3'} fontWeight={i === s ? 600 : 400}>{p.label}</text>
        ))}
        {pts.map(([x], i) => <rect key={i} x={x - Math.max(step, 12) / 2} y="0" width={Math.max(step, 12)} height={H + 18} fill="transparent" className="cursor-pointer" onClick={() => setSel(i)} />)}
      </svg>)}

      <div className="mt-1 flex items-center justify-between text-sm">
        <span className="text-fg-2">{points[s]?.title}</span>
        <span className="font-semibold text-fg tabular-nums">{hm(points[s]?.minutes)}</span>
      </div>
    </section>
  )
}

function DayCard({ r, i }) {
  const d = new Date(`${r.date}T00:00:00`)
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}
      className="rounded-3xl border border-line bg-surface p-4 shadow-card flex gap-4 items-center">
      <div className="w-12 h-12 shrink-0 rounded-2xl grid place-items-center text-center leading-none bg-violet-tint text-violet-strong">
        <div><div className="text-[10px] uppercase tracking-wide opacity-80">{d.toLocaleDateString('en-GB', { weekday: 'short' })}</div><div className="text-lg font-display mt-0.5">{d.getDate()}</div></div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13px] text-fg-2 tabular-nums inline-flex items-center gap-1.5 whitespace-nowrap">
            <LogIn size={13} className="text-fg-3" />{r.login || '--:--'}<span className="text-fg-3">→</span><LogOut size={13} className="text-fg-3" />{r.logout || '--:--'}
          </div>
          <div className="text-base font-semibold text-fg tabular-nums">{hm(r.workMinutes)}</div>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-surface-2 overflow-hidden">
          <div className="h-full rounded-full grad-brand" style={{ width: `${Math.min(1, r.workMinutes / TARGET) * 100}%` }} />
        </div>
        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-fg-3 tabular-nums whitespace-nowrap">
          <span>Desk {hm(r.deskWorkMinutes)}</span><span>Break {hm(r.breakMinutes)}</span>
          {r.checks ? <span title="To review" className="ml-auto inline-flex items-center gap-1 text-brk"><ShieldAlert size={12} />{r.checks}</span> : null}
        </div>
      </div>
    </motion.div>
  )
}

// My days for the last two months (this + previous), so the 30-day chart always has its data.
// Leads get the whole team back from the API; this keeps only my own rows.
export function useMyDays() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const load = () => api('/attendance/month').then(async cur => {
    const prev = await api(`/attendance/month?month=${prevMonth(cur.month)}`).catch(() => ({ rows: [] }))
    setData({ today: cur.today, people: cur.people, rows: [...prev.rows, ...cur.rows] })
  }).catch(e => setErr(e.message))
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const meId = data && (data.people.find(p => p.userId === user.id) || (data.people.length === 1 ? data.people[0] : null))?.userId
  const rows = (data?.rows || []).filter(r => r.userId === meId)
  return { data, err, rows, today: data?.today, t: rows.find(r => r.date === data?.today), reload: load }
}

// Today's four gradient cards. `grid` lays them out in a row (web); otherwise they scroll sideways (phone).
export function TodayCards({ t, grid = false }) {
  const cards = [
    { key: 'desk', icon: Monitor, title: 'At desk', min: t?.deskWorkMinutes, of: TARGET, tone: 'ok' },
    { key: 'away', icon: Briefcase, title: 'Away work', min: t?.awayWorkMinutes, of: 120, tone: 'away' },
    { key: 'break', icon: Coffee, title: 'Breaks', min: t?.breakMinutes, of: 60, tone: 'brk' },
    { key: 'idle', icon: Moon, title: 'Idle', min: t?.idleMinutes, of: 60, tone: 'idle' },
  ]
  return (
    <div className={grid ? 'grid grid-cols-2 xl:grid-cols-4 gap-3 h-full' : 'flex gap-3 overflow-x-auto snap-x snap-mandatory px-5 scroll-px-5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'}>
      {cards.map(({ key, icon: Icon, title, min, of, tone }, i) => (
        <motion.div key={key} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
          className={`${grid ? 'h-full min-h-44' : 'snap-start shrink-0 w-[42%] min-w-[150px] h-44'} rounded-[28px] p-4 text-white relative overflow-hidden shadow-pop`}
          // Brand purple card; the status colour (same as the web legend) glows in the corner and fills the bar.
          style={{ background: `radial-gradient(110% 80% at 100% 0%, color-mix(in srgb, var(--t-${tone}) 45%, transparent), transparent 65%), linear-gradient(155deg, #2A0E4C, #58317E)` }}>
          <div className="w-10 h-10 rounded-2xl grid place-items-center" style={{ background: `color-mix(in srgb, var(--t-${tone}) 25%, transparent)`, color: `var(--t-${tone})` }}><Icon size={20} /></div>
          <div className="absolute bottom-4 inset-x-4">
            <div className="text-base font-medium">{title}</div>
            <div className="text-sm text-white/85 tabular-nums">{hm(min)}</div>
            <div className="mt-2 h-1.5 rounded-full bg-white/15 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(1, (min || 0) / of) * 100}%`, background: `var(--t-${tone})` }} /></div>
          </div>
        </motion.div>
      ))}
    </div>
  )
}

// Today's breaks grouped by the reason given in the agent's "What was this break?" question,
// with the tracker-health card above it when the agent stopped, was killed, uninstalled or reinstalled.
function TodayBreaks({ reloadKey }) {
  const { user } = useAuth()
  const [day, setDay] = useState(null)
  useEffect(() => { api(`/attendance/day?userId=${user.id}`).then(d => setDay(d.day || {})).catch(() => setDay({})) }, [user.id, reloadKey])
  if (!day) return null
  return <>
    <AgentStatus day={day} mine className="!rounded-[28px]" />
    <section className="rounded-[28px] border border-line bg-surface px-4 pb-1 shadow-card pb-2">
      <AwayGroups pieces={day.pieces || []} first="mt-4" />
    </section>
  </>
}

export default function MyAttendance() {
  const { data, err, rows, t } = useMyDays()
  const [showAll, setShowAll] = useState(false)
  const [hideTip, setHideTip] = useState(false)
  const history = rows.filter(r => r.date !== data?.today).sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="pb-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="px-5 flex items-end justify-between">
        <div>
          <div className="text-xs text-fg-3">{data ? new Date(`${data.today}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : ' '}</div>
          <h1 className="text-2xl font-display text-fg mt-0.5">Today</h1>
        </div>
        <div className="text-right">
          <div className="text-2xl font-semibold text-fg tabular-nums">{!data ? '…' : t ? hm(t.workMinutes) : '0h 00m'}</div>
          <div className="text-[11px] text-fg-3 tabular-nums">{!data ? 'Loading' : t ? `${t.login || '--:--'} → ${t.logout || 'now'}` : 'Not started'}</div>
        </div>
      </div>

      {err && <p className="mx-5 mt-4 text-off text-sm" role="alert">{err}</p>}

      <div className="mt-4"><TodayCards t={t} /></div>

      <div className="px-4 mt-3 space-y-4">
        <AnimatePresence>
          {t?.checks > 0 && !hideTip && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
              className="rounded-3xl bg-violet-tint px-4 py-3.5 flex items-center gap-3">
              <ShieldAlert size={22} className="text-brk shrink-0" />
              <p className="flex-1 text-[13px] text-fg-2">{t.checks} {t.checks === 1 ? 'thing' : 'things'} to review today.</p>
              <button type="button" aria-label="Dismiss" onClick={() => setHideTip(true)} className="w-8 h-8 rounded-xl bg-surface grid place-items-center text-fg-3"><X size={16} /></button>
            </motion.div>
          )}
        </AnimatePresence>

        <TodayBreaks reloadKey={rows.length} />

        <div>
          <div className="flex items-center justify-between px-1 mb-2.5">
            <h2 className="text-lg font-display text-fg">Overview</h2>
            {history.length > 0 && <button type="button" onClick={() => setShowAll(v => !v)} className="text-sm text-fg-3">{showAll ? 'Hide history' : 'See history'}</button>}
          </div>
          {data && <Overview rows={rows} today={data.today} />}
        </div>

        {showAll && (
          <div className="space-y-2.5">
            <h2 className="text-lg font-display text-fg px-1">History</h2>
            {history.map((r, i) => <DayCard key={r.date} r={r} i={i} />)}
          </div>
        )}
      </div>
    </div>
  )
}
