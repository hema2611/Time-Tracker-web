import { useInstantTimer } from '../lib/instantTimer.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { askToStart, takeStart } from '../lib/startNext.js'
import {
  Plus, Pencil, Trash2, X, Copy, Building2, Briefcase,
  ListChecks, Play, Pause, Square, Timer, Ticket, ClipboardCheck, Send,
  CheckCircle2, Circle, AlertTriangle, Clock, ChevronDown, ChevronUp, Sparkles, RotateCcw,
} from 'lucide-react'
import { api, fmtDate, toDate } from '../lib/api.js'
import { dur, clock, StatusTag, fmtDT } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Input, Textarea, Modal, ConfirmDialog, Dropdown, MultiSelect, Avatar, DatePicker } from '../components/ui.jsx'
import { EodForm } from '../components/EodForm.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'
import AllotWorkForm from '../components/AllotWorkForm.jsx'

const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const blankItem = () => ({ key: Math.random().toString(36).slice(2), project_id: '', employee_ids: [], works: [{ text: '', priority: null }] })

const PRIORITY = {
  high:   { label: 'High',   bg: 'bg-red-50',    text: 'text-red-700',    border: 'border-red-200' },
  medium: { label: 'Medium', bg: 'bg-amber-50',  text: 'text-amber-700',  border: 'border-amber-200' },
  low:    { label: 'Low',    bg: 'bg-green-50',  text: 'text-green-700',  border: 'border-green-200' },
}
const PriorityBadge = ({ p }) => {
  if (!p || !PRIORITY[p]) return null
  const s = PRIORITY[p]
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold border ${s.bg} ${s.text} ${s.border}`}>{s.label}</span>
}
// Carry-over: a past day's allotment still pending today.
const CarryBadge = ({ date }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap">
    <Clock size={11} />From {date ? fmtDate(date) : 'an earlier day'}
  </span>
)

// My Tasks (/work-allotment): everyone, admins included, sees their own tasks here.
// The allotted-work list for allotters lives on the Work Allotment page (/allot-work, AdminView below).
// A reopened task's time, split per round (first round, then each reopen).
const STATUS_NAME = { completed: 'Completed', closed: 'Closed', in_progress: 'In Progress', not_started: 'Not started', returned: 'Returned', in_testing: 'In Testing', dev_completed: 'Work Completed' }
function TaskRounds({ rounds }) {
  if (!rounds || rounds.length < 2) return null
  return (
    <div className="mt-1.5 text-xs text-fg-3 space-y-0.5">
      <div className="font-semibold text-slate-600">Reopened {rounds.length - 1}× · time per round</div>
      {rounds.map(r => (
        <div key={r.n} className="flex flex-wrap gap-x-2">
          <span className="font-medium text-slate-700">{r.n ? `Reopen ${r.n}` : 'First round'}</span>
          <span className="tabular-nums font-semibold text-slate-700">{dur(r.seconds) || '0m'}</span>
          {r.n > 0 && <span>{fmtDT(r.at)} · {r.by || 'Someone'} · {STATUS_NAME[r.from] || r.from} → {STATUS_NAME[r.to] || r.to}</span>}
          {r.people.length > 0 && <span>· {r.people.map(p => `${p.name} ${dur(p.seconds) || '0m'}`).join(', ')}</span>}
        </div>
      ))}
    </div>
  )
}

export default function WorkAllotment() {
  const { user } = useAuth()
  if (user?.role === 'admin') return <Navigate to="/allot-work" replace /> // admins allot; they have no My Tasks
  return <MyTasksView user={user} />
}

// ============================================================
// ADMIN VIEW (Work Allotment)
// ============================================================
export function AdminView({ user }) {
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const [departments, setDepartments] = useState({}) // { id: name }
  const [scope, setScope] = useState('all')
  const [dept, setDept] = useState('') // department filter
  const [emp, setEmp] = useState('')
  const [date, setDate] = useState(todayISO())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)
  // Undo for a just-saved allotment (shown for a few seconds).
  const [undo, setUndo] = useState(null)
  const undoTimer = useRef(null)
  useEffect(() => () => clearTimeout(undoTimer.current), [])
  const showUndo = r => { setUndo(r); clearTimeout(undoTimer.current); undoTimer.current = setTimeout(() => setUndo(null), 8000) }
  const undoNow = async () => {
    const id = undo?.id; setUndo(null); clearTimeout(undoTimer.current)
    try { await api(`/work-allotments/${id}`, { method: 'DELETE' }); toast.success('Allotment undone.'); load() } catch (e) { toast.error(e.message) }
  }

  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.work_allotment || {})).catch(() => {}) }, [])

  const load = () => {
    setLoading(true)
    const q = new URLSearchParams({ ...(date && { date }), ...(dept && { department_id: dept }), ...(scope === 'mine' && { scope: 'mine' }) })
    return api(`/work-allotments?${q}`).then(d => { setRows(d.allotments); setDepartments(d.departments || {}) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [date, dept, scope])

  // Edit from the full allotment (rows), not the filtered list: that one hides my own row and the employee filter,
  // and saving it would drop those people from the project.
  const edit = shown => { const a = rows.find(r => r.id === shown.id) || shown; setEditing({ id: a.id, department_id: a.department_id, items: a.items.map(i => ({ project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works })) }) }
  const full = a => rows.find(r => r.id === a.id) || a // the unfiltered allotment, so hidden people are kept
  const removeFrom = (shown, item, person) => {
    const a = full(shown)
    const items = a.items.map(i => (i.id === item.id ? { ...i, employees: i.employees.filter(e => e.id !== person.id) } : i)).filter(i => i.employees.length)
    setConfirming({
      title: `Remove ${person.name} from ${item.project_name}?`,
      message: items.length ? `Their work on ${item.project_name} in this allotment is removed. Everyone else stays as is.` : 'They are the only person on this allotment, so the whole allotment is removed.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          if (!items.length) await api(`/work-allotments/${a.id}`, { method: 'DELETE' })
          else await api(`/work-allotments/${a.id}`, { method: 'PUT', body: { department_id: a.department_id, items: items.map(i => ({ project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works })) } })
          toast.success(`${person.name} removed from ${item.project_name}.`); load()
        } catch (e) { toast.error(e.message) }
      },
    })
  }
  const removeItem = (shown, item) => {
    const a = full(shown)
    const items = a.items.filter(i => i.id !== item.id)
    setConfirming({
      title: `Remove ${item.project_name} from this allotment?`,
      message: items.length ? `The works on ${item.project_name} for ${item.employees.map(e => e.name).join(', ')} are removed.` : 'It is the only project in this allotment, so the whole allotment is removed.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          if (!items.length) await api(`/work-allotments/${a.id}`, { method: 'DELETE' })
          else await api(`/work-allotments/${a.id}`, { method: 'PUT', body: { department_id: a.department_id, items: items.map(i => ({ project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works })) } })
          toast.success(`${item.project_name} removed.`); load()
        } catch (e) { toast.error(e.message) }
      },
    })
  }
  // Employee options for the filter: the full employee list (not only today's allotments).
  const [allEmps, setAllEmps] = useState([])
  useEffect(() => { api('/work-allotments/options').then(d => setAllEmps(d.employees || [])).catch(() => {}) }, [])
  const empOptions = useMemo(() => [
    { value: '', label: 'All employees' },
    ...allEmps.slice().sort((a, b) => a.name.localeCompare(b.name)).map(e => ({ value: e.id, label: e.emp_no ? `${e.name} (${e.emp_no})` : e.name })),
  ], [allEmps])

  // Admins monitor others: hide the admin's own works from "All allotments" (the "My work" scope still shows them),
  // and narrow to one employee when the filter is set.
  const visibleRows = useMemo(() => {
    const meUid = String(user?.id ?? '')
    const keep = e => (scope === 'mine' || String(e.user_id) !== meUid) && (!emp || String(e.id) === String(emp))
    return rows
      .map(a => ({ ...a, items: a.items.map(i => ({ ...i, employees: i.employees.filter(keep) })).filter(i => i.employees.length) }))
      .filter(a => a.items.length)
  }, [rows, scope, user?.id, emp])

  const remove = a => setConfirming({
    title: 'Remove this allotment?',
    message: `The ${departments[a.department_id] || 'No department'} allotment with ${a.items.length} project${a.items.length === 1 ? '' : 's'} will be removed.`,
    confirmLabel: 'Remove',
    onConfirm: async () => {
      try { await api(`/work-allotments/${a.id}`, { method: 'DELETE' }); toast.success('Allotment removed.'); load() }
      catch (e) { toast.error(e.message) }
    },
  })

  return (
    <div>
      <PageHeader title="Work Allotment" sub="Work allotted on projects, by employee."
        actions={perms.create && <Button variant="primary" onClick={() => setEditing({ id: null })}><Plus size={16} className="inline -mt-0.5 mr-1" />Allot work</Button>} />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <DatePicker className="w-52" value={date} onChange={v => setDate(v || todayISO())} />
        {date !== todayISO() && <button onClick={() => setDate(todayISO())} className="text-sm font-medium text-indigo-600 hover:underline">Back to today</button>}
        <Dropdown className="w-52" value={dept} onChange={setDept} placeholder="All departments"
          options={[{ value: '', label: 'All departments' }, ...Object.entries(departments).map(([v, label]) => ({ value: v, label }))]} />
        {scope === 'all' && <Dropdown className="w-56" value={emp} onChange={setEmp} placeholder="All employees" options={empOptions} />}
      </div>

      {loading ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : visibleRows.length === 0 ? (
          <Card className="p-10 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">{date === todayISO() ? (scope === 'all' ? 'No work allotted today.' : 'No work allotted to you today.') : `No allotments on ${fmtDate(date)}.`}</p>
            {perms.create && date === todayISO() && scope === 'all' && <p className="text-sm text-slate-400 mt-1">Use <b>Allot work</b> above.</p>}
          </Card>
        ) : <ByEmployee rows={visibleRows} departments={departments} onEdit={edit} onRemove={removeFrom} me={user} onChanged={load} />}

      {editing && <AllotWorkForm item={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={r => { const isNew = !editing.id; setEditing(null); load(); if (isNew) showUndo(r) }} />}
      {undo && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-24 md:bottom-7 z-50 flex items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-xl">
          <span className="w-2 h-2 rounded-full bg-ok" />
          <span className="text-fg">Allotted {undo.projects} project{undo.projects === 1 ? '' : 's'} to {undo.people} {undo.people === 1 ? 'person' : 'people'}{undo.works ? ` with ${undo.works} task${undo.works === 1 ? '' : 's'}` : ''}.</span>
          <button onClick={undoNow} className="font-medium text-violet hover:underline">Undo</button>
        </div>
      )}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </div>
  )
}

// ---- Task status (the testing pipeline) — chip + tab config ----
const TASK_STATUS = {
  not_started: { label: 'Not started', color: 'var(--t-fg-3)' },
  in_progress: { label: 'In Progress', color: 'var(--t-idle)' },
  dev_completed: { label: 'Work Completed', color: 'var(--t-away)' },
  in_testing: { label: 'In Testing', color: 'var(--t-violet)' },
  returned: { label: 'Returned', color: 'var(--t-off)' },
  completed: { label: 'Completed', color: 'var(--t-ok)' },
  closed: { label: 'Closed', color: 'var(--t-fg-3)' },
}
function TaskStatusChip({ status }) {
  const c = TASK_STATUS[status] || TASK_STATUS.not_started
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-surface-2" style={{ color: c.color }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: c.color }} />{c.label}
    </span>
  )
}
const TASK_TABS = [
  { v: '', label: 'All', line: 'border-violet' },
  { v: 'not_started', label: 'Not started', line: 'border-slate-400' },
  { v: 'in_progress', label: 'In Progress', line: 'border-amber-500' },
  { v: 'dev_completed', label: 'Work Completed', line: 'border-sky-500' },
  { v: 'in_testing', label: 'In Testing', line: 'border-violet' },
  { v: 'returned', label: 'Returned', line: 'border-rose-500' },
  { v: 'completed', label: 'Completed', line: 'border-emerald-500' },
]
// Tickets use their own vocabulary; map it onto the task-status tabs so both filter together.
const TICKET_TAB_KEY = { open: 'not_started', in_progress: 'in_progress', dev_completed: 'dev_completed', in_testing: 'in_testing', completed: 'completed', closed: 'completed' }
// Time scope: which days' work to show. Overdue is its own filter (carried-over, past-due work).
const SCOPES = [
  { v: 'all', label: 'All' },
  { v: 'today', label: 'Today' },
  { v: 'week', label: 'This week' },
  { v: 'month', label: 'This month' },
  { v: 'custom', label: 'Custom' },
  { v: 'overdue', label: 'Overdue' },
]
const SCOPE_EMPTY = { today: 'assigned to you today.', week: 'for this week.', month: 'for this month.', custom: 'in this range.', all: 'yet.', overdue: 'overdue — nicely done.' }
// Tab a task lands in after a status action; closed has no tab of its own.
const nextTab = (action, isQa) => ({ to_testing: 'in_testing', complete: isQa ? 'completed' : 'dev_completed', reopen: 'in_progress', qa_complete: 'completed', qa_return: 'returned' })[action]
const matchWork = (w, tab) => !tab || w.status === tab
const matchTicket = (t, tab) => !tab || TICKET_TAB_KEY[t.status] === tab
const projVisible = (proj, tab) => !tab
  || (proj.works || []).some(w => matchWork(w, tab))
  || (proj.overdue_items || []).some(it => it.works.some(w => matchWork(w, tab)))
  || (proj.tickets || []).some(t => matchTicket(t, tab))

// Testing team → return a task to the developer with a required reason.
function TaskReturnDialog({ task, onClose, onSubmit }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!note.trim()) { toast.error('Add a reason so the developer knows what to fix.'); return }
    setBusy(true)
    try { await onSubmit(note.trim()) } finally { setBusy(false) }
  }
  return (
    <Modal title="Return this task to the developer" sub="This sends it back as In Progress. The reason is saved on the task." onClose={busy ? () => {} : onClose} size="max-w-lg">
      <div className="p-5 space-y-3">
        <div className="text-sm text-fg-2">"{task.text}"</div>
        <Textarea rows={4} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Totals are still off on multi-currency rows — please re-check." />
        <div className="flex justify-end gap-2">
          <Button variant="default" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" onClick={submit} disabled={busy}>{busy ? 'Sending…' : 'Send back'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// ============================================================
// MY TASKS VIEW (non-admin)
// ============================================================
function MyTasksView({ user }) {
  const [tab, setTab] = useState('')
  const [scope, setScope] = useState('all')
  const [range, setRange] = useState({ from: '', to: '' }) // for the custom scope
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selfOpen, setSelfOpen] = useState(false)
  const [editWorksFor, setEditWorksFor] = useState(null)
  const [fetchedAt, setFetchedAt] = useState(() => Date.now())
  const [, tick] = useState(0)

  // After a status change, follow the item to its new tab (only when a tab is picked; All still shows it).
  const changed = next => { if (next && tab) setTab(next); load() }
  const load = () => {
    setLoading(true)
    const q = new URLSearchParams({ scope })
    if (scope === 'custom') { if (range.from) q.set('from', range.from); if (range.to) q.set('to', range.to) }
    return api(`/work-allotments/my-tasks?${q}`)
      .then(d => { setData(d); setFetchedAt(Date.now()) })
      .catch(e => toast.error(e.message))
      .finally(() => setLoading(false))
  }
  // Custom range only refetches once both ends are set.
  useEffect(() => { if (scope !== 'custom' || (range.from && range.to)) load() }, [scope, range.from, range.to])

  const anyRunning = data?.projects?.some(p => p.works.some(w => w.timer?.state === 'running'))
    || data?.projects?.some(p => p.tickets?.some(t => t.timer_state === 'running'))
    || data?.overdue?.some(item => item.works?.some(w => w.timer?.state === 'running'))
    || data?.orphan_tickets?.some(t => t.timer_state === 'running')
  useEffect(() => {
    if (!anyRunning) return
    const t = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [anyRunning])

  // Group by project. The Overdue scope shows the carried-over list; every other scope shows its dated items.
  const dataScope = data?.scope || 'today'
  const slim = !['today', 'all'].includes(dataScope) // week/month/custom render as slim lists (project is just a label)
  const projectGroups = useMemo(() => {
    if (!data) return []
    const map = new Map()
    if (dataScope === 'overdue') {
      for (const item of data.overdue || []) {
        if (!map.has(item.project_id)) {
          map.set(item.project_id, {
            project_id: item.project_id, project_name: item.project_name, client_name: item.client_name,
            project_seconds: item.project_seconds || 0, works: [], tickets: [], allotment_id: null, item_id: null, overdue_items: [],
          })
        }
        map.get(item.project_id).overdue_items.push(item)
      }
    } else {
      // One card per allotted item (project + day): keying by project dropped all but one day of the same project.
      for (const proj of data.projects || []) map.set(proj.item_id ?? `p${proj.project_id}`, { ...proj, overdue_items: [] })
    }
    return [...map.values()]
  }, [data, dataScope])

  // Status-tab counts across everything shown (tasks + carried-over + tickets).
  const counts = useMemo(() => {
    const c = { '': 0, not_started: 0, in_progress: 0, dev_completed: 0, in_testing: 0, returned: 0, completed: 0 }
    const addWork = w => { c['']++; if (c[w.status] != null) c[w.status]++ }
    const addTicket = t => { c['']++; const k = TICKET_TAB_KEY[t.status]; if (c[k] != null) c[k]++ }
    for (const p of projectGroups) {
      (p.works || []).forEach(addWork)
      ;(p.overdue_items || []).forEach(it => it.works.forEach(addWork))
      ;(p.tickets || []).forEach(addTicket)
    }
    ;(data?.orphan_tickets || []).forEach(addTicket)
    return c
  }, [projectGroups, data])

  const visibleGroups = projectGroups.filter(p => projVisible(p, tab))
  const visibleOrphans = (data?.orphan_tickets || []).filter(t => matchTicket(t, tab))
  const hasWork = projectGroups.length > 0 || data?.orphan_tickets?.length > 0
  const hasVisible = visibleGroups.length > 0 || visibleOrphans.length > 0

  return (
    <div>
      <PageHeader title="My Tasks" sub="Your work — start, test, hand off."
        actions={<Button variant="primary" onClick={() => setSelfOpen(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />Assign work</Button>} />

      {/* Time scope — which days' work to show; Overdue is its own filter. */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-surface-2">
          {SCOPES.map(s => {
            const on = scope === s.v
            return (
              <button key={s.v} type="button" onClick={() => setScope(s.v)} aria-pressed={on}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 transition-colors ${on ? 'bg-surface text-violet-strong shadow-sm' : 'text-fg-2 hover:text-fg'}`}>
                {s.label}
                {s.v === 'overdue' && (data?.overdue_count ?? 0) > 0 && (
                  <span className="min-w-[18px] text-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums bg-rose-100 text-rose-600">{data.overdue_count}</span>
                )}
              </button>
            )
          })}
        </div>
        {scope === 'custom' && (
          <div className="inline-flex items-center gap-2 text-sm">
            <input type="date" value={range.from} max={range.to || undefined} onChange={e => setRange(r => ({ ...r, from: e.target.value }))}
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-fg" />
            <span className="text-fg-3">to</span>
            <input type="date" value={range.to} min={range.from || undefined} onChange={e => setRange(r => ({ ...r, to: e.target.value }))}
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-fg" />
          </div>
        )}
      </div>

      {/* Status tabs — filter tasks and tickets by where they are in the pipeline. */}
      {!loading && hasWork && (
        <div className="flex flex-wrap gap-1 mb-4 border-b border-line">
          {TASK_TABS.map(t => {
            const on = tab === t.v
            return (
              <button key={t.v || 'all'} type="button" onClick={() => setTab(t.v)} aria-pressed={on}
                className={`relative -mb-px px-3.5 py-2.5 text-sm font-medium inline-flex items-center gap-2 border-b-2 transition-colors ${on ? `${t.line} text-fg` : 'border-transparent text-fg-2 hover:text-fg'}`}>
                {t.label}
                <span className={`min-w-[20px] text-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${on ? 'bg-violet-tint text-violet-strong' : 'bg-surface-2 text-fg-2 border border-line'}`}>{counts[t.v] || 0}</span>
              </button>
            )
          })}
        </div>
      )}

      {loading ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : !hasWork ? (
          <Card className="p-10 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">No work {SCOPE_EMPTY[dataScope] || 'here.'}</p>
            {['today', 'all'].includes(dataScope) && <p className="text-sm text-slate-400 mt-1">Working on something? Assign yourself work using the button above.</p>}
          </Card>
        ) : !hasVisible ? (
          <Card className="p-10 text-center">
            <ListChecks size={26} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">Nothing {tab ? `in ${(TASK_TABS.find(t => t.v === tab)?.label || '').toLowerCase()}` : 'here'} right now.</p>
          </Card>
        ) : (
          <div className="space-y-4">
            {visibleGroups.map(proj => (
              <ProjectCard key={proj.item_id ?? proj.project_id} proj={proj} tab={tab} slim={slim} fetchedAt={fetchedAt} onChanged={changed}
                onEditWorks={proj.item_id && proj.is_today ? () => setEditWorksFor({ aid: proj.allotment_id, pid: proj.project_id, item_id: proj.item_id, project_name: proj.project_name, works: proj.works.filter(w => w.self_added) }) : null} />
            ))}

            {visibleOrphans.length > 0 && (
              <OrphanTicketsCard tickets={visibleOrphans} fetchedAt={fetchedAt} onChanged={changed} />
            )}
          </div>
        )}

      {selfOpen && <SelfAllotForm onClose={() => setSelfOpen(false)} onSaved={() => { setSelfOpen(false); load() }} />}
      {editWorksFor && <EditWorksModal {...editWorksFor} onClose={() => setEditWorksFor(null)} onSaved={() => { setEditWorksFor(null); load() }} />}
    </div>
  )
}

