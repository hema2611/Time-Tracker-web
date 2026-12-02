// "My day" on the web (design: Downloads/ImagiNET Tracker – My day.html).
// Hero: ring (worked of the 8h day), since / left / finish-by, place, and At desk · Away · Breaks · Idle.
// Below: "Your day" timeline with grouped time away, and the Overview curve (Day = hours, Week = 7 days, Month = 30 days).
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MapPin, Pause, LogIn, LogOut, ChevronRight, Undo2 } from 'lucide-react'

const p2 = n => String(n).padStart(2, '0')
const hm = m => { m = Math.max(0, Math.round(m || 0)); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${p2(m % 60)}m` }
const time = s => s ? new Date(s).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '–'
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
// Status colours come from theme.css (--t-*), the same as the legend everywhere else.
const KIND = {
  work: ['--t-ok', 'At desk'], away_work: ['--t-away', 'Away work'], idle: ['--t-idle', 'Idle'],
  break: ['--t-brk', 'Break'], offline: ['--t-off', 'Offline'], checked_in: ['--t-fg-3', 'Checked in, not at desk'],
}
const c = v => `var(${v})`
// A stretch paused by a check-out is shown grey (not the red of "PC off").
const kindOf = p => p.reason === 'Checked out' ? ['--t-fg-3', 'Checked out'] : (KIND[p.kind] || KIND.offline)

function Ring({ done, target, paused }) {
  const r = 66, len = 2 * Math.PI * r
  return (
    <div className="relative w-[148px] h-[148px] shrink-0">
      <svg width="148" height="148" className="-rotate-90">
        <circle cx="74" cy="74" r={r} fill="none" className="stroke-surface-2" strokeWidth="8" />
        <motion.circle cx="74" cy="74" r={r} fill="none" stroke={paused ? c('--t-fg-3') : c('--t-ok')} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={len} initial={{ strokeDashoffset: len }} animate={{ strokeDashoffset: len * (1 - Math.min(1, done / target)) }}
          transition={{ duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <b className="font-mono font-extralight text-[30px] tracking-tight text-fg">{hm(done)}</b>
        <small className="text-[10px] text-fg-3 tracking-[0.14em] uppercase">Worked</small>
      </div>
    </div>
  )
}

// Status pill for the page top: Working (pulsing), Idle / On a break, Offline, or Paused after a check-out.
export function StatusPill({ d, checkedOut }) {
  const live = { working: ['--t-ok', 'Working'], idle: ['--t-idle', 'Idle'], on_break: ['--t-brk', 'On a break'], offline: ['--t-fg-3', 'Offline'] }[d.status] || ['--t-fg-3', d.status]
  return (
    <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-line bg-surface text-[11px] tracking-[0.14em] uppercase text-fg">
      {checkedOut ? <><Pause size={11} fill="currentColor" style={{ color: c('--t-brk') }} />Paused since {time(d.official.end)}</>
        : <><span className={`w-2 h-2 rounded-full ${d.status === 'working' ? 'animate-[breathe_2.5s_ease-out_infinite]' : ''}`} style={{ background: c(live[0]) }} />{live[1]}</>}
    </span>
  )
}

function Hero({ d, isToday, checkedOut }) {
  const target = d.officeDayMinutes || 480, done = d.workMinutes || 0, left = Math.max(0, target - done)
  const live = isToday && !checkedOut && d.stillWorking
  const finish = live && left ? new Date(Date.now() + left * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null
  const start = d.official?.start || d.firstIn
  const title = !start ? 'Not started yet'
    : checkedOut && isToday ? `Paused since ${time(d.official.end)}`
    : live ? `Working since ${time(start)}`
    : `${time(start)} → ${time(d.official?.end || d.lastOut)}`
  const place = d.location?.in
  const placeText = place && (place.place ? (place.label ? `${place.place} · ${place.label}` : place.place) : place.wifi ? `Wi-Fi ${place.wifi}` : null)
  const stats = [
    ['--t-ok', 'At desk', d.deskWorkMinutes],
    ...(d.awayWorkMinutes ? [['--t-away', 'Away work', d.awayWorkMinutes]] : []), // hidden at 0m, as in the design
    ['--t-brk', 'Breaks', d.breakMinutes],
    ['--t-idle', 'Idle', d.idleMinutes],
  ]
  return (
    <section className="rounded-[18px] border border-line bg-surface shadow-card px-6 py-7 md:px-10 md:py-8 flex flex-wrap items-center gap-8 xl:gap-10">
      <Ring done={done} target={target} paused={checkedOut && isToday} />
      <div className="min-w-0">
        <h2 className="font-display font-light text-[26px] text-fg">{title}</h2>
        <p className="text-sm text-fg-2 mt-2 mb-4">
          {checkedOut && isToday ? <>Hours stop until you check in again · <b className="text-fg font-medium">{hm(left)}</b> left</>
            : left ? <><b className="text-fg font-medium">{hm(left)}</b> left{finish && <> · finish by about <b className="text-fg font-medium">{finish}</b></>}</>
            : <span className="font-medium" style={{ color: c('--t-ok') }}>{Math.round(target / 60)}h day complete</span>}
          <span tabIndex={0} title="Worked time counts at desk and away work. Breaks and idle are not counted."
            className="inline-grid place-items-center w-4 h-4 ml-1.5 rounded-full border border-line text-fg-3 text-[10px] cursor-help align-[1px]">i</span>
        </p>
        {placeText && <span className="inline-flex items-center gap-1.5 bg-surface-2 text-fg-2 px-3 py-1 rounded-full text-xs"><MapPin size={13} />{placeText}</span>}
      </div>
      <div className="flex w-full xl:w-auto xl:ml-auto">
        {stats.map(([v, label, m], i) => (
          <div key={label} className={`flex-1 xl:flex-none px-4 xl:px-7 ${i ? 'border-l border-line' : 'pl-0 xl:pl-7'}`}>
            <span className="text-[10px] tracking-[0.18em] uppercase text-fg-3 font-medium inline-flex items-center gap-2">
              <span className="w-[7px] h-[7px] rounded-full" style={{ background: c(v) }} />{label}</span>
            <b className="block font-mono font-light text-[26px] tracking-tight text-fg mt-2">{hm(m)}</b>
          </div>
        ))}
      </div>
    </section>
  )
}

// One bar for the day, coloured by what was going on; hover for the piece; "Now" marker on today.
function Timeline({ pieces, isToday }) {
  const [tip, setTip] = useState(null)
  if (!pieces.length) return <div className="mt-6 h-10 rounded-xl bg-surface-2 grid place-items-center text-xs text-fg-3">No activity recorded</div>
  const HALF = 30 * 60000
  const first = Date.parse(pieces[0].start), last = Math.max(Date.parse(pieces[pieces.length - 1].end), isToday ? Date.now() : 0)
  const from = Math.floor(first / HALF) * HALF, to = Math.max(Math.ceil(last / HALF) * HALF, from + 2 * 3600000)
  const pct = t => ((t - from) / (to - from)) * 100
  const ticks = []
  const stepH = (to - from) > 8 * 3600000 ? 2 : 1
  for (let t = Math.ceil(from / 3600000) * 3600000; t < to; t += stepH * 1800000 * 2) ticks.push(t)
  return (
    <>
      <div className="relative h-10 rounded-xl bg-surface-2 mt-8" onMouseLeave={() => setTip(null)}>
        <div className="absolute inset-0 rounded-xl overflow-hidden">
          {pieces.map((p, i) => {
            const a = Date.parse(p.start), b = Date.parse(p.end), k = kindOf(p)
            return <i key={i} className="absolute top-0 bottom-0 hover:brightness-110"
              style={{ left: `${pct(a)}%`, width: `${pct(b) - pct(a)}%`, background: p.kind === 'checked_in' ? undefined : c(k[0]) }}
              onMouseMove={e => setTip({ x: e.clientX, y: e.clientY, text: `${p.reason || k[1]} · ${time(p.start)} – ${time(p.end)} · ${hm((b - a) / 60000)}` })} />
          })}
        </div>
        {isToday && <div className="absolute -top-2 -bottom-2 w-0.5 bg-fg z-[2]" style={{ left: `${pct(Date.now())}%` }}>
          <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[10px] text-fg-2">Now</span></div>}
      </div>
      <div className="relative h-4 mt-2">
        {ticks.map(t => <span key={t} className="absolute -translate-x-1/2 text-[11px] text-fg-3" style={{ left: `${pct(t)}%` }}>{time(new Date(t).toISOString())}</span>)}
      </div>
      {tip && <div className="fixed z-20 bg-fg text-bg text-[11px] font-medium px-2.5 py-1 rounded-lg pointer-events-none whitespace-nowrap" style={{ left: tip.x + 12, top: tip.y - 34 }}>{tip.text}</div>}
    </>
  )
}

// Time away from the desk, in sections: work away (counts as work) and breaks are always shown,
// idle / checked out / PC off only when there is some. Each section groups by reason; open a group to see each stretch.
const SECTIONS = [
  { key: 'away', title: 'Work away from desk', note: 'counts as work', always: true, has: p => p.kind === 'away_work' },
  { key: 'break', title: 'Breaks', always: true, has: p => p.kind === 'break' },
  { key: 'other', title: 'Idle & not tracked', has: p => p.kind === 'idle' || p.kind === 'offline' },
]
const mins = p => (Date.parse(p.end) - Date.parse(p.start)) / 60000
export function AwayGroups({ pieces, first = 'mt-9' }) {
  const [open, setOpen] = useState({})
  const sections = SECTIONS.map(sec => {
    const groups = {}
    for (const p of pieces.filter(sec.has)) {
      const k = kindOf(p), label = p.reason || k[1]
      ;(groups[label] ||= { label, color: k[0], list: [] }).list.push(p)
    }
    const list = Object.values(groups).map(g => ({ ...g, total: g.list.reduce((s, p) => s + mins(p), 0) })).sort((a, b) => b.total - a.total)
    return { ...sec, list, total: list.reduce((s, g) => s + g.total, 0) }
  }).filter(sec => sec.always || sec.list.length)
  return (
    <>
      {sections.map((sec, i) => (
        <div key={sec.key}>
          <div className={`flex justify-between items-center ${i ? 'mt-6' : first} mb-1`}>
            <h3 className="font-display text-sm text-fg-2">{sec.title}{sec.note && <span className="ml-1.5 text-[11px] text-cat-away">· {sec.note}</span>}</h3>
            <span className="text-xs text-fg-3">{sec.list.length ? hm(sec.total) : 'None'}</span>
          </div>
          {sec.list.map(g => {
            const id = `${sec.key}:${g.label}`
            return (
              <div key={id} className="border-b border-line last:border-0">
                <button type="button" onClick={() => setOpen(o => ({ ...o, [id]: !o[id] }))} className="w-full flex items-center gap-2.5 py-3.5 text-left">
                  <span className="w-2 h-2 rounded-full" style={{ background: c(g.color) }} />
                  <span className="flex-1 text-fg">{g.label} <em className="not-italic text-fg-2">×{g.list.length}</em></span>
                  <span className="font-mono text-fg-2">{hm(g.total)}</span>
                  <ChevronRight size={15} className={`text-fg-3 transition-transform ${open[id] ? 'rotate-90' : ''}`} />
                </button>
                {open[id] && <div className="pl-[18px] pb-2.5">{g.list.map((p, j) => (
                  <div key={j} className="flex justify-between text-xs text-fg-2 py-1"><span>{time(p.start)} – {time(p.end)}</span>
                    <span className="font-mono">{hm(mins(p))}</span></div>))}</div>}
              </div>
            )
          })}
        </div>
      ))}
    </>
  )
}

// Overview: Day = minutes worked in each hour today, Week = last 7 days, Month = last 30 days (hours per day).
function Overview({ rows, today, d }) {
  const [mode, setMode] = useState('day')
  const [sel, setSel] = useState(null)
  const byDate = useMemo(() => Object.fromEntries(rows.map(r => [r.date, r.workMinutes || 0])), [rows])
  const data = useMemo(() => {
    if (mode === 'day') {
      const work = (d.pieces || []).filter(p => p.kind === 'work' || p.kind === 'away_work').map(p => [Date.parse(p.start), Date.parse(p.end)])
      const day0 = new Date(`${today}T00:00:00`).getTime()
      const hrs = work.flatMap(([a, b]) => [new Date(a).getHours(), new Date(b - 1).getHours()])
      const from = Math.min(9, ...hrs), to = Math.max(18, ...hrs), nowH = new Date().getHours()
      const lbl = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }).replace(/\s/g, '').toLowerCase()
      const r = []
      for (let h = from; h < to; h++) {
        const a = day0 + h * 3600000, b = a + 3600000
        r.push({ title: `${lbl(h)} – ${lbl(h + 1)}`, label: lbl(h), v: Math.round(work.reduce((t, [s, e]) => t + Math.max(0, Math.min(e, b) - Math.max(s, a)), 0) / 60000) })
      }
      const last = Math.max(0, Math.min(r.length - 1, nowH - from))
      return { r, max: 60, goal: 60, goalLabel: '60m', last, tip: v => `${v}m`, val: v => hm(v), labelEvery: 2 }
    }
    const n = mode === 'week' ? 7 : 30, end = new Date(`${today}T00:00:00`), r = []
    for (let i = n - 1; i >= 0; i--) {
      const dt = new Date(end); dt.setDate(end.getDate() - i); const k = iso(dt)
      const v = k === today ? (d.workMinutes || 0) : (byDate[k] || 0)
      r.push({ title: dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + (k === today ? ' (today)' : ''),
        label: mode === 'week' ? dt.toLocaleDateString('en-GB', { weekday: 'short' }) : String(dt.getDate()), v })
    }
    const max = Math.max(600, ...r.map(x => x.v))
    return { r, max, goal: 480, goalLabel: '8h', last: n - 1, tip: v => hm(v), val: v => hm(v), labelEvery: mode === 'week' ? 1 : 5 }
  }, [mode, d, byDate, today])

  const { r, max, goal, goalLabel, last } = data
  const s = Math.min(sel ?? last, r.length - 1)
  const n = r.length
  const x = i => ((i + 0.5) / n) * 100, y = v => (1 - v / max) * 100
  const pts = r.slice(0, last + 1).map((p, i) => [x(i), y(p.v)])
  const bez = p => {
    if (p.length < 2) return p.length ? `M${p[0][0]} ${p[0][1]}` : ''
    let out = `M${p[0][0]} ${p[0][1]}`
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], cc = p[i + 1], e = p[i + 2] || cc
      out += ` C${b[0] + (cc[0] - a[0]) / 6} ${Math.min(100, b[1] + (cc[1] - a[1]) / 6)} ${cc[0] - (e[0] - b[0]) / 6} ${Math.min(100, cc[1] - (e[1] - b[1]) / 6)} ${cc[0]} ${cc[1]}`
    }
    return out
  }
  const past = r.slice(0, -1).filter(p => p.v > 0)
  const avg = past.length ? past.reduce((t, p) => t + p.v, 0) / past.length : 0
  const note = mode === 'day' ? 'Each bar is one hour. The dashed line is a full hour.'
    : past.length ? `Average ${hm(avg)} per working day · ${past.filter(p => p.v < goal).length} of ${past.length} under the 8h goal (today not counted)` : 'No earlier days yet.'

  return (
    <section className="rounded-[18px] border border-line bg-surface shadow-card px-7 py-7">
      <div className="text-[10px] tracking-[0.18em] uppercase text-fg-3 font-medium">Hours worked</div>
      <h3 className="font-display font-light text-[26px] text-fg mt-0.5 mb-3.5">Overview</h3>
      <div className="flex bg-surface-2 rounded-[14px] p-1">
        {['day', 'week', 'month'].map(m => (
          <button key={m} type="button" onClick={() => { setMode(m); setSel(null) }}
            className={`flex-1 py-2 rounded-[11px] text-sm capitalize transition ${mode === m ? 'grad-brand text-white font-medium' : 'text-fg-2'}`}>{m}</button>
        ))}
      </div>
      <div className="relative h-[190px] mt-7 flex">
        <div className="absolute inset-x-0 border-t border-dashed border-line pointer-events-none" style={{ top: `${y(goal)}%` }}>
          <span className="absolute right-0 -top-4 text-[10px] text-fg-3">{goalLabel}</span></div>
        {r.map((p, i) => (
          <button key={i} type="button" onClick={() => setSel(i)} aria-label={`${p.title}: ${data.val(p.v)}`}
            className={`flex-1 flex justify-center rounded-full transition-colors ${i === s ? 'bg-violet-tint' : 'hover:bg-violet-tint/50'}`}>
            <span className={`relative h-full rounded-full bg-surface-2 ${mode === 'month' ? 'w-1' : 'w-[7px]'}`}>
              {p.v === 0 && <span className={`absolute left-1/2 bottom-0 -translate-x-1/2 rounded-full bg-fg-3 opacity-70 ${mode === 'month' ? 'w-1 h-1' : 'w-[7px] h-[7px]'}`} />}
            </span>
          </button>
        ))}
        <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs><linearGradient id="ovArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--t-violet)" stopOpacity=".28" /><stop offset="1" stopColor="var(--t-violet)" stopOpacity="0" /></linearGradient></defs>
          {pts.length > 1 && <path d={`${bez(pts)} L${pts.at(-1)[0]} 100 L${pts[0][0]} 100Z`} fill="url(#ovArea)" />}
          <path d={bez(pts)} fill="none" stroke="var(--t-violet)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="absolute w-4 h-4 rounded-full border-[3px] bg-surface -translate-x-1/2 -translate-y-1/2 pointer-events-none z-[3] transition-all duration-300"
          style={{ left: `${x(s)}%`, top: `${y(r[s].v)}%`, borderColor: 'var(--t-violet)' }} />
        <div className="absolute -translate-x-1/2 -translate-y-[calc(100%+16px)] bg-surface border border-line text-fg text-[13px] font-medium px-3 py-1 rounded-[10px] pointer-events-none whitespace-nowrap z-[4] shadow-card transition-all duration-300"
          style={{ left: `${x(s)}%`, top: `${y(r[s].v)}%` }}>{data.tip(r[s].v)}</div>
      </div>
      <div className="flex mt-2.5">{r.map((p, i) => <span key={i} className="flex-1 text-center text-[11px] text-fg-3 whitespace-nowrap">{i % data.labelEvery === 0 || i === n - 1 ? p.label : ''}</span>)}</div>
      <div className="flex justify-between items-center mt-3.5 pt-3 border-t border-line text-[13px]">
        <span className="text-violet-strong">{r[s].title}</span><b className="font-mono font-medium text-[15px] text-fg">{data.val(r[s].v)}</b>
      </div>
      <div className="text-xs text-fg-3 mt-2">{note}</div>
    </section>
  )
}

// The whole "My day" block. punch(kind) checks out / in; dateControl is the date stepper.
export default function MyDay({ data, rows, isToday, checkedOut, punch, saving, dateControl, showTitle = true }) {
  const d = data.day
  const [askOut, setAskOut] = useState(false) // the confirm dialog
  const [undo, setUndo] = useState(false)     // "Checked out · Undo" toast, 10 seconds
  const undoTimer = useRef()
  useEffect(() => () => clearTimeout(undoTimer.current), [])
  useEffect(() => {
    if (!askOut) return
    const esc = e => { if (e.key === 'Escape') setAskOut(false) }
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc)
  }, [askOut])
  const target = d.officeDayMinutes || 480, left = Math.max(0, target - (d.workMinutes || 0))
  const checkOut = async () => {
    setAskOut(false)
    if (await punch('out')) { setUndo(true); clearTimeout(undoTimer.current); undoTimer.current = setTimeout(() => setUndo(false), 10000) }
  }
  const undoOut = async () => { setUndo(false); await punch('undo') }
  const tools = [d.claudeMinutes > 0 && `Claude ${hm(d.claudeMinutes)}`, d.extension && `Extension ${d.extension === 'on' ? 'on' : d.extension === 'off' ? 'off' : 'not supported'}`].filter(Boolean)
  const btn = 'inline-flex items-center gap-1.5 rounded-[11px] px-3.5 py-2 text-sm font-medium transition disabled:opacity-60'
  return (
    <div className="mb-7">
      <div className="flex justify-between items-end gap-4 flex-wrap mb-8">
        {showTitle ? <div><h1 className="font-display font-light text-[32px] tracking-tight text-fg">My day</h1>
          <p className="text-[13px] text-fg-2">Recorded automatically by the desktop agent on your computer.</p></div> : <div />}
        <div className="flex items-center gap-2.5 flex-wrap">
          {isToday && <StatusPill d={d} checkedOut={checkedOut} />}
          {isToday && d.firstIn && (checkedOut
            ? <button type="button" className={`${btn} grad-brand text-white`} onClick={() => punch('in')} disabled={saving}><LogIn size={15} />{saving ? 'Checking in…' : 'Check in again'}</button>
            : <button type="button" className={`${btn} border border-line bg-surface text-fg hover:bg-surface-2`} onClick={() => setAskOut(true)} disabled={saving}><LogOut size={15} />{saving ? 'Saving…' : 'Check out'}</button>)}
          {dateControl}
        </div>
      </div>

      <Hero d={d} isToday={isToday} checkedOut={checkedOut} />

      <div className="grid lg:grid-cols-[1.35fr_1fr] gap-7 mt-7">
        <section className="rounded-[18px] border border-line bg-surface shadow-card px-7 py-7">
          <div className="flex justify-between items-center">
            <h3 className="font-display text-base text-fg">Your day</h3>
            <span className="text-xs text-fg-3">{d.official?.start ? `${time(d.official.start)} → ${isToday && d.stillWorking && !checkedOut ? 'now' : time(d.official.end || d.lastOut)}` : ''}</span>
          </div>
          <Timeline pieces={d.pieces || []} isToday={isToday} />
          <AwayGroups pieces={d.pieces || []} />
          {tools.length > 0 && <p className="text-xs text-fg-3 mt-5">Tools today: {tools.join(' · ')}</p>}
        </section>
        <Overview rows={rows} today={data.date} d={d} />
      </div>

      {/* Confirm check-out: a dialog over the page, so nothing on the page moves. */}
      <AnimatePresence>
        {askOut && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setAskOut(false)}>
            <motion.div role="dialog" aria-modal="true" aria-labelledby="co-title" onClick={e => e.stopPropagation()}
              initial={{ scale: 0.95, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 8 }}
              className="w-full max-w-sm rounded-[18px] border border-line bg-surface shadow-card p-6">
              <h2 id="co-title" className="font-display text-xl text-fg">Check out now?</h2>
              <p className="text-sm text-fg-2 mt-2">You've worked <b className="text-fg font-medium">{hm(d.workMinutes)}</b> today{left ? <>, <b className="text-fg font-medium">{hm(left)}</b> short of the {Math.round(target / 60)}h day</> : ''}.</p>
              <p className="text-sm text-fg-2 mt-1">Your hours stop counting until you check in again.</p>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <button type="button" autoFocus className={`${btn} justify-center border border-line text-fg hover:bg-surface-2`} onClick={() => setAskOut(false)}>Not yet</button>
                <button type="button" className={`${btn} justify-center grad-brand text-white`} onClick={checkOut}><LogOut size={15} />Check out</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Undo an accidental check-out (10 seconds). */}
      <AnimatePresence>
        {undo && (
          <motion.div role="status" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
            className="fixed bottom-6 inset-x-0 mx-auto w-fit z-50 rounded-2xl bg-fg text-bg px-4 py-3 flex items-center gap-5 shadow-card">
            <span className="text-sm inline-flex items-center gap-2"><Pause size={14} fill="currentColor" />Checked out · hours paused</span>
            <button type="button" onClick={undoOut} className="inline-flex items-center gap-1 text-sm font-semibold text-violet"><Undo2 size={15} />Undo</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
