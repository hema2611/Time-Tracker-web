import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Search, ChevronRight, ChevronDown, ChevronsDownUp, X, Pencil, Trash2, CheckCircle2, Circle } from 'lucide-react'
import { api, fmtDate, toDate } from '../lib/api.js'
import { dur } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, Avatar, ConfirmDialog, DatePicker, useTableTools } from '../components/ui.jsx'
import AllotWorkForm from '../components/AllotWorkForm.jsx'
import { QuickTaskModal } from './WorkAllotment.jsx'

// Work Allotment overview: who has what today and where it stands.
// Workload is counted in tasks. Top: summary tiles + "needs attention"; below: list or matrix; click a person for details.

const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const ST = { // allotment status
  run: { label: 'In progress', c: 'var(--color-ok)' },
  pause: { label: 'Paused', c: 'var(--color-idle)' },
  idle: { label: 'Not started', c: 'var(--color-fg-3)', hollow: true },
  open: { label: 'Started', c: 'var(--color-violet)' },
  done: { label: 'Done', c: 'var(--color-fg-3)' },
}
const LOAD = { // workload by number of tasks
  no: { label: 'No work', c: 'var(--color-idle)', hollow: true },
  lt: { label: 'Light', c: 'var(--color-idle)' },
  bl: { label: 'Balanced', c: 'var(--color-ok)' },
  hv: { label: 'Heavy', c: 'var(--color-off)' },
}
const PRI = { high: ['High', 'var(--color-off)'], medium: ['Medium', 'var(--color-idle)'], low: ['Low', 'var(--color-fg-3)'] }
const CAP = 5 // line on the bar: a full day is about 5 tasks
const CARRY_STALE = 3 // a task carried this many days or more is flagged red (the API carries forward up to 7 days)
// Whole days between a past date (YYYY-MM-DD, local) and today.
const dayDiff = iso => { if (!iso) return 0; const d = toDate(iso); const t = new Date(); d.setHours(0, 0, 0, 0); t.setHours(0, 0, 0, 0); return Math.max(0, Math.round((t - d) / 86400000)) }
const hm = s => (s >= 60 ? dur(s) : '0m')
const clockT = v => (v ? toDate(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '')

const Dot = ({ c, hollow, pulse }) => (
  <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${pulse ? 'animate-pulse' : ''}`}
    style={hollow ? { border: `1.5px solid ${c}` } : { background: c }} />
)

// One person's allotment on one project (on one day).
function entryStatus(e) {
  const tasks = e.tasks || []
  const running = e.timer?.state === 'running' || tasks.some(t => t.timer?.state === 'running')
  const paused = !running && (e.timer?.state === 'paused' || tasks.some(t => t.timer?.state === 'paused'))
  if (running) return 'run'
  if (paused) return 'pause'
  if (e.eod || (tasks.length && tasks.every(t => t.completed))) return 'done'
  const worked = (e.project_seconds || 0) + (e.ticket_seconds || 0) > 0 || tasks.some(t => t.seconds > 0 || t.completed)
  return worked ? 'open' : 'idle'
}

export default function AllotOverview({ user, perms }) {
  const [date, setDate] = useState(todayISO())
  const [rows, setRows] = useState([])
  const [departments, setDepartments] = useState({})
  const [staff, setStaff] = useState([]) // everyone, for "no work" (only for people who see all allotments)
  const [loading, setLoading] = useState(true)
  const [F, setF] = useState({ q: '', dept: '', proj: '', attn: '', sort: 'att', view: 'list' })
  const [open, setOpen] = useState(null) // employee id in the side panel
  const [form, setForm] = useState(null) // { item } for AllotWorkForm
  const [quick, setQuick] = useState(null) // { a, i, people }
  const [confirming, setConfirming] = useState(null)
  const [undo, setUndo] = useState(null)
  const undoTimer = useRef(null)
  const isToday = date === todayISO()
  const seesAll = user?.role === 'admin' || !!perms.edit
  const set = (k, v) => setF(f => ({ ...f, [k]: f[k] === v && k === 'attn' ? '' : v }))

  const load = () => {
    setLoading(true)
    return api(`/work-allotments?date=${date}`).then(d => { setRows(d.allotments || []); setDepartments(d.departments || {}) })
      .catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [date])
  useEffect(() => { if (seesAll) api('/work-allotments/options').then(o => setStaff(o.employees || [])).catch(() => {}) }, [seesAll])
  useEffect(() => () => clearTimeout(undoTimer.current), [])

  // ---- People with their allotments ----
  const people = useMemo(() => {
    const me = String(user?.id ?? '')
    const map = new Map()
    const add = e => { if (!map.has(e.id)) map.set(e.id, { id: e.id, name: e.name, photo: e.photo, emp_no: e.emp_no, dept: e.department_id, entries: [] }); return map.get(e.id) }
    if (seesAll && isToday) for (const s of staff) if (String(s.user_id ?? '') !== me) add(s)
    for (const a of rows) for (const i of a.items) for (const e of i.employees) {
      if (String(e.user_id) === me) continue // the allotter's own work is on My Tasks
      const p = add(e)
      const tasks = (e.tasks || [])
      if (a.carry_over && !tasks.length) continue
      p.dept ??= a.department_id
      p.entries.push({ a, i, e, tasks, status: entryStatus(e), secs: (e.project_seconds || 0) + (e.ticket_seconds || 0) })
    }
    const deptOf = new Map(staff.map(s => [s.id, s.department_id]))
    return [...map.values()].map(p => {
      const tasks = p.entries.flatMap(en => en.tasks)
      const n = tasks.length, done = tasks.filter(t => t.completed).length
      const cls = !p.entries.length ? 'no' : n < 3 ? 'lt' : n <= CAP ? 'bl' : 'hv'
      const today = p.entries.filter(en => en.a.is_today)
      const carried = p.entries.filter(en => en.a.carry_over)
      return {
        ...p, dept: deptOf.get(p.id) ?? p.dept, n, done, cls, today,
        notStarted: p.entries.length > 0 && p.entries.every(en => en.status === 'idle'),
        carriedTasks: carried.reduce((s, en) => s + en.tasks.length, 0),
        carryDays: carried.reduce((m, en) => Math.max(m, dayDiff(en.a.allot_date)), 0),
        eodMissing: today.length > 0 && today.some(en => !en.e.eod),
        eodSent: today.length > 0 && today.every(en => en.e.eod),
        secs: p.entries.reduce((s, en) => s + en.secs, 0),
      }
    })
  }, [rows, staff, user?.id, seesAll, isToday])

  const projects = useMemo(() => [...new Map(rows.flatMap(a => a.items.map(i => [i.project_id, i.project_name]))).entries()].sort((x, y) => x[1].localeCompare(y[1])), [rows])
  const q = F.q.trim().toLowerCase()
  const base = people.filter(p => (!q || p.name.toLowerCase().includes(q) || p.entries.some(en => en.i.project_name.toLowerCase().includes(q) || en.tasks.some(t => t.text.toLowerCase().includes(q))))
    && (!F.dept || String(p.dept) === F.dept) && (!F.proj || p.entries.some(en => String(en.i.project_id) === F.proj)))
  const shown = base.filter(p => (!F.attn || (F.attn === 'ns' ? p.notStarted : F.attn === 'carry' ? p.carriedTasks > 0 : F.attn === 'eod' ? p.eodMissing : true)))
  const R = { no: 0, hv: 1, lt: 2, bl: 3 }
  shown.sort((x, y) => F.sort === 'name' ? x.name.localeCompare(y.name) : F.sort === 'hi' ? y.n - x.n : F.sort === 'lo' ? x.n - y.n
    : (R[x.cls] - R[y.cls]) || (y.notStarted - x.notStarted) || (y.n - x.n) || x.name.localeCompare(y.name))
  const nNS = base.filter(p => p.notStarted).length
  const nCarry = base.reduce((s, p) => s + p.carriedTasks, 0)
  const nEOD = base.filter(p => p.eodMissing).length
  const filtered = F.q || F.dept || F.proj || F.attn

  // ---- Actions ----
  const full = a => rows.find(r => r.id === a.id) || a
  const toBody = a => ({ department_id: a.department_id, items: a.items.map(i => ({ project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works })) })
  const editAllotment = a => { const f = full(a); setForm({ item: { id: f.id, ...toBody(f) } }) }
  const removePerson = (a, i, person) => {
    const f = full(a)
    const items = f.items.map(x => (x.id === i.id ? { ...x, employees: x.employees.filter(e => e.id !== person.id) } : x)).filter(x => x.employees.length)
    setConfirming({
      title: `Remove ${person.name} from ${i.project_name}?`,
      message: items.length ? `Their work on ${i.project_name} in this allotment is removed. Everyone else stays as is.` : 'They are the only person on this allotment, so the whole allotment is removed.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          if (!items.length) await api(`/work-allotments/${f.id}`, { method: 'DELETE' })
          else await api(`/work-allotments/${f.id}`, { method: 'PUT', body: { department_id: f.department_id, items: items.map(x => ({ project_id: x.project_id, employee_ids: x.employees.map(e => e.id), works: x.works })) } })
          toast.success(`${person.name} removed from ${i.project_name}.`); load()
        } catch (x) { toast.error(x.message) }
      },
    })
  }
  const saved = (r, isNew) => {
    setForm(null); load()
    if (!isNew) return
    setUndo(r); clearTimeout(undoTimer.current); undoTimer.current = setTimeout(() => setUndo(null), 8000)
  }
  const undoNow = async () => {
    const id = undo?.id; setUndo(null); clearTimeout(undoTimer.current)
    try { await api(`/work-allotments/${id}`, { method: 'DELETE' }); toast.success('Allotment undone.'); load() } catch (e) { toast.error(e.message) }
  }

  const person = open != null ? people.find(p => p.id === open) : null
  const seg = 'flex rounded-xl border border-line bg-surface p-0.5'
  const segBtn = on => `px-3.5 py-1.5 rounded-lg text-xs ${on ? 'bg-violet-tint text-violet-strong font-medium' : 'text-fg-2 hover:bg-surface-2'}`
  const sel = 'rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg outline-none focus:border-violet'

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-light text-[32px] text-fg leading-tight">Work Allotment</h1>
          <p className="text-fg-2 mt-0.5">What everyone has been given {isToday ? 'today' : `on ${fmtDate(date)}`}, and where it stands.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <DatePicker className="w-48" value={date} onChange={v => setDate(v || todayISO())} />
          {!isToday && <button onClick={() => setDate(todayISO())} className="text-sm font-medium text-violet hover:underline">Today</button>}
          {perms.create && <Button variant="primary" onClick={() => setForm({ item: null })}><Plus size={16} className="inline -mt-0.5 mr-1" />Allot work</Button>}
        </div>
      </div>

      {loading && !rows.length ? <Card className="mt-6 p-8 text-center text-fg-3">Loading…</Card> : <>
        {/* Needs attention */}
        <div className="flex flex-wrap items-center gap-2 mt-6">
          <span className="text-[10px] tracking-[0.18em] uppercase text-fg-3 font-medium mr-1">Needs attention</span>
          {nNS > 0 && (
            <button onClick={() => set('attn', 'ns')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm text-idle border-idle/30 bg-idle/10 hover:bg-idle/20 ${F.attn === 'ns' ? 'ring-2 ring-idle/30' : ''}`}><b className="font-semibold">{nNS}</b>{nNS === 1 ? 'person has' : 'people have'} work but {nNS === 1 ? "hasn't" : "haven't"} started</button>
          )}
          {nCarry > 0 && (
            <button onClick={() => set('attn', 'carry')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm text-off border-off/30 bg-off/10 hover:bg-off/20 ${F.attn === 'carry' ? 'ring-2 ring-off/30' : ''}`}><b className="font-semibold">{nCarry}</b>task{nCarry === 1 ? '' : 's'} carried over — re-plan or close</button>
          )}
          {isToday && nEOD > 0 && (
            <button onClick={() => set('attn', 'eod')}
              className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-sm text-fg-2 ${F.attn === 'eod' ? 'ring-2 ring-violet/25' : ''}`}><b className="font-semibold">{nEOD}</b>EOD not submitted yet</button>
          )}
          {!nNS && !nCarry && !(isToday && nEOD > 0) && <span className="text-sm text-ok">Nothing needs attention</span>}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5 mt-5">
          <label className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 min-w-[220px] text-fg-3 focus-within:border-violet">
            <Search size={15} /><input value={F.q} onChange={e => setF(f => ({ ...f, q: e.target.value }))} placeholder="Search people, projects or tasks" className="flex-1 bg-transparent py-2 text-sm text-fg outline-none" />
          </label>
          <select className={sel} value={F.dept} onChange={e => setF(f => ({ ...f, dept: e.target.value }))} aria-label="Department">
            <option value="">All departments</option>{Object.entries(departments).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
          <select className={sel} value={F.proj} onChange={e => setF(f => ({ ...f, proj: e.target.value }))} aria-label="Project">
            <option value="">All projects</option>{projects.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
          <select className={sel} value={F.sort} onChange={e => setF(f => ({ ...f, sort: e.target.value }))} aria-label="Sort">
            <option value="att">Needs attention first</option><option value="hi">Most tasks</option><option value="lo">Fewest tasks</option><option value="name">Name</option>
          </select>
          {filtered && <button onClick={() => setF(f => ({ ...f, q: '', dept: '', proj: '', attn: '' }))} className="text-xs font-medium text-violet hover:underline">Clear filters</button>}
          <span className="flex-1" />
          <span className="text-xs text-fg-3">Showing {shown.length} of {people.length} {people.length === 1 ? 'person' : 'people'}</span>
          <div className={seg}>{[['list', 'List'], ['matrix', 'Matrix']].map(([v, l]) => <button key={v} onClick={() => setF(f => ({ ...f, view: v }))} className={segBtn(F.view === v)}>{l}</button>)}</div>
        </div>

        {F.view === 'list'
          ? <ListView list={shown} onOpen={setOpen} isToday={isToday} />
          : <MatrixView list={shown} projects={F.proj ? projects.filter(([id]) => String(id) === F.proj) : projects} onOpen={setOpen} />}
      </>}

      {person && (
        <PersonPanel p={person} isToday={isToday} perms={perms} onClose={() => setOpen(null)}
          onEdit={editAllotment} onRemove={removePerson} onQuick={(a, i) => setQuick({ a, i, people: [person] })}
          onAllot={() => setForm({ item: null })} />
      )}
      {form && <AllotWorkForm item={form.item} onClose={() => setForm(null)} onSaved={r => saved(r, !form.item)} />}
      {quick && <QuickTaskModal a={quick.a} i={quick.i} people={quick.people} onClose={() => setQuick(null)} onSaved={() => { setQuick(null); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
      {undo && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-24 md:bottom-7 z-50 flex items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-xl">
          <Dot c="var(--color-ok)" />
          <span className="text-fg">Allotted {undo.projects} project{undo.projects === 1 ? '' : 's'} to {undo.people} {undo.people === 1 ? 'person' : 'people'}{undo.works ? ` with ${undo.works} task${undo.works === 1 ? '' : 's'}` : ''}.</span>
          <button onClick={undoNow} className="font-medium text-violet hover:underline">Undo</button>
        </div>
      )}
    </div>
  )
}

// ---- List: one row per person ----
const LIST_FILTERS = [
  p => `${p.name} ${p.emp_no || ''}`,
  { select: true, get: p => (p.cls === 'hv' ? 'Heavy' : LOAD[p.cls].label) },
  p => p.entries.map(en => en.i.project_name).join(' '),
  p => p.n,
  { select: true, get: p => (p.eod ? 'EOD sent' : 'EOD not yet') },
  null,
]
function ListView({ list, onOpen, isToday }) {
  const scale = Math.max(CAP * 1.35, ...list.map(p => p.n * 1.05), 1)
  const t = useTableTools(list, LIST_FILTERS)
  if (!list.length) return <Card className="mt-3.5 p-12 text-center text-fg-3">Nothing matches these filters.</Card>
  return (
    <Card className="mt-3.5 p-0 overflow-hidden">
      {t.toolbar}
      <div className={`hidden lg:grid lg:grid-cols-[1.3fr_2fr_2.2fr_.8fr_.9fr_20px] gap-4 items-center px-5 h-11 border-y border-line text-[10px] tracking-[0.18em] uppercase text-fg-3 font-medium`}>
        <span>Employee</span><span>Workload · line = {CAP} tasks</span><span>Allotted work</span><span>Tasks</span><span>EOD</span><span />
      </div>
      {t.open && <div className={`grid grid-cols-1 lg:grid-cols-[1.3fr_2fr_2.2fr_.8fr_.9fr_20px] gap-2 lg:gap-4 items-center px-5 py-2 border-b border-line`}>
        {['Employee', 'Workload', 'Allotted work', 'Tasks', 'EOD', ''].map((h, i) => <span key={i}>{t.field(i, h)}</span>)}
      </div>}
      {t.empty}
      {t.rows.map(p => {
        const c = LOAD[p.cls].c, more = p.entries.length - 2
        return (
          <button key={p.id} onClick={() => onOpen(p.id)}
            className="w-full text-left grid grid-cols-2 lg:grid-cols-[1.3fr_2fr_2.2fr_.8fr_.9fr_20px] gap-x-4 gap-y-3 items-center px-5 py-3.5 border-b border-line last:border-0 hover:bg-surface-2 transition">
            <span className="flex items-center gap-3 min-w-0">
              <Avatar photo={p.photo} name={p.name} size={34} />
              <span className="min-w-0"><b className="block font-medium text-fg truncate">{p.name}</b><small className="text-xs text-fg-3">{p.emp_no || ''}</small></span>
            </span>
            <span className="flex items-center gap-3.5 min-w-0">
              <span className="relative flex-1 h-2.5 rounded-full bg-surface-2 min-w-[80px]">
                <span className="block h-full rounded-full overflow-hidden relative transition-all" style={{ width: `${(p.n / scale) * 100}%`, background: c }}>
                  <i className="absolute inset-y-0 left-0" style={{ width: `${p.n ? (p.done / p.n) * 100 : 0}%`, background: `color-mix(in srgb, ${c} 32%, var(--color-surface-2))` }} />
                </span>
                <u className="absolute -top-1.5 -bottom-1.5 w-0.5 rounded bg-fg-3/70" style={{ left: `${(CAP / scale) * 100}%` }} />
              </span>
              <span className="flex flex-col min-w-[88px] leading-tight">
                <b className="font-mono font-normal text-sm text-fg">{p.entries.length ? `${p.n} task${p.n === 1 ? '' : 's'}` : '—'}</b>
                <em className="not-italic text-[11px] font-medium" style={{ color: c }}>{p.cls === 'hv' ? `Heavy +${p.n - CAP}` : LOAD[p.cls].label}</em>
              </span>
            </span>
            <span className="col-span-2 lg:col-span-1 flex flex-wrap gap-1.5 order-3 lg:order-none">
              {p.entries.length ? <>
                {p.entries.slice(0, 2).map(en => (
                  <span key={`${en.a.id}-${en.i.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs text-fg-2 max-w-full truncate" title={ST[en.status].label}>
                    <Dot c={ST[en.status].c} hollow={ST[en.status].hollow} pulse={en.status === 'run'} /><b className="font-medium text-fg">{en.i.project_name}</b>
                    {en.a.carry_over && (() => { const d = dayDiff(en.a.allot_date); return <em className={`not-italic text-[11px] ${d >= CARRY_STALE ? 'text-off' : 'text-idle'}`}>carried {d}d</em> })()}
                  </span>
                ))}
                {more > 0 && <span className="rounded-full border border-dashed border-line px-2.5 py-0.5 text-xs text-fg-2">+{more} more</span>}
              </> : <span className="rounded-full bg-idle/15 text-idle font-medium px-2.5 py-0.5 text-xs">No work allotted</span>}
            </span>
            <span className="font-mono text-[13px] text-fg">{p.n ? <>{p.done}/{p.n} <span className="text-[11px] text-fg-3">done</span></> : '—'}</span>
            <span>{!p.today.length || !isToday ? '' : p.eodSent
              ? <span className="rounded-full bg-ok/15 text-ok px-2.5 py-0.5 text-xs">EOD sent</span>
              : <span className="rounded-full bg-surface-2 text-fg-2 px-2.5 py-0.5 text-xs">EOD not yet</span>}</span>
            <ChevronRight size={16} className="hidden lg:block text-fg-3" />
          </button>
        )
      })}
      {t.pager && <div className="border-t border-line">{t.pager}</div>}
    </Card>
  )
}

// ---- Matrix: people × projects, tasks per cell, a dot per allotment ----
function MatrixView({ list, projects, onOpen }) {
  const filters = useMemo(() => [p => `${p.name} ${p.emp_no || ''}`,
    ...projects.map(([id]) => ({ select: true, get: p => (p.entries.some(en => en.i.project_id === id) ? 'Has work' : 'None') })),
    { select: true, get: p => (p.entries.length ? 'Has work' : 'No work') }], [projects])
  const t = useTableTools(list, filters)
  if (!list.length) return <Card className="mt-3.5 p-12 text-center text-fg-3">Nothing matches these filters.</Card>
  return (
    <Card className="mt-3.5 p-0 overflow-x-auto">
      {t.toolbar}
      <table className="w-full min-w-[640px] border-collapse">
        <thead><tr className="border-b border-line">
          <th className="px-5 py-3.5 text-left font-normal"><span className="text-[10px] tracking-[0.18em] uppercase text-fg-3 font-medium">Employee</span></th>
          {projects.map(([id, name]) => {
            const ppl = list.filter(p => p.entries.some(en => en.i.project_id === id)).length
            return <th key={id} className="px-5 py-3.5 text-left font-normal"><b className="block text-sm font-medium text-fg">{name}</b><small className="text-[11px] text-fg-3">{ppl} {ppl === 1 ? 'person' : 'people'}</small></th>
          })}
          <th />
        </tr>
        {t.open && <tr className="border-b border-line">{[['Employee'], ...projects.map(([, n]) => [n]), ['']].map(([h], i) => <th key={i} className="px-5 py-2 font-normal">{t.field(i, h)}</th>)}</tr>}
        </thead>
        <tbody>
          {t.rows.map(p => (
            <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
              <td className="px-5 py-3"><span className="flex items-center gap-3"><Avatar photo={p.photo} name={p.name} size={30} /><b className="font-medium text-fg">{p.name}</b></span></td>
              {projects.map(([id]) => {
                const ens = p.entries.filter(en => en.i.project_id === id)
                return <td key={id} className="px-5 py-3">{ens.length
                  ? <button onClick={() => onOpen(p.id)} className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1 min-w-[70px] hover:border-violet hover:bg-violet-tint">
                      <span className="flex gap-0.5">{ens.map(en => <Dot key={`${en.a.id}`} c={ST[en.status].c} hollow={ST[en.status].hollow} />)}</span>
                      <b className="font-mono font-normal text-[13px] text-fg">{ens.reduce((s, en) => s + en.tasks.length, 0)}</b>
                    </button>
                  : <span className="pl-3 text-fg-3">—</span>}</td>
              })}
              <td className="px-5 py-3">{p.entries.length ? '' : <span className="rounded-full bg-idle/15 text-idle font-medium px-2.5 py-0.5 text-xs">No work</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {t.empty}
      {t.pager && <div className="border-t border-line">{t.pager}</div>}
      <div className="px-5 py-2.5 text-xs text-fg-3 border-t border-line">Numbers show tasks. Dots show the status of each allotment.</div>
    </Card>
  )
}

// ---- Side panel: one person's allotments ----
function PersonPanel({ p, isToday, perms, onClose, onEdit, onRemove, onQuick, onAllot }) {
  const [tl, setTl] = useState({})
  const [collapsed, setCollapsed] = useState({})
  useEffect(() => { const k = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  const keys = p.entries.map(en => `${en.a.id}-${en.i.id}`)
  const allCollapsed = keys.length > 0 && keys.every(k => collapsed[k])
  const toggleAll = () => setCollapsed(allCollapsed ? {} : Object.fromEntries(keys.map(k => [k, true])))
  const byProject = new Map()
  for (const en of p.entries) byProject.set(en.i.project_id, [...(byProject.get(en.i.project_id) || []), en])
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50" onClick={onClose} />
      <aside className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-[640px] bg-surface border-l border-line overflow-y-auto px-6 py-6 rise" aria-label={`${p.name} details`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar photo={p.photo} name={p.name} size={42} />
            <div className="min-w-0">
              <h2 className="font-display font-light text-[26px] text-fg leading-tight truncate">{p.name}</h2>
              <p className="text-[13px] text-fg-3">
                {p.entries.length} allotment{p.entries.length === 1 ? '' : 's'} · {p.done} of {p.n} tasks done · {hm(p.secs)} · <b className="font-medium" style={{ color: LOAD[p.cls].c }}>{LOAD[p.cls].label}{p.cls !== 'no' ? ' load' : ''}</b>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {p.entries.length > 1 && (
              <button onClick={toggleAll} className="p-1.5 rounded-lg text-fg-3 hover:bg-surface-2 hover:text-fg" title={allCollapsed ? 'Expand all' : 'Collapse all'} aria-label={allCollapsed ? 'Expand all' : 'Collapse all'}><ChevronsDownUp size={18} /></button>
            )}
            <button onClick={onClose} className="p-1.5 rounded-lg text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label="Close"><X size={18} /></button>
          </div>
        </div>

        {!p.entries.length && (
          <div className="mt-6 rounded-2xl bg-surface-2 px-4 py-3.5"><b className="font-medium text-fg">No work allotted {isToday ? 'today' : 'on this day'}</b><p className="text-xs text-fg-3 mt-1">Allot something to get them started.</p></div>
        )}

        {[...byProject.values()].map(ens => (
          <div key={ens[0].i.project_id} className="mt-6">
            <h4 className="flex justify-between text-[13px] font-medium text-fg mb-1.5">{ens[0].i.project_name}<small className="font-normal text-fg-3">{ens[0].i.client_name || ''}</small></h4>
            {ens.map(en => {
              const k = `${en.a.id}-${en.i.id}`, st = ST[en.status], timeline = en.e.timeline || []
              return (
                <div key={k} className="rounded-2xl bg-surface-2 px-4 py-3.5 mb-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button onClick={() => setCollapsed(c => ({ ...c, [k]: !c[k] }))} className="-ml-1 p-0.5 rounded text-fg-3 hover:text-fg shrink-0" aria-label={collapsed[k] ? 'Expand allotment' : 'Collapse allotment'} aria-expanded={!collapsed[k]}>
                      <ChevronDown size={16} className={`transition-transform duration-200 ${collapsed[k] ? '-rotate-90' : ''}`} />
                    </button>
                    {en.a.carry_over
                      ? (() => { const d = dayDiff(en.a.allot_date); return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${d >= CARRY_STALE ? 'bg-off/15 text-off' : 'bg-idle/15 text-idle'}`}>Carried over · {d}d</span> })()
                      : <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs text-fg-2">Today</span>}
                    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ color: st.c, background: `color-mix(in srgb, ${st.c} 15%, transparent)` }}><Dot c={st.c} hollow={st.hollow} />{st.label}</span>
                    {collapsed[k] && en.tasks.length > 0 && <span className="font-mono text-[11px] text-fg-3">{en.tasks.filter(t => t.completed).length}/{en.tasks.length} done</span>}
                    <span className="ml-auto font-mono font-light text-sm text-fg-2">{hm(en.secs)}</span>
                    {en.a.can_edit && <>
                      <button onClick={() => onEdit(en.a)} className="p-1.5 rounded-lg text-fg-3 hover:bg-violet-tint hover:text-violet" title="Edit allotment"><Pencil size={14} /></button>
                      <button onClick={() => onRemove(en.a, en.i, p)} className="p-1.5 rounded-lg text-fg-3 hover:bg-off/10 hover:text-off" title={`Remove ${p.name} from this project`}><Trash2 size={14} /></button>
                    </>}
                  </div>
                  {!collapsed[k] && <>
                    <p className="text-xs text-fg-3 mt-2">Project {hm(en.e.project_seconds || 0)} · Tickets {hm(en.e.ticket_seconds || 0)} · {en.a.self_allotted ? 'Self-allotted' : `Allotted by ${en.a.created_by_name || '—'}`}</p>
                    <div className="flex justify-between text-[11px] tracking-[0.12em] uppercase text-fg-3 mt-3"><span>Tasks</span><span>{en.tasks.filter(t => t.completed).length}/{en.tasks.length} done</span></div>
                    {en.tasks.length ? en.tasks.map(t => (
                      <div key={t.id} className="flex items-center gap-2.5 py-2 border-t border-line text-[13px] mt-1.5 first-of-type:mt-1.5">
                        {t.completed ? <CheckCircle2 size={15} className="text-ok shrink-0" /> : <Circle size={15} className={`shrink-0 ${t.timer?.state === 'running' ? 'text-ok' : 'text-fg-3'}`} />}
                        <span className={`flex-1 min-w-0 ${t.completed ? 'line-through text-fg-3' : 'text-fg'}`}>{t.text}{t.self_added && <span className="ml-1.5 text-[11px] text-fg-3">(added by them)</span>}</span>
                        {t.seconds > 0 && <span className="font-mono text-[11px] text-fg-3">{hm(t.seconds)}</span>}
                        {PRI[t.priority] && <span className="rounded-full px-2 py-px text-[11px] font-medium" style={{ color: PRI[t.priority][1], background: `color-mix(in srgb, ${PRI[t.priority][1]} 15%, transparent)` }}>{PRI[t.priority][0]}</span>}
                      </div>
                    )) : <p className="text-xs text-fg-3 py-2 border-t border-line mt-1.5">No tasks. {p.name} can add their own from My Tasks.</p>}
                    {en.a.is_today && en.a.can_edit && <button onClick={() => onQuick(en.a, en.i)} className="mt-1.5 text-xs font-medium text-violet hover:underline">+ Task</button>}
                    <div>
                      <button onClick={() => setTl(x => ({ ...x, [k]: !x[k] }))} className="mt-1.5 text-xs font-medium text-violet hover:underline">
                        Timeline · {timeline.length ? `${timeline.length} entr${timeline.length === 1 ? 'y' : 'ies'}` : 'no activity yet'}
                      </button>
                      {tl[k] && timeline.length > 0 && (
                        <div className="mt-1.5 text-xs text-fg-2 font-mono font-light space-y-0.5">
                          {timeline.map((x, n) => <div key={n}>{clockT(x.started_at)} – {x.ended_at ? clockT(x.ended_at) : 'now'} · {x.kind === 'ticket' ? `${x.ticket_no} ${x.title}` : 'Project'} · {hm(x.seconds)}</div>)}
                        </div>
                      )}
                    </div>
                  </>}
                </div>
              )
            })}
          </div>
        ))}

        {isToday && p.today.length > 0 && (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3.5">
            <div><b className="font-medium text-fg">EOD report</b><p className="text-xs text-fg-3">{p.eodSent ? 'Submitted' : 'Not submitted yet'}</p></div>
          </div>
        )}
        {perms.create && isToday && <Button variant="primary" className="mt-5 w-full justify-center" onClick={onAllot}><Plus size={15} className="inline -mt-0.5 mr-1" />Allot more work</Button>}
      </aside>
    </>
  )
}