// ---- Other Tickets Assigned to You — collapsible, collapsed by default ----
function OrphanTicketsCard({ tickets, fetchedAt, onChanged }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-4 py-3 border-b border-line flex items-center gap-2 cursor-pointer select-none" onClick={() => setExpanded(e => !e)}>
        <Ticket size={16} className="text-violet" />
        <span className="font-semibold text-fg">Other Tickets Assigned to You</span>
        <span className="shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums bg-violet-tint text-violet-strong border border-violet/30">
          {tickets.length} {tickets.length === 1 ? 'ticket' : 'tickets'}
        </span>
        <span className="flex-1" />
        {expanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
      </div>
      {expanded && (
        <div className="divide-y divide-line">
          {tickets.map(t => <TicketRow key={t.id} ticket={t} fetchedAt={fetchedAt} onChanged={onChanged} />)}
        </div>
      )}
    </Card>
  )
}

// ---- Project Card — groups today's tasks + overdue by date ----
function ProjectCard({ proj, tab, slim = false, fetchedAt, onChanged, onEditWorks }) {
  const [expanded, setExpanded] = useState(false)
  const [eodOpen, setEodOpen] = useState(false)
  // Apply the active status tab to this project's tasks, carried-over tasks and tickets.
  const works = (proj.works || []).filter(w => matchWork(w, tab))
  const overdueItems = (proj.overdue_items || [])
    .map(it => ({ ...it, works: it.works.filter(w => matchWork(w, tab)) }))
    .filter(it => it.works.length)
  const tickets = (proj.tickets || []).filter(t => matchTicket(t, tab))
  const hasToday = works.length > 0
  const hasOverdue = overdueItems.length > 0
  // How many items this project holds — shown on the collapsed header.
  const itemCount = works.length + overdueItems.reduce((n, it) => n + it.works.length, 0) + tickets.length
  // In a status-filtered view only the matching items matter, so the project is just a label —
  // no project timer, no expand/collapse, and no Add task / EOD (those belong to today's full list).
  const filtered = !!tab || slim
  const open = filtered || expanded

  return (
    <Card className="p-0 overflow-hidden">
      {/* Project header */}
      <div className={`flex items-center gap-3 px-4 py-3 border-b border-slate-200 ${filtered ? '' : 'cursor-pointer select-none'}`} onClick={filtered ? undefined : () => setExpanded(e => !e)}>
        <span className="w-9 h-9 rounded-xl grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Briefcase size={17} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800 truncate">{proj.project_name}</span>
            {!filtered && itemCount > 0 && (
              <span className="shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums bg-violet-tint text-violet-strong border border-violet/30">
                {itemCount} {itemCount === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>
          {(proj.client_name || (proj.allotment_date && !proj.is_today)) && <div className="text-xs text-slate-500">{[proj.client_name, proj.allotment_date && !proj.is_today && `Allotted ${fmtDate(proj.allotment_date)}`].filter(Boolean).join(' · ')}</div>}
        </div>
        {!filtered && (
          <div className="flex items-center gap-3 shrink-0">
            {(() => {
              // Today's time on this project; counts up while any of its tasks (today's or carried over) or tickets runs.
              const anyRunning = proj.works?.some(w => w.timer?.state === 'running') || proj.tickets?.some(t => t.timer_state === 'running')
                || proj.overdue_items?.some(it => it.works?.some(w => w.timer?.state === 'running'))
              const liveProjectSecs = proj.project_seconds + (anyRunning ? Math.floor((Date.now() - fetchedAt) / 1000) : 0)
              return <span className={`font-mono text-lg font-bold tabular-nums ${anyRunning ? 'text-green-500' : 'text-indigo-700'}`}>{clock(liveProjectSecs)}</span>
            })()}
            {expanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
          </div>
        )}
      </div>

      {open && (
        <div>
          {/* Project allotted today with no tasks yet: the person adds their own */}
          {!hasToday && proj.is_today && !tab && (
            <div className="px-4 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
              <span className="text-sm text-slate-500">No tasks on this project yet. Add what you'll work on.</span>
              <div className="flex items-center gap-3">
                {onEditWorks && <Button size="sm" variant="primary" onClick={onEditWorks}><Plus size={13} className="inline -mt-0.5 mr-1" />Add task</Button>}
                {proj.eod_submitted
                  ? <span className="text-xs text-green-600 inline-flex items-center gap-1"><ClipboardCheck size={12} />EOD submitted</span>
                  : <button onClick={() => setEodOpen(true)} className="text-xs text-green-700 hover:underline inline-flex items-center gap-1"><ClipboardCheck size={12} />Submit EOD</button>}
              </div>
            </div>
          )}

          {/* TODAY's tasks */}
          {hasToday && (
            <div>
              {!filtered && (
                <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Today</span>
                  <div className="flex items-center gap-3">
                    {proj.is_today && (proj.eod_submitted
                      ? <span className="text-xs text-green-600 inline-flex items-center gap-1"><ClipboardCheck size={12} />EOD submitted</span>
                      : <button onClick={() => setEodOpen(true)} className="text-xs text-green-700 hover:underline inline-flex items-center gap-1"><ClipboardCheck size={12} />Submit EOD</button>
                    )}
                    {onEditWorks && (
                      <Button size="sm" variant="primary" onClick={onEditWorks}><Plus size={13} className="inline -mt-0.5 mr-1" />Add task</Button>
                    )}
                  </div>
                </div>
              )}
              <div className="divide-y divide-slate-100">
                {works.map(task => (
                  <TaskRow key={task.id} task={task} aid={proj.allotment_id} pid={proj.project_id} itemId={proj.item_id} fetchedAt={fetchedAt} onChanged={onChanged} />
                ))}
              </div>
            </div>
          )}

          {/* OVERDUE tasks grouped by date */}
          {hasOverdue && overdueItems.map(item => (
            <div key={`${item.allotment_id}-${item.item_id}`}>
              <div className="px-4 py-1.5 bg-amber-50/70 border-b border-amber-100 border-t border-t-amber-100 flex items-center gap-2">
                <AlertTriangle size={12} className="text-amber-500 shrink-0" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">From {fmtDate(item.allotment_date)}</span>
              </div>
              <div className="divide-y divide-amber-50">
                {item.works.map(task => (
                  <OverdueTaskRow key={task.id} task={task} aid={item.allotment_id} pid={item.project_id} itemId={item.item_id} fetchedAt={fetchedAt} onChanged={onChanged} />
                ))}
              </div>
            </div>
          ))}

          {/* Tickets for this project */}
          {tickets.length > 0 && (
            <div className="border-t border-slate-100 bg-violet-tint/40">
              <div className="px-4 py-2 flex items-center gap-1.5">
                <Ticket size={13} className="text-violet" />
                <span className="text-xs font-semibold uppercase tracking-wide text-violet-strong">Tickets</span>
              </div>
              <div className="divide-y divide-line">
                {tickets.map(t => <TicketRow key={t.id} ticket={t} fetchedAt={fetchedAt} onChanged={onChanged} />)}
              </div>
            </div>
          )}
        </div>
      )}
      {eodOpen && proj.allotment_id && (
        <EodDialog
          a={{ id: proj.allotment_id, is_today: true }}
          i={{ id: proj.item_id, project_id: proj.project_id, project_name: proj.project_name }}
          onClose={() => setEodOpen(false)}
          onDone={() => { setEodOpen(false); onChanged() }}
        />
      )}
    </Card>
  )
}

// ---- Single task row ----
const ASK_TASK = {
  start: { title: 'Start this task?', text: 'Time starts counting. Only one task can run at a time.', btn: 'Start' },
  pause: { title: 'Pause the task?', text: 'Time stops until you resume.', btn: 'Pause' },
  resume: { title: 'Resume the task?', text: 'Time starts counting again.', btn: 'Resume' },
  stop: { title: 'Stop the task?', text: 'Time saved. You can start it again later today.', btn: 'Stop' },
}

function TaskRow({ task, aid, pid, itemId, fetchedAt, onChanged }) {
  const { user } = useAuth()
  const isQa = !!user?.isQa
  const [asking, setAsking] = useState(null)
  const [doneAsk, setDoneAsk] = useState(false)
  const [returnAsk, setReturnAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const { state: srvState, auto_paused } = task.timer || { state: 'idle', auto_paused: false }
  const it = useInstantTimer(srvState, task.seconds, fetchedAt)
  const state = it.state
  const running = state === 'running'
  const status = task.status || 'not_started'
  const completed = status === 'completed' || status === 'closed'
  const liveSeconds = it.live
  // Just created (here or elsewhere)? Open the Start dialog for it.
  useEffect(() => {
    if (!completed && state === 'idle' && takeStart(p => (p.kind === 'task' && p.wid === task.id && (!p.aid || p.aid === aid)) || (p.kind === 'alloc' && p.aid === aid))) setAsking('start')
  }, [])

  const act = async action => {
    setBusy(true)
    it.mark(action)
    try {
      await api(`/work-allotments/${aid}/projects/${pid}/tasks/${task.id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Task ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      onChanged()
    } catch (e) { it.undo(); toast.error(e.message); if (e.status === 409) onChanged() } finally { setBusy(false) }
  }

  // Pipeline transitions: dev (to_testing / complete / reopen) + testing team (qa_*).
  const statusAct = async (action, reason) => {
    setBusy(true)
    try {
      await api(`/work-allotments/items/${itemId}/tasks/${task.id}/status`, { method: 'POST', body: { action, ...(reason && { reason }) } })
      toast.success({ to_testing: 'Moved to testing.', complete: 'Task completed.', reopen: 'Task reopened.', qa_complete: 'Marked completed.', qa_return: 'Sent back to the developer.', qa_close: 'Task closed.' }[action])
      setDoneAsk(false); setReturnAsk(false); onChanged(nextTab(action, isQa))
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const qaInTesting = isQa && status === 'in_testing'
  const devActive = ['not_started', 'in_progress', 'returned'].includes(status)
  const showTimer = devActive || qaInTesting

  return (
    <div className={`px-4 py-3 ${completed ? 'bg-slate-50/40' : ''} ${status === 'returned' ? 'border-l-[3px] border-l-rose-400' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-0">
          <span className={`text-sm ${completed ? 'text-slate-500' : 'text-slate-800'}`}>{task.text}</span>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <TaskStatusChip status={status} />
            <PriorityBadge p={task.priority} />
            {liveSeconds > 0 && (
              <span className={`text-xs tabular-nums font-mono font-semibold ${running ? 'text-green-700' : 'text-slate-500'}`}>
                {running && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 mb-0.5" />}
                {clock(liveSeconds)}
              </span>
            )}
            {state === 'paused' && !auto_paused && <span className="text-xs text-amber-600">Paused</span>}
            {state === 'paused' && auto_paused && <span className="text-xs text-amber-600">Paused for ticket</span>}
            {status === 'completed' && task.tested_by_name && <span className="text-xs text-fg-3">tested by {task.tested_by_name}</span>}
          </div>
          {status === 'returned' && task.returned_reason && (
            <div className="mt-1.5 text-xs text-rose-600 bg-rose-50 rounded-md px-2 py-1 inline-flex items-start gap-1.5">
              <RotateCcw size={12} className="mt-0.5 shrink-0" /><span>Sent back: {task.returned_reason}</span>
            </div>
          )}
          <TaskRounds rounds={task.rounds} />
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {showTimer && state === 'idle' && <Button size="sm" variant="primary" onClick={() => setAsking('start')} disabled={busy}><Play size={12} className="mr-1" />{qaInTesting ? 'Start testing' : 'Start'}</Button>}
          {showTimer && running && <Button size="sm" onClick={() => setAsking('pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
          {showTimer && state === 'paused' && !auto_paused && <Button size="sm" variant="primary" onClick={() => setAsking('resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
          {showTimer && state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}

          {qaInTesting ? (
            <>
              <Button size="sm" variant="danger" onClick={() => setReturnAsk(true)} disabled={busy}><RotateCcw size={12} className="mr-1" />Return</Button>
              <Button size="sm" variant="primary" onClick={() => statusAct('qa_complete')} disabled={busy}><CheckCircle2 size={13} className="mr-1" />Completed</Button>
              <Button size="sm" onClick={() => statusAct('qa_close')} disabled={busy}>Close</Button>
            </>
          ) : status === 'in_testing' ? (
            <span className="text-xs text-fg-3 px-2 py-1.5">Waiting on testing team…</span>
          ) : status === 'dev_completed' ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => statusAct('reopen')} disabled={busy}><RotateCcw size={13} className="mr-1" />Reopen</Button>
              <Button size="sm" variant="primary" onClick={() => statusAct('to_testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>
            </>
          ) : completed ? (
            <Button size="sm" variant="ghost" onClick={() => statusAct('reopen')} disabled={busy}><RotateCcw size={13} className="mr-1" />Reopen</Button>
          ) : (<>
            {/* Move to testing = done + handed to testing; Mark completed first is optional. A tester's own task just completes. */}
            <Button size="sm" variant={isQa ? 'primary' : 'default'} onClick={() => setDoneAsk(true)} disabled={busy}><Circle size={13} className="mr-1" />Mark completed</Button>
            {!isQa && <Button size="sm" variant="primary" onClick={() => statusAct('to_testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>}
          </>)}
        </div>
      </div>
      {asking && <ConfirmDialog title={ASK_TASK[asking].title} message={`"${task.text}": ${ASK_TASK[asking].text}`} confirmLabel={ASK_TASK[asking].btn} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
      {doneAsk && <ConfirmDialog title="Mark your work completed?"
        message={`"${task.text}" will be marked completed by you${running ? ' and its running timer will stop' : ''}.${isQa ? '' : ' Next, move it to the testing team to verify.'}`}
        confirmLabel="Mark completed" tone="warn"
        onConfirm={() => statusAct('complete')} onClose={() => setDoneAsk(false)} />}
      {returnAsk && <TaskReturnDialog task={task} onClose={() => setReturnAsk(false)} onSubmit={reason => statusAct('qa_return', reason)} />}
    </div>
  )
}

// ---- Ticket row in My Tasks ----
function TicketRow({ ticket, fetchedAt, onChanged }) {
  const { user } = useAuth()
  const [asking, setAsking] = useState(null)
  const [busy, setBusy] = useState(false)
  const it = useInstantTimer(ticket.timer_state || 'idle', ticket.seconds, fetchedAt)
  const state = it.state
  const running = state === 'running'
  const liveSeconds = it.live
  useEffect(() => { if (state === 'idle' && takeStart(p => p.kind === 'ticket' && Number(p.id) === Number(ticket.id))) setAsking('start') }, [])
  const status = ticket.status
  const isQa = !!user?.isQa

  const act = async action => {
    setBusy(true)
    it.mark(action)
    try {
      await api(`/tickets/${ticket.id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Ticket timer ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      onChanged()
    } catch (e) { it.undo(); toast.error(e.message); if (e.status === 409) onChanged() } finally { setBusy(false) }
  }

  const moveTo = async (to, label) => {
    setBusy(true)
    try { await api(`/tickets/${ticket.id}/status`, { method: 'POST', body: { status: to } }); toast.success(`${ticket.ticket_no} moved to ${label}.`); onChanged(TICKET_TAB_KEY[to]) }
    catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="px-4 py-3 flex items-center gap-3">
      <Link to={`/tickets/${ticket.id}`}
        className="inline-flex items-center gap-1 rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold hover:underline shrink-0">
        <Ticket size={11} />{ticket.ticket_no}
      </Link>
      <div className="flex-1 min-w-0">
        <span className="text-sm text-slate-800 truncate block">{ticket.title}</span>
        <div className="flex items-center gap-2 mt-0.5">
          <span className={`text-xs font-mono tabular-nums font-semibold ${running ? 'text-green-700' : 'text-slate-500'}`}>
            {running && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 mb-0.5" />}
            {clock(liveSeconds)}
          </span>
          {state === 'paused' && <span className="text-xs text-amber-600">Paused</span>}
          <StatusTag status={status} />
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
        {(() => {
          const qaInTesting = isQa && status === 'in_testing'
          const devActive = ['open', 'in_progress'].includes(status)
          // Timer only while it's being worked (dev), or whenever one is actually running (so it can be stopped).
          const showTimer = devActive || qaInTesting
          return <>
            {showTimer && state === 'idle' && <Button size="sm" variant="primary" onClick={() => setAsking('start')} disabled={busy}><Play size={12} className="mr-1" />{qaInTesting ? 'Start testing' : 'Start'}</Button>}
            {running && <Button size="sm" onClick={() => setAsking('pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
            {showTimer && state === 'paused' && <Button size="sm" variant="primary" onClick={() => setAsking('resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
            {state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}

            {/* Developer: Move to testing means done + handed over; Mark completed first is optional. */}
            {devActive && !isQa && <>
              <Button size="sm" onClick={() => moveTo('dev_completed', 'Work Completed')} disabled={busy}><Circle size={13} className="mr-1" />Mark completed</Button>
              <Button size="sm" variant="primary" onClick={() => moveTo('in_testing', 'In Testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>
            </>}
            {status === 'dev_completed' && !isQa && <>
              <Button size="sm" variant="ghost" onClick={() => moveTo('in_progress', 'In Progress')} disabled={busy}><RotateCcw size={12} className="mr-1" />Reopen</Button>
              <Button size="sm" variant="primary" onClick={() => moveTo('in_testing', 'In Testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>
            </>}
            {status === 'in_testing' && !isQa && <span className="text-xs text-fg-3 px-2 py-1.5">Waiting on testing team…</span>}
            {/* QA / testing team: pass it or send it back to development. */}
            {qaInTesting && <>
              <Button size="sm" variant="danger" onClick={() => moveTo('in_progress', 'In Progress')} disabled={busy}><RotateCcw size={12} className="mr-1" />Return</Button>
              <Button size="sm" variant="primary" onClick={() => moveTo('completed', 'Completed')} disabled={busy}><CheckCircle2 size={12} className="mr-1" />Passed</Button>
            </>}
            {status === 'completed' && <span className="text-xs text-fg-3 px-2 py-1.5">{ticket.source === 'client' ? 'With client to close…' : 'Completed'}</span>}
          </>
        })()}
      </div>
      {asking && <ConfirmDialog title={`${asking.charAt(0).toUpperCase() + asking.slice(1)} ticket timer?`} message={`${ticket.ticket_no}: ${ticket.title}`} confirmLabel={asking.charAt(0).toUpperCase() + asking.slice(1)} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
    </div>
  )
}

// ---- Overdue task row (inside ProjectCard, past incomplete tasks) ----
function OverdueTaskRow({ task, aid, pid, itemId, fetchedAt, onChanged }) {
  const { user } = useAuth()
  const isQa = !!user?.isQa
  const [asking, setAsking] = useState(null)
  const [doneAsk, setDoneAsk] = useState(false)
  const [returnAsk, setReturnAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const { state: srvState, auto_paused } = task.timer || { state: 'idle', auto_paused: false }
  const it = useInstantTimer(srvState, task.seconds, fetchedAt)
  const state = it.state
  const running = state === 'running'
  const status = task.status || 'not_started'
  const completed = status === 'completed' || status === 'closed'
  const liveSeconds = it.live

  const act = async action => {
    setBusy(true)
    it.mark(action)
    try {
      await api(`/work-allotments/${aid}/projects/${pid}/tasks/${task.id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Task ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      onChanged()
    } catch (e) { it.undo(); toast.error(e.message); if (e.status === 409) onChanged() } finally { setBusy(false) }
  }

  const statusAct = async (action, reason) => {
    setBusy(true)
    try {
      await api(`/work-allotments/items/${itemId}/tasks/${task.id}/status`, { method: 'POST', body: { action, ...(reason && { reason }) } })
      toast.success({ to_testing: 'Moved to testing.', complete: 'Task completed.', reopen: 'Task reopened.', qa_complete: 'Marked completed.', qa_return: 'Sent back to the developer.', qa_close: 'Task closed.' }[action])
      setDoneAsk(false); setReturnAsk(false); onChanged(nextTab(action, isQa))
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const qaInTesting = isQa && status === 'in_testing'
  const devActive = ['not_started', 'in_progress', 'returned'].includes(status)
  const showTimer = devActive || qaInTesting

  return (
    <div className={`px-4 py-2.5 ${status === 'returned' ? 'border-l-[3px] border-l-rose-400' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-0">
          <span className="text-sm text-slate-700">{task.text}</span>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <TaskStatusChip status={status} />
            <PriorityBadge p={task.priority} />
            {liveSeconds > 0 && (
              <span className={`text-xs tabular-nums font-mono font-semibold ${running ? 'text-green-700' : 'text-slate-500'}`}>
                {running && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 mb-0.5" />}
                {clock(liveSeconds)}
              </span>
            )}
            {state === 'paused' && <span className="text-xs text-amber-600">{auto_paused ? 'Paused for ticket' : 'Paused'}</span>}
          </div>
          {status === 'returned' && task.returned_reason && (
            <div className="mt-1.5 text-xs text-rose-600 bg-rose-50 rounded-md px-2 py-1 inline-flex items-start gap-1.5">
              <RotateCcw size={12} className="mt-0.5 shrink-0" /><span>Sent back: {task.returned_reason}</span>
            </div>
          )}
          <TaskRounds rounds={task.rounds} />
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {showTimer && state === 'idle' && <Button size="sm" variant="primary" onClick={() => setAsking('start')} disabled={busy}><Play size={12} className="mr-1" />{qaInTesting ? 'Start testing' : 'Start'}</Button>}
          {showTimer && running && <Button size="sm" onClick={() => setAsking('pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
          {showTimer && state === 'paused' && !auto_paused && <Button size="sm" variant="primary" onClick={() => setAsking('resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
          {showTimer && state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}

          {qaInTesting ? (
            <>
              <Button size="sm" variant="danger" onClick={() => setReturnAsk(true)} disabled={busy}><RotateCcw size={12} className="mr-1" />Return</Button>
              <Button size="sm" variant="primary" onClick={() => statusAct('qa_complete')} disabled={busy}><CheckCircle2 size={13} className="mr-1" />Completed</Button>
              <Button size="sm" onClick={() => statusAct('qa_close')} disabled={busy}>Close</Button>
            </>
          ) : status === 'in_testing' ? (
            <span className="text-xs text-fg-3 px-2 py-1.5">Waiting on testing team…</span>
          ) : status === 'dev_completed' ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => statusAct('reopen')} disabled={busy}><RotateCcw size={13} className="mr-1" />Reopen</Button>
              <Button size="sm" variant="primary" onClick={() => statusAct('to_testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>
            </>
          ) : completed ? (
            <Button size="sm" variant="ghost" onClick={() => statusAct('reopen')} disabled={busy}><RotateCcw size={13} className="mr-1" />Reopen</Button>
          ) : (<>
            {/* Move to testing = done + handed to testing; Mark completed first is optional. A tester's own task just completes. */}
            <Button size="sm" variant={isQa ? 'primary' : 'default'} onClick={() => setDoneAsk(true)} disabled={busy}><Circle size={13} className="mr-1" />Mark completed</Button>
            {!isQa && <Button size="sm" variant="primary" onClick={() => statusAct('to_testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>}
          </>)}
        </div>
      </div>
      {asking && <ConfirmDialog title={ASK_TASK[asking].title} message={`"${task.text}": ${ASK_TASK[asking].text}`} confirmLabel={ASK_TASK[asking].btn} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
      {doneAsk && <ConfirmDialog title="Mark your work completed?"
        message={`"${task.text}" will be marked completed by you${running ? ' and its running timer will stop' : ''}.${isQa ? '' : ' Next, move it to the testing team to verify.'}`}
        confirmLabel="Mark completed" tone="warn"
        onConfirm={() => statusAct('complete')} onClose={() => setDoneAsk(false)} />}
      {returnAsk && <TaskReturnDialog task={task} onClose={() => setReturnAsk(false)} onSubmit={reason => statusAct('qa_return', reason)} />}
    </div>
  )
}

// ---- Edit Works Modal (non-admin edits their own works) ----
function EditWorksModal({ aid, pid, item_id, project_name, works: initWorks, onClose, onSaved }) {
  const [works, setWorks] = useState(() => [...initWorks.map(w => ({ ...w, key: w.id || Math.random().toString(36).slice(2) })), { key: 'new', text: '', priority: null }])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const newId = () => Math.random().toString(36).slice(2, 8)

  const set = (k, field, val) => setWorks(ws => ws.map(w => (w.key === k ? { ...w, [field]: val } : w)))
  const add = () => setWorks(ws => [...ws, { key: newId(), id: newId(), text: '', priority: null }])
  const remove = k => setWorks(ws => ws.length > 1 ? ws.filter(w => w.key !== k) : [{ key: 'new', text: '', priority: null }])

  const submit = async e => {
    e.preventDefault()
    const filled = works.filter(w => w.text.trim())
    if (!filled.length && !initWorks.length) { setErr('Add at least one task.'); return }
    setBusy(true)
    try {
      const r = await api(`/work-allotments/items/${item_id}/works`, { method: 'PUT', body: { works: filled.map(w => ({ id: w.id, text: w.text, priority: w.priority })) } })
      const old = new Set(initWorks.map(w => w.id))
      const added = (r?.works || []).find(w => !old.has(w.id))
      if (added) askToStart({ kind: 'task', aid, wid: added.id })
      toast.success('Tasks updated.'); onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title={`My tasks — ${project_name}`} sub="Add your own tasks on this project. Tasks given to you by the allotter stay as they are." onClose={onClose} size="max-w-lg">
      <form onSubmit={submit} noValidate className="p-5 space-y-3">
        {works.map((w, i) => w.completed ? (
          <div key={w.key} className="flex items-start gap-2">
            <span className="mt-2.5 text-xs text-slate-400 tabular-nums w-5 text-right">{i + 1}.</span>
            <div className="flex-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-surface-2 px-3 py-2">
              <CheckCircle2 size={15} className="text-green-600 shrink-0" />
              <span className="flex-1 min-w-0 text-sm text-slate-500">{w.text}</span>
              <span className="text-[11px] font-medium text-green-600 shrink-0">Completed · locked</span>
            </div>
          </div>
        ) : (
          <div key={w.key} className="flex items-start gap-2">
            <span className="mt-2.5 text-xs text-slate-400 tabular-nums w-5 text-right">{i + 1}.</span>
            <div className="flex-1 space-y-1.5">
              <Input value={w.text} onChange={e => set(w.key, 'text', e.target.value)} placeholder="Task description" maxLength={500} autoFocus={w.key === 'new'}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
            </div>
            <button type="button" onClick={() => remove(w.key)} className="mt-2 p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
          </div>
        ))}
        <button type="button" onClick={add} className="text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add task</button>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save tasks'}</Button>
        </div>
      </form>
    </Modal>
  )
}

// ============================================================
// ADMIN: AllotForm, ByEmployee, ByProject, ProjectWork
// ============================================================
// One day's allotment for a project: a collapsed summary row that expands to the full detail.
function DateEntry({ a, i, employees, departments, me, onEdit, onRemove, onChanged, showNames }) {
  const [open, setOpen] = useState(false)
  const [quick, setQuick] = useState(false)
  const [, tick] = useState(0)
  const Icon = Building2
  // Live-tick the summary total while any timer (project or ticket) is still open.
  const anyLive = employees.some(e => e.timer?.state === 'running' || (e.timeline || []).some(x => !x.ended_at))
  useEffect(() => { if (!anyLive) return; const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) }, [anyLive])
  const fetchedAt = useMemo(() => Date.now(), [employees])
  const elapsed = Math.floor((Date.now() - fetchedAt) / 1000)
  const total = employees.reduce((n, e) => n + (e.project_seconds || 0) + (e.ticket_seconds || 0) + ((e.timeline || []).some(x => !x.ended_at) ? elapsed : 0), 0)
  const running = employees.some(e => e.timer?.state === 'running')
  const paused = !running && employees.some(e => e.timer?.state === 'paused')
  const tasks = employees.reduce((n, e) => n + (e.tasks || []).length, 0)
  const done = employees.reduce((n, e) => n + (e.tasks || []).filter(t => t.completed).length, 0)
  const label = a.is_today ? 'Today' : `From ${a.allot_date ? fmtDate(a.allot_date) : 'earlier'}`
  return (<>
    {quick && <QuickTaskModal a={a} i={i} people={employees} onClose={() => setQuick(false)} onSaved={() => { setQuick(false); onChanged() }} />}
    <div className={`rounded-xl border overflow-hidden ${a.carry_over ? 'border-amber-200 bg-amber-50/20' : 'border-line bg-surface'}`}>
      <div className="flex items-center gap-2 px-3 py-2">
        <button onClick={() => setOpen(o => !o)} className="flex items-center gap-2 flex-1 min-w-0 text-left">
          <ChevronDown size={15} className={`text-slate-400 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`} />
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${a.carry_over ? 'bg-amber-100 text-amber-700' : a.is_today ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>
            {a.carry_over && <Clock size={10} />}{label}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap"><Icon size={11} />{departments[a.department_id] || 'No department'}</span>
          <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${running ? 'bg-green-50 text-green-700' : paused ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
            {running && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}{running ? 'Working' : paused ? 'Paused' : 'Idle'}
          </span>
        </button>
        {tasks > 0 && <span className={`text-[11px] tabular-nums shrink-0 ${done === tasks ? 'text-green-600' : 'text-slate-400'}`}>{done}/{tasks}</span>}
        <span className="font-mono text-sm font-bold tabular-nums text-slate-800 shrink-0">{clock(total)}</span>
        {a.can_edit && <>
          <button onClick={() => setQuick(true)} className="text-xs font-medium text-violet hover:underline px-1 shrink-0 inline-flex items-center gap-0.5" title="Add a task"><Plus size={13} />Task</button>
          <button onClick={() => onEdit(a)} className="text-slate-400 hover:text-indigo-600 p-1 shrink-0" title="Edit"><Pencil size={14} /></button>
          <button onClick={onRemove} className="text-slate-400 hover:text-red-600 p-1 shrink-0" title="Remove"><Trash2 size={14} /></button>
        </>}
      </div>
      {open && (
        <div className="border-t border-slate-100">
          {a.created_by_name && <div className="px-3 pt-2 text-[11px] text-slate-400">{a.self_allotted ? 'Self-allotted' : `Allotted by ${a.created_by_name}`}</div>}
          <div className="p-2 space-y-2">
            {employees.map(e => <ProjectWork key={e.id} a={a} i={i} e={e} mine={String(e.user_id) === String(me?.id)} showName={showNames} embedded onChanged={onChanged} />)}
          </div>
        </div>
      )}
    </div>
  </>)
}

// Quick add one task to a project in today's allotment, for the people shown (all ticked by default).
export function QuickTaskModal({ a, i, people, onClose, onSaved }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [text, setText] = useState('')
  const [priority, setPriority] = useState('medium')
  const [who, setWho] = useState(people.map(p => p.id))
  const [busy, setBusy] = useState(false)
  const save = async e => {
    e.preventDefault()
    if (!text.trim()) return toast.error('Write the task.')
    if (!who.length) return toast.error('Pick who does this task.')
    setBusy(true)
    try {
      const w = await api(`/work-allotments/${a.id}/items/${i.id}/works`, { method: 'POST', body: { text, priority, assignees: who } })
      toast.success('Task added.'); onSaved()
      // My own task: go to My Tasks and offer to start it.
      const mine = people.find(p => Number(p.user_id) === Number(user?.id))
      if (w?.id && mine && who.map(Number).includes(Number(mine.id))) { askToStart({ kind: 'task', aid: a.id, wid: w.id }); nav('/my-tasks') }
    }
    catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title={`Add task — ${i.project_name}`} onClose={onClose} size="max-w-md">
      <form onSubmit={save} className="p-5 space-y-3">
        <Input value={text} onChange={e => setText(e.target.value)} placeholder="What needs doing?" maxLength={500} autoFocus />
        <div className="flex gap-1.5">
          {['high', 'medium', 'low'].map(p => (
            <button key={p} type="button" onClick={() => setPriority(p)}
              className={`rounded-full px-3 py-1 text-xs font-medium border ${priority === p ? 'border-violet bg-violet-tint text-fg' : 'border-line text-fg-3'}`}>{PRIORITY[p].label}</button>
          ))}
        </div>
        {people.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {people.map(p => (
              <label key={p.id} className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                <input type="checkbox" className="accent-violet" checked={who.includes(p.id)} onChange={() => setWho(w => (w.includes(p.id) ? w.filter(x => x !== p.id) : [...w, p.id]))} />{p.name}
              </label>
            ))}
          </div>
        )}
        {people.length === 1 && <p className="text-xs text-fg-3">For {people[0].name}.</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Adding…' : 'Add task'}</Button>
        </div>
      </form>
    </Modal>
  )
}

const todayFirst = (x, y) => (y.a.is_today ? 1 : 0) - (x.a.is_today ? 1 : 0) || String(y.a.allot_date || '').localeCompare(String(x.a.allot_date || ''))

function ByEmployee({ rows, departments, onEdit, onRemove, me, onChanged }) {
  const people = new Map()
  for (const a of rows) for (const i of a.items) for (const e of i.employees) {
    // On carry-over rows, hide the works this person already finished; skip the job if nothing is left for them.
    const mineOnly = i.works.filter(w => !w.assignees || w.assignees.includes(e.id)) // only tasks given to this person
    const works = a.carry_over ? mineOnly.filter(w => !(w.completed_by || []).includes(e.id)) : mineOnly
    if (a.carry_over && !works.length) continue
    if (!people.has(e.id)) people.set(e.id, { ...e, projects: new Map() })
    const pm = people.get(e.id).projects
    if (!pm.has(i.project_id)) pm.set(i.project_id, { id: i.project_id, name: i.project_name, client: i.client_name, entries: [] })
    pm.get(i.project_id).entries.push({ a, i, emp: e, works })
  }
  const list = [...people.values()].sort((x, y) => x.name.localeCompare(y.name))
  return (
    <div className="space-y-4">
      {list.map(p => {
        const projects = [...p.projects.values()]
        const totalWorks = projects.reduce((n, pr) => n + pr.entries.reduce((m, en) => m + en.works.length, 0), 0)
        const carry = projects.reduce((n, pr) => n + pr.entries.filter(en => en.a.carry_over).length, 0)
        return (
          <Card key={p.id} className="p-0 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/60">
              <Avatar photo={p.photo} name={p.name} size={38} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 truncate">{p.name}</div>
                <div className="text-xs text-slate-500">
                  {projects.length} project{projects.length === 1 ? '' : 's'} · {totalWorks} work{totalWorks === 1 ? '' : 's'}
                  {carry > 0 && <span className="text-amber-600"> · {carry} carried over</span>}
                </div>
              </div>
            </div>
            <div className="divide-y divide-slate-200">
              {projects.map(pr => {
                const entries = pr.entries.slice().sort(todayFirst)
                return (
                  <div key={pr.id} className="px-3 py-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-7 h-7 rounded-lg grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Briefcase size={14} /></span>
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 text-sm truncate">{pr.name}</div>
                        {pr.client && <div className="text-[11px] text-slate-500 truncate">{pr.client}</div>}
                      </div>
                      <span className="ml-auto text-[11px] text-slate-400 shrink-0">{entries.length} day{entries.length === 1 ? '' : 's'}</span>
                    </div>
                    <div className="space-y-2">
                      {entries.map(en => (
                        <DateEntry key={`${en.a.id}-${en.i.id}`} a={en.a} i={en.i} employees={[en.emp]} departments={departments} me={me}
                          showNames={false} onEdit={onEdit} onRemove={() => onRemove(en.a, en.i, p)} onChanged={onChanged} />
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        )
      })}
    </div>
  )
}

function ByProject({ rows, departments, onEdit, onRemove, me, onChanged }) {
  const projects = new Map()
  for (const a of rows) for (const i of a.items) {
    if (!projects.has(i.project_id)) projects.set(i.project_id, { id: i.project_id, name: i.project_name, client: i.client_name, entries: [] })
    projects.get(i.project_id).entries.push({ a, i })
  }
  const list = [...projects.values()].sort((x, y) => x.name.localeCompare(y.name))
  return (
    <div className="space-y-4 max-w-3xl">
      {list.map(p => {
        const entries = p.entries.slice().sort(todayFirst)
        const people = new Set(p.entries.flatMap(en => en.i.employees.map(e => e.id))).size
        return (
          <Card key={p.id} className="p-0 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/60">
              <span className="w-9 h-9 rounded-xl grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Briefcase size={17} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 truncate">{p.name}</div>
                <div className="text-xs text-slate-500">{p.client ? `${p.client} · ` : ''}{people} employee{people === 1 ? '' : 's'} · {entries.length} day{entries.length === 1 ? '' : 's'}</div>
              </div>
            </div>
            <div className="px-3 py-3 space-y-2">
              {entries.map(en => (
                <DateEntry key={`${en.a.id}-${en.i.id}`} a={en.a} i={en.i} employees={en.i.employees} departments={departments} me={me}
                  showNames onEdit={onEdit} onRemove={() => onRemove(en.a, en.i)} onChanged={onChanged} />
              ))}
            </div>
          </Card>
        )
      })}
    </div>
  )
}

const hm = v => (v ? toDate(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '')
const ASK_PROJ = {
  start: { title: 'Start the timer?', text: 'Time on this project starts counting now.', btn: 'Start' },
  pause: { title: 'Pause the timer?', text: 'Time stops counting until you resume.', btn: 'Pause' },
  resume: { title: 'Resume the timer?', text: 'Time on this project starts counting again.', btn: 'Resume' },
  stop: { title: 'Stop the timer?', text: "The time is saved to today's timeline.", btn: 'Stop' },
}

function ProjectWork({ a, i, e, mine, showName, embedded, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [eodForm, setEodForm] = useState(false)
  const [tlOpen, setTlOpen] = useState(false)
  const [eodOpen, setEodOpen] = useState(false)
  const [, tick] = useState(0)
  const running = e.timer?.state === 'running'
  const tasks = e.tasks || []
  const anyLive = (e.timeline || []).some(x => !x.ended_at) || tasks.some(t => t.timer?.state === 'running')
  useEffect(() => { if (!anyLive) return; const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) }, [anyLive])
  const fetchedAt = useMemo(() => Date.now(), [e])
  const elapsed = () => Math.floor((Date.now() - fetchedAt) / 1000)
  const live = x => x.seconds + (x.ended_at ? 0 : elapsed())
  const liveTask = t => (t.seconds || 0) + (t.timer?.state === 'running' ? elapsed() : 0)
  const project = (e.timeline || []).filter(x => x.kind === 'project').reduce((n, x) => n + live(x), 0)
  const tickets = (e.timeline || []).filter(x => x.kind === 'ticket').reduce((n, x) => n + live(x), 0)
  const total = project + tickets
  const state = e.timer?.state || 'idle'
  const doneCount = tasks.filter(t => t.completed).length
  const ticketSegs = (e.timeline || []).filter(x => x.kind === 'ticket')

  const act = async action => {
    try { await api(`/work-allotments/${a.id}/projects/${i.project_id}/timer`, { method: 'POST', body: { action } }); toast.success(`Timer ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`); onChanged() }
    catch (x) { toast.error(x.message); if (x.status === 409) onChanged() }
  }

  return (
    <div className={embedded ? '' : 'rounded-xl border border-line bg-surface overflow-hidden'}>
      {/* Header: person + status + total (hidden when embedded in a collapsible that already shows it) */}
      {!embedded && (
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-100 bg-slate-50/60">
          {showName
            ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 min-w-0"><Avatar photo={e.photo} name={e.name} size={22} /><span className="truncate">{e.name}</span></span>
            : <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${running ? 'bg-green-50 text-green-700' : state === 'paused' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                {running && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
                {running ? 'Working' : state === 'paused' ? (e.timer.auto_paused ? 'On a ticket' : 'Paused') : 'Idle'}
              </span>}
          {showName && <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${running ? 'bg-green-50 text-green-700' : state === 'paused' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
            {running && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
            {running ? 'Working' : state === 'paused' ? (e.timer.auto_paused ? 'On a ticket' : 'Paused') : 'Idle'}
          </span>}
          <span className="font-mono text-base font-bold tabular-nums text-slate-900 ml-auto">{clock(total)}</span>
        </div>
      )}

      {/* Totals strip */}
      <div className="flex items-center gap-4 px-3 py-1.5 text-[11px] text-slate-500 border-b border-slate-100">
        {embedded && showName && <span className="inline-flex items-center gap-1 font-semibold text-slate-700"><Avatar photo={e.photo} name={e.name} size={16} />{e.name}</span>}
        <span>Project <b className="text-slate-700 tabular-nums">{dur(project) || '0m'}</b></span>
        <span>Tickets <b className="text-slate-700 tabular-nums">{dur(tickets) || '0m'}</b></span>
        {tasks.length > 0 && <span className="ml-auto">{doneCount}/{tasks.length} done</span>}
      </div>

      {/* Per-task breakdown */}
      {tasks.length > 0 && (
        <ul className="divide-y divide-slate-50">
          {tasks.map(t => {
            const tRunning = t.timer?.state === 'running'
            return (
              <li key={t.id} className="flex items-center gap-2 px-3 py-2">
                {t.completed
                  ? <CheckCircle2 size={15} className="text-green-600 shrink-0" />
                  : <Circle size={15} className={`shrink-0 ${tRunning ? 'text-green-500' : 'text-slate-300'}`} />}
                <span className={`text-sm flex-1 min-w-0 ${t.completed ? 'text-slate-500' : 'text-slate-700'}`}>{t.text}</span>
                <PriorityBadge p={t.priority} />
                {a.carry_over && !t.completed && <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 text-amber-700 px-1.5 py-0.5 text-[10px] font-semibold"><Clock size={9} />carried</span>}
                <span className={`text-xs font-mono tabular-nums shrink-0 ${tRunning ? 'text-green-700 font-semibold' : 'text-slate-500'}`}>
                  {tRunning && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 mb-0.5" />}
                  {liveTask(t) > 0 ? clock(liveTask(t)) : '—'}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {/* Owner controls */}
      {mine && (
        <div className="flex flex-wrap gap-2 px-3 py-2 border-t border-slate-100">
          {state === 'idle' && a.is_today && !e.eod && <Button size="sm" variant="primary" onClick={() => setAsking('start')}><Play size={13} className="inline -mt-0.5 mr-1" />Start</Button>}
          {running && <Button size="sm" onClick={() => setAsking('pause')}><Pause size={13} className="inline -mt-0.5 mr-1" />Pause</Button>}
          {state === 'paused' && a.is_today && !e.eod && <Button size="sm" variant="primary" onClick={() => setAsking('resume')}><Play size={13} className="inline -mt-0.5 mr-1" />Resume</Button>}
          {state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')}><Square size={12} className="inline -mt-0.5 mr-1" />Stop</Button>}
          {!e.eod && <Button size="sm" variant="ghost" onClick={() => setEodForm(true)}><ClipboardCheck size={13} className="inline -mt-0.5 mr-1" />Submit EOD</Button>}
        </div>
      )}

      {/* Footer: timeline accordion + EOD view */}
      <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/40 space-y-1.5">
        <button onClick={() => setTlOpen(o => !o)} className="flex items-center gap-1.5 w-full text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 hover:text-slate-700">
          {tlOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          Timeline <span className="font-normal normal-case tracking-normal text-slate-400">· {(e.timeline || []).length} entr{(e.timeline || []).length === 1 ? 'y' : 'ies'}{ticketSegs.length ? ` · ${ticketSegs.length} ticket` : ''}</span>
        </button>
        {tlOpen && (
          !(e.timeline || []).length ? <p className="text-sm text-slate-400 pl-5">No time logged yet.</p> : (
            <ul className="space-y-1 max-h-56 overflow-y-auto pr-1 pl-5">
              {e.timeline.map((x, k) => (
                <li key={k} className="flex items-center gap-2 text-sm">
                  {x.kind === 'ticket'
                    ? <Link to={`/tickets/${x.ticket_id}`} className="inline-flex items-center gap-1 rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold hover:underline shrink-0"><Ticket size={11} />{x.ticket_no}</Link>
                    : <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[11px] font-semibold shrink-0"><Timer size={11} />Project</span>}
                  <span className="text-slate-500 tabular-nums text-xs">{hm(x.started_at)} – {x.ended_at ? hm(x.ended_at) : <span className="text-green-700">now</span>}</span>
                  <span className="ml-auto tabular-nums text-slate-700 text-xs">{dur(live(x)) || '<1m'}</span>
                </li>
              ))}
            </ul>
          )
        )}

        {e.eod ? (
          <>
            <button onClick={() => setEodOpen(o => !o)} className="flex items-center gap-1.5 w-full text-left text-[11px] font-semibold uppercase tracking-wide text-green-700 hover:text-green-800">
              {eodOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              <ClipboardCheck size={12} />EOD submitted <span className="font-normal normal-case tracking-normal text-slate-400">· {hm(e.eod.submitted_at)}</span>
            </button>
            {eodOpen && <ul className="mt-0.5 space-y-1 list-disc pl-10 text-sm text-slate-700">{e.eod.points.map((t, k) => <li key={k} className="whitespace-pre-line">{t}</li>)}</ul>}
          </>
        ) : <p className="text-[11px] text-slate-400 pl-5">EOD not submitted yet.</p>}
      </div>

      {asking && <ConfirmDialog title={ASK_PROJ[asking].title} message={`${i.project_name}: ${ASK_PROJ[asking].text}`} confirmLabel={ASK_PROJ[asking].btn} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
      {eodForm && <EodDialog a={a} i={i} onClose={() => setEodForm(false)} onDone={() => { setEodForm(false); onChanged() }} />}
    </div>
  )
}

// EOD from My Tasks: the shared EOD form, fixed to this project (tasks pre-filled; Save / Submit / Cancel).
function EodDialog({ i, onClose, onDone }) {
  return <EodForm projectId={i.project_id} onClose={onClose} onDone={action => (action === 'submit' ? onDone() : onClose())} />
}

// Self-allot form (now with priority)
export function SelfAllotForm({ onClose, onSaved }) {
  const [opts, setOpts] = useState(null)
  const [items, setItems] = useState([{ key: Math.random().toString(36).slice(2), project_id: '', works: [{ text: '', priority: null }] }])
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/work-allotments/self/options').then(setOpts).catch(e => { toast.error(e.message); setOpts({ projects: [] }) }) }, [])

  const setItem = (idx, k, v) => { setItems(l => l.map((it, i) => (i === idx ? { ...it, [k]: v } : it))); setErrors(e => ({ ...e, [`${idx}.${k}`]: undefined })) }
  const setWork = (idx, j, field, val) => setItem(idx, 'works', items[idx].works.map((w, k) => (k === j ? { ...w, [field]: val } : w)))
  const addWork = idx => setItem(idx, 'works', [...items[idx].works, { text: '', priority: null }])
  const removeWork = (idx, j) => setItem(idx, 'works', items[idx].works.length > 1 ? items[idx].works.filter((_, k) => k !== j) : [{ text: '', priority: null }])

  const projects = opts?.projects || []
  const projectOptions = idx => {
    const taken = new Set(items.filter((_, i) => i !== idx).map(i => String(i.project_id)).filter(Boolean))
    return projects.filter(p => !taken.has(String(p.id))).map(p => ({ value: p.id, label: p.client_name ? `${p.name} · ${p.client_name}` : p.name }))
  }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    items.forEach((it, i) => {
      if (!it.project_id) errs[`${i}.project_id`] = 'Pick a project.'
      const filled = it.works.filter(w => w.text.trim())
      if (!filled.length) errs[`${i}.works`] = 'Enter at least one task.'
    })
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Fill in the highlighted fields.'); return }
    setBusy(true)
    try {
      const made = await api('/work-allotments/self', { method: 'POST', body: { items: items.map(it => ({ project_id: Number(it.project_id), works: it.works.filter(w => w.text.trim()) })) } })
      if (made?.id) askToStart({ kind: 'alloc', aid: made.id })
      toast.success('Your work for today is added.'); onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title="Assign yourself work" sub={opts?.department_label ? `Today's work · ${opts.department_label}` : "Today's work"} onClose={onClose} size="max-w-2xl">
      {!opts ? <div className="p-8 text-center text-slate-400">Loading…</div>
        : !projects.length ? (
          <div className="p-8 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            {opts.any_assigned ? <>
              <p className="text-slate-600">You've already added all your projects for today.</p>
              <p className="text-sm text-slate-400 mt-1">To add more work, use <b>Add task</b> on a project in your list.</p>
            </> : <>
              <p className="text-slate-600">No projects are assigned to you yet.</p>
              <p className="text-sm text-slate-400 mt-1">Ask an admin to add you to a project in Projects.</p>
            </>}
            <Button className="mt-4" onClick={onClose}>Close</Button>
          </div>
        ) : (
        <form onSubmit={submit} noValidate className="p-5 space-y-4">
          {items.map((it, idx) => (
            <div key={it.key} className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Project {idx + 1}</span>
                {items.length > 1 && <button type="button" onClick={() => setItems(l => l.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 p-1 text-sm inline-flex items-center gap-1"><Trash2 size={14} />Remove</button>}
              </div>
              <Dropdown label="Project" required value={it.project_id} error={errors[`${idx}.project_id`]} onChange={v => setItem(idx, 'project_id', v)} placeholder="Select a project" options={projectOptions(idx)} />
              <div>
                <span className="block text-xs font-medium text-slate-600 mb-1">Tasks<span className="text-red-500"> *</span></span>
                <div className="space-y-2">
                  {it.works.map((w, j) => (
                    <div key={j} className="flex items-start gap-2">
                      <span className="text-xs text-slate-400 w-5 text-right tabular-nums mt-2.5">{j + 1}.</span>
                      <div className="flex-1 space-y-1">
                        <Input value={w.text} onChange={e => setWork(idx, j, 'text', e.target.value)} maxLength={500}
                          placeholder={j === 0 ? 'e.g. Build the login screen' : 'Another task'}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addWork(idx) } }} />
                      </div>
                      <button type="button" onClick={() => removeWork(idx, j)} className="mt-2 p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
                    </div>
                  ))}
                </div>
                {errors[`${idx}.works`] && <span className="block text-xs text-red-600 mt-1">{errors[`${idx}.works`]}</span>}
                <button type="button" onClick={() => addWork(idx)} className="mt-2 text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add task</button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setItems(l => [...l, { key: Math.random().toString(36).slice(2), project_id: '', works: [{ text: '', priority: null }] }])} disabled={items.length >= projects.length}
            className="w-full rounded-xl border-2 border-dashed border-slate-200 py-3 text-sm font-medium text-indigo-600 hover:border-indigo-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5">
            <Plus size={16} />{items.length >= projects.length ? 'All your projects added' : 'Add another project'}
          </button>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save my work'}</Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
