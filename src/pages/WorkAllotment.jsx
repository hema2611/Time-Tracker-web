import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { Link } from 'react-router-dom'
import {
  Plus, Pencil, Trash2, X, Copy, Building2, Briefcase,
  ListChecks, Play, Pause, Square, Timer, Ticket, ClipboardCheck, Send,
  CheckCircle2, Circle, AlertTriangle, Clock, ChevronDown, ChevronUp, Sparkles,
} from 'lucide-react'
import { api, fmtDate, toDate } from '../lib/api.js'
import { dur, clock, StatusTag } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Input, Modal, ConfirmDialog, Dropdown, MultiSelect, Avatar, DatePicker } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'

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

export default function WorkAllotment() {
  const { user } = useAuth()
  const manager = user?.role === 'admin'

  if (manager) return <AdminView user={user} />
  return <MyTasksView user={user} />
}

// ============================================================
// ADMIN VIEW (Work Allotment)
// ============================================================
function AdminView({ user }) {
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

  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.work_allotment || {})).catch(() => {}) }, [])

  const load = () => {
    setLoading(true)
    const q = new URLSearchParams({ ...(date && { date }), ...(dept && { department_id: dept }), ...(scope === 'mine' && { scope: 'mine' }) })
    return api(`/work-allotments?${q}`).then(d => { setRows(d.allotments); setDepartments(d.departments || {}) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [date, dept, scope])

  const edit = a => setEditing({ id: a.id, department_id: a.department_id, items: a.items.map(i => ({ key: String(i.id), project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works.length ? i.works : [{ text: '', priority: null }] })) })
  const removeFrom = (a, item, person) => {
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
  const removeItem = (a, item) => {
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
      <PageHeader title="Work Allotment" sub="Assign works on projects to employees, department by department."
        actions={perms.create && <Button variant="primary" onClick={() => setEditing({ department_id: '', items: [blankItem()] })}><Plus size={16} className="inline -mt-0.5 mr-1" />Allot work</Button>} />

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

      {editing && <AllotForm item={editing} departments={departments} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </div>
  )
}

// ============================================================
// MY TASKS VIEW (non-admin)
// ============================================================
function MyTasksView({ user }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selfOpen, setSelfOpen] = useState(false)
  const [editWorksFor, setEditWorksFor] = useState(null)
  const [fetchedAt, setFetchedAt] = useState(() => Date.now())
  const [, tick] = useState(0)

  const load = () => {
    setLoading(true)
    return api('/work-allotments/my-tasks')
      .then(d => { setData(d); setFetchedAt(Date.now()) })
      .catch(e => toast.error(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const anyRunning = data?.projects?.some(p => p.works.some(w => w.timer?.state === 'running'))
    || data?.projects?.some(p => p.tickets?.some(t => t.timer_state === 'running'))
    || data?.overdue?.some(item => item.works?.some(w => w.timer?.state === 'running'))
    || data?.orphan_tickets?.some(t => t.timer_state === 'running')
  useEffect(() => {
    if (!anyRunning) return
    const t = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [anyRunning])

  // Merge today's projects + overdue into a single list grouped by project_id
  const projectGroups = useMemo(() => {
    if (!data) return []
    const map = new Map()
    for (const proj of data.projects || []) {
      map.set(proj.project_id, { ...proj, overdue_items: [] })
    }
    for (const item of data.overdue || []) {
      if (!map.has(item.project_id)) {
        map.set(item.project_id, {
          project_id: item.project_id, project_name: item.project_name, client_name: item.client_name,
          project_seconds: item.project_seconds || 0, works: [], tickets: [], allotment_id: null, item_id: null, overdue_items: [],
        })
      }
      map.get(item.project_id).overdue_items.push(item)
    }
    return [...map.values()]
  }, [data])

  const hasWork = projectGroups.length > 0 || data?.orphan_tickets?.length > 0

  return (
    <div>
      <PageHeader title="My Tasks" sub="Your work for today — start tasks, log time, mark done."
        actions={data?.can_self_allot !== false && (
          <Button variant="primary" onClick={() => setSelfOpen(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />Assign work</Button>
        )} />

      {loading ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : !hasWork ? (
          <Card className="p-10 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">No work assigned to you today.</p>
            <p className="text-sm text-slate-400 mt-1">Working on something? Assign yourself work using the button above.</p>
          </Card>
        ) : (
          <div className="space-y-4">
            {projectGroups.map(proj => (
              <ProjectCard key={proj.project_id} proj={proj} fetchedAt={fetchedAt} onChanged={load}
                onEditWorks={proj.item_id ? () => setEditWorksFor({ aid: proj.allotment_id, pid: proj.project_id, item_id: proj.item_id, project_name: proj.project_name, works: proj.works }) : null} />
            ))}

            {data.orphan_tickets?.length > 0 && (
              <Card className="p-0 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
                  <Ticket size={16} className="text-violet" />
                  <span className="font-semibold text-slate-800">Other Tickets Assigned to You</span>
                </div>
                <div className="divide-y divide-slate-200">
                  {data.orphan_tickets.map(t => <TicketRow key={t.id} ticket={t} fetchedAt={fetchedAt} onChanged={load} />)}
                </div>
              </Card>
            )}
          </div>
        )}

      {selfOpen && <SelfAllotForm onClose={() => setSelfOpen(false)} onSaved={() => { setSelfOpen(false); load() }} />}
      {editWorksFor && <EditWorksModal {...editWorksFor} onClose={() => setEditWorksFor(null)} onSaved={() => { setEditWorksFor(null); load() }} />}
    </div>
  )
}

// ---- Project Card — groups today's tasks + overdue by date ----
function ProjectCard({ proj, fetchedAt, onChanged, onEditWorks }) {
  const [expanded, setExpanded] = useState(true)
  const [eodOpen, setEodOpen] = useState(false)
  const hasToday = proj.works?.length > 0
  const hasOverdue = proj.overdue_items?.length > 0

  return (
    <Card className="p-0 overflow-hidden">
      {/* Project header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 cursor-pointer select-none" onClick={() => setExpanded(e => !e)}>
        <span className="w-9 h-9 rounded-xl grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Briefcase size={17} /></span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-800 truncate">{proj.project_name}</div>
          {proj.client_name && <div className="text-xs text-slate-500">{proj.client_name}</div>}
        </div>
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
      </div>

      {expanded && (
        <div>
          {/* TODAY's tasks */}
          {hasToday && (
            <div>
              <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Today</span>
                <div className="flex items-center gap-3">
                  {proj.is_today && (proj.eod_submitted
                    ? <span className="text-xs text-green-600 inline-flex items-center gap-1"><ClipboardCheck size={12} />EOD submitted</span>
                    : <button onClick={() => setEodOpen(true)} className="text-xs text-green-700 hover:underline inline-flex items-center gap-1"><ClipboardCheck size={12} />Submit EOD</button>
                  )}
                  {onEditWorks && (
                    <button onClick={onEditWorks} className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-1">
                      <Pencil size={12} />Edit tasks
                    </button>
                  )}
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {proj.works.map(task => (
                  <TaskRow key={task.id} task={task} aid={proj.allotment_id} pid={proj.project_id} fetchedAt={fetchedAt} onChanged={onChanged} />
                ))}
              </div>
            </div>
          )}

          {/* OVERDUE tasks grouped by date */}
          {hasOverdue && proj.overdue_items.map(item => (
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
          {proj.tickets?.length > 0 && (
            <div className="border-t border-slate-100 bg-violet-tint/40">
              <div className="px-4 py-2 flex items-center gap-1.5">
                <Ticket size={13} className="text-violet" />
                <span className="text-xs font-semibold uppercase tracking-wide text-violet-strong">Tickets</span>
              </div>
              <div className="divide-y divide-line">
                {proj.tickets.map(t => <TicketRow key={t.id} ticket={t} fetchedAt={fetchedAt} onChanged={onChanged} />)}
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

function TaskRow({ task, aid, pid, fetchedAt, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [doneAsk, setDoneAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const { state, auto_paused } = task.timer || { state: 'idle', auto_paused: false }
  const running = state === 'running'
  const completed = task.completed
  // Live seconds: add elapsed time since data was fetched for running tasks
  const liveSeconds = task.seconds + (running ? Math.floor((Date.now() - fetchedAt) / 1000) : 0)

  const act = async action => {
    setBusy(true)
    try {
      await api(`/work-allotments/${aid}/projects/${pid}/tasks/${task.id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Task ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      onChanged()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const complete = async () => {
    setBusy(true)
    try {
      await api(`/work-allotments/${aid}/projects/${pid}/tasks/${task.id}/complete`, { method: 'POST' })
      toast.success('Task marked completed.'); setDoneAsk(false); onChanged()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const uncomplete = async () => {
    setBusy(true)
    try {
      await api(`/work-allotments/${aid}/projects/${pid}/tasks/${task.id}/complete`, { method: 'DELETE' })
      toast.success('Task marked incomplete.'); onChanged()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <div className={`px-4 py-3 ${completed ? 'bg-slate-50/40' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-0">
          <span className={`text-sm ${completed ? 'text-slate-500' : 'text-slate-800'}`}>{task.text}</span>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <PriorityBadge p={task.priority} />
            {liveSeconds > 0 && (
              <span className={`text-xs tabular-nums font-mono font-semibold ${running ? 'text-green-700' : 'text-slate-500'}`}>
                {running && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 mb-0.5" />}
                {clock(liveSeconds)}
              </span>
            )}
            {state === 'paused' && !auto_paused && <span className="text-xs text-amber-600">Paused</span>}
            {state === 'paused' && auto_paused && <span className="text-xs text-amber-600">Paused for ticket</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {!completed && state === 'idle' && <Button size="sm" variant="primary" onClick={() => setAsking('start')} disabled={busy}><Play size={12} className="mr-1" />Start</Button>}
          {!completed && running && <Button size="sm" onClick={() => setAsking('pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
          {!completed && state === 'paused' && !auto_paused && <Button size="sm" variant="primary" onClick={() => setAsking('resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
          {!completed && state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}
          {completed
            ? <Button size="sm" variant="ghost" onClick={uncomplete} disabled={busy}><CheckCircle2 size={13} className="mr-1 text-green-600" />Completed</Button>
            : <Button size="sm" onClick={() => setDoneAsk(true)} disabled={busy}><Circle size={13} className="mr-1" />Mark as completed</Button>}
        </div>
      </div>
      {asking && <ConfirmDialog title={ASK_TASK[asking].title} message={`"${task.text}": ${ASK_TASK[asking].text}`} confirmLabel={ASK_TASK[asking].btn} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
      {doneAsk && <ConfirmDialog title="Mark this task as completed?"
        message={`"${task.text}" will be marked completed${running ? ' and its running timer will stop' : ''}. You can reopen it later if needed.`}
        confirmLabel="Mark as completed" tone="warn"
        onConfirm={complete} onClose={() => setDoneAsk(false)} />}
    </div>
  )
}

// ---- Ticket row in My Tasks ----
function TicketRow({ ticket, fetchedAt, onChanged }) {
  const { user } = useAuth()
  const [asking, setAsking] = useState(null)
  const [busy, setBusy] = useState(false)
  const state = ticket.timer_state || 'idle'
  const running = state === 'running'
  const liveSeconds = (ticket.seconds || 0) + (running ? Math.floor((Date.now() - (fetchedAt || Date.now())) / 1000) : 0)
  const status = ticket.status
  const isQa = !!user?.isQa

  const act = async action => {
    setBusy(true)
    try {
      await api(`/tickets/${ticket.id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Ticket timer ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      onChanged()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const moveTo = async (to, label) => {
    setBusy(true)
    try { await api(`/tickets/${ticket.id}/status`, { method: 'POST', body: { status: to } }); toast.success(`${ticket.ticket_no} moved to ${label}.`); onChanged() }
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
        {state === 'idle' && <Button size="sm" variant="primary" onClick={() => setAsking('start')} disabled={busy}><Play size={12} className="mr-1" />Start</Button>}
        {running && <Button size="sm" onClick={() => setAsking('pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
        {state === 'paused' && <Button size="sm" variant="primary" onClick={() => setAsking('resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
        {state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}
        {/* Developer: push the ticket to QA once work has started. */}
        {(status === 'open' || status === 'in_progress') && !isQa && <Button size="sm" onClick={() => moveTo('in_testing', 'In Testing')} disabled={busy}><ClipboardCheck size={12} className="mr-1" />Move to testing</Button>}
        {/* QA / testing team: pass it or send it back to development. */}
        {status === 'in_testing' && isQa && <>
          <Button size="sm" onClick={() => moveTo('in_progress', 'In Progress')} disabled={busy}><Play size={12} className="mr-1" />Move to developing</Button>
          <Button size="sm" variant="primary" onClick={() => moveTo('completed', 'Completed')} disabled={busy}><CheckCircle2 size={12} className="mr-1" />Completed</Button>
        </>}
      </div>
      {asking && <ConfirmDialog title={`${asking.charAt(0).toUpperCase() + asking.slice(1)} ticket timer?`} message={`${ticket.ticket_no}: ${ticket.title}`} confirmLabel={asking.charAt(0).toUpperCase() + asking.slice(1)} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
    </div>
  )
}

// ---- Overdue task row (inside ProjectCard, past incomplete tasks) ----
function OverdueTaskRow({ task, aid, pid, itemId, fetchedAt, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [doneAsk, setDoneAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const { state, auto_paused } = task.timer || { state: 'idle', auto_paused: false }
  const running = state === 'running'
  const liveSeconds = (task.seconds || 0) + (running ? Math.floor((Date.now() - fetchedAt) / 1000) : 0)

  const act = async action => {
    setBusy(true)
    try {
      await api(`/work-allotments/${aid}/projects/${pid}/tasks/${task.id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Task ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      onChanged()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const complete = async () => {
    setBusy(true)
    try {
      await api(`/work-allotments/items/${itemId}/tasks/${task.id}/complete`, { method: 'POST' })
      toast.success('Task marked completed.'); setDoneAsk(false); onChanged()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="px-4 py-2.5">
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-0">
          <span className="text-sm text-slate-700">{task.text}</span>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <PriorityBadge p={task.priority} />
            {liveSeconds > 0 && (
              <span className={`text-xs tabular-nums font-mono font-semibold ${running ? 'text-green-700' : 'text-slate-500'}`}>
                {running && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 mb-0.5" />}
                {clock(liveSeconds)}
              </span>
            )}
            {state === 'paused' && <span className="text-xs text-amber-600">{auto_paused ? 'Paused for ticket' : 'Paused'}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {state === 'idle' && <Button size="sm" variant="primary" onClick={() => setAsking('start')} disabled={busy}><Play size={12} className="mr-1" />Start</Button>}
          {running && <Button size="sm" onClick={() => setAsking('pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
          {state === 'paused' && !auto_paused && <Button size="sm" variant="primary" onClick={() => setAsking('resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
          {state !== 'idle' && <Button size="sm" variant="danger" onClick={() => setAsking('stop')} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}
          <Button size="sm" onClick={() => setDoneAsk(true)} disabled={busy}><Circle size={13} className="mr-1" />Mark as completed</Button>
        </div>
      </div>
      {asking && <ConfirmDialog title={ASK_TASK[asking].title} message={`"${task.text}": ${ASK_TASK[asking].text}`} confirmLabel={ASK_TASK[asking].btn} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
      {doneAsk && <ConfirmDialog title="Mark this task as completed?"
        message={`"${task.text}" will be marked completed${running ? ' and its running timer will stop' : ''}. You can reopen it later if needed.`}
        confirmLabel="Mark as completed" tone="warn"
        onConfirm={complete} onClose={() => setDoneAsk(false)} />}
    </div>
  )
}

// ---- Edit Works Modal (non-admin edits their own works) ----
function EditWorksModal({ aid, pid, item_id, project_name, works: initWorks, onClose, onSaved }) {
  const [works, setWorks] = useState(() => initWorks.map(w => ({ ...w, key: w.id || Math.random().toString(36).slice(2) })))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const newId = () => Math.random().toString(36).slice(2, 8)

  const set = (k, field, val) => setWorks(ws => ws.map(w => (w.key === k ? { ...w, [field]: val } : w)))
  const add = () => setWorks(ws => [...ws, { key: newId(), id: newId(), text: '', priority: null }])
  const remove = k => setWorks(ws => ws.length > 1 ? ws.filter(w => w.key !== k) : ws)

  const submit = async e => {
    e.preventDefault()
    const filled = works.filter(w => w.text.trim())
    if (!filled.length) { setErr('Add at least one task.'); return }
    setBusy(true)
    try {
      await api(`/work-allotments/items/${item_id}/works`, { method: 'PUT', body: { works: filled.map(w => ({ id: w.id, text: w.text, priority: w.priority })) } })
      toast.success('Tasks updated.'); onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title={`Edit tasks — ${project_name}`} sub="Add, remove or edit your tasks and priorities." onClose={onClose} size="max-w-lg">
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
              <Input value={w.text} onChange={e => set(w.key, 'text', e.target.value)} placeholder="Task description" maxLength={500}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
              <Dropdown value={w.priority || ''} onChange={v => set(w.key, 'priority', v || null)} placeholder="No priority"
                options={[{ value: '', label: 'No priority' }, { value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }]} />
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
function AllotForm({ item, onClose, onSaved }) {
  const [dept, setDept] = useState(item.department_id ? String(item.department_id) : '')
  const [items, setItems] = useState(item.items)
  const [opts, setOpts] = useState({ projects: [], employees: [], departments: [] })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  const loadOpts = () => api('/work-allotments/options').then(setOpts).catch(e => toast.error(e.message))
  useEffect(() => { loadOpts() }, [])
  const qa = useQuickAdd()

  const clear = k => setErrors(e => (e[k] ? { ...e, [k]: undefined } : e))
  const setItem = (idx, k, v) => { setItems(list => list.map((it, i) => (i === idx ? { ...it, [k]: v } : it))); clear(`${idx}.${k}`) }
  const setWork = (idx, j, field, val) => setItem(idx, 'works', items[idx].works.map((w, k) => (k === j ? (typeof w === 'string' ? { text: val, priority: null } : { ...w, [field]: val }) : w)))
  const addWork = idx => setItem(idx, 'works', [...items[idx].works, { text: '', priority: null }])
  const removeWork = (idx, j) => setItem(idx, 'works', items[idx].works.length > 1 ? items[idx].works.filter((_, k) => k !== j) : [{ text: '', priority: null }])

  const projectOptions = idx => {
    const taken = new Set(items.filter((_, i) => i !== idx).map(i => String(i.project_id)).filter(Boolean))
    return opts.projects.filter(p => !taken.has(String(p.id))).map(p => ({ value: p.id, label: p.client_name ? `${p.name} · ${p.client_name}` : p.name }))
  }
  // Only the chosen department's people (every role in it); someone already picked stays listed.
  const employeeOptions = idx => opts.employees
    .filter(e => (dept && String(e.department_id) === String(dept)) || items[idx].employee_ids.map(String).includes(String(e.id)))
    .map(e => ({ value: e.id, label: `${e.name}${e.emp_no ? ` (${e.emp_no})` : ''}${e.role_name ? ` · ${e.role_name}` : ''}` }))
  // A new department: drop the people who are not in it.
  const pickDept = v => {
    setDept(v); clear('department_id')
    const inDept = new Set(opts.employees.filter(e => String(e.department_id) === String(v)).map(e => String(e.id)))
    setItems(list => list.map(it => ({ ...it, employee_ids: it.employee_ids.filter(id => inDept.has(String(id))) })))
  }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!dept) errs.department_id = 'Select a department.'
    items.forEach((it, i) => {
      if (!it.project_id) errs[`${i}.project_id`] = 'Pick a project.'
      if (!it.employee_ids.length) errs[`${i}.employee_ids`] = 'Pick at least one employee.'
      if (!it.works.some(w => (typeof w === 'string' ? w : w.text).trim())) errs[`${i}.works`] = 'Enter at least one work.'
      it.works.forEach((w, j) => {
        const wo = typeof w === 'string' ? { text: w, priority: null } : w
        if (wo.text.trim() && !wo.priority) errs[`${i}.work.${j}.priority`] = 'Set a priority for this work.'
      })
    })
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Fill in the highlighted fields.'); return }
    setBusy(true)
    const body = { department_id: Number(dept), items: items.map(it => ({ project_id: Number(it.project_id), employee_ids: it.employee_ids.map(Number), works: it.works.map(w => typeof w === 'string' ? { text: w, priority: null } : w).filter(w => w.text.trim()) })) }
    try {
      if (item.id) { await api(`/work-allotments/${item.id}`, { method: 'PUT', body }); toast.success('Allotment updated.') }
      else { await api('/work-allotments', { method: 'POST', body }); toast.success('Work allotted.') }
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  const allTaken = opts.projects.length > 0 && items.length >= opts.projects.length
  const [copying, setCopying] = useState(false)
  const copyYesterday = async () => {
    setCopying(true)
    try {
      for (let back = 1; back <= 7; back++) {
        const d = new Date(); d.setDate(d.getDate() - back)
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const { allotments } = await api(`/work-allotments?date=${day}${dept ? `&department_id=${dept}` : ''}`)
        if (!allotments?.length) continue
        const seen = new Set(), copied = []
        for (const a of allotments) for (const i of a.items) {
          if (seen.has(i.project_id)) continue
          seen.add(i.project_id)
          copied.push({ key: Math.random().toString(36).slice(2), project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works.length ? [...i.works] : [{ text: '', priority: null }] })
        }
        if (!copied.length) continue
        if (!dept && allotments[0].department_id) setDept(String(allotments[0].department_id))
        setItems(copied); setErrors({})
        toast.success(back === 1 ? `Copied yesterday's allotment (${copied.length} project${copied.length === 1 ? '' : 's'}).` : `Copied from ${fmtDate(day)}.`)
        return
      }
      toast.error('No allotment found in the last 7 days to copy.')
    } catch (x) { toast.error(x.message) } finally { setCopying(false) }
  }

  return (
    <Modal title={item.id ? 'Edit allotment' : 'Allot work'} sub="Pick the department, project, employees and works. Add more projects below." onClose={onClose} size="max-w-3xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        {!item.id && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
            <span className="text-sm text-slate-600">Clone yesterday's allotment, then change only what's different.</span>
            <Button type="button" onClick={copyYesterday} disabled={copying}><Copy size={14} className="inline -mt-0.5 mr-1" />{copying ? 'Cloning…' : 'Clone yesterday'}</Button>
          </div>
        )}
        <Dropdown label="Department" required value={dept} error={errors.department_id} onChange={pickDept} placeholder="Select department"
          options={opts.departments.map(d => ({ value: String(d.id), label: d.name }))} />

        {items.map((it, idx) => (
          <div key={it.key} className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Project {idx + 1}</span>
              {items.length > 1 && (
                <button type="button" onClick={() => setItems(list => list.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 p-1 text-sm inline-flex items-center gap-1">
                  <Trash2 size={14} />Remove project
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Dropdown label="Project" required value={it.project_id} error={errors[`${idx}.project_id`]} onChange={v => setItem(idx, 'project_id', v)}
                placeholder={opts.projects.length ? 'Select a project' : 'No active projects'} options={projectOptions(idx)}
                {...qa.props('project', async id => { await loadOpts(); setItem(idx, 'project_id', id) })} />
              <MultiSelect label="Employees" req value={it.employee_ids} error={errors[`${idx}.employee_ids`]} onChange={v => setItem(idx, 'employee_ids', v)}
                placeholder={dept ? 'Select employees' : 'Select department first'} options={employeeOptions(idx)}
                {...qa.props('employee', async id => { await loadOpts(); setItem(idx, 'employee_ids', [...it.employee_ids, id]) })} />
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">Works<span className="text-red-500"> *</span> <span className="font-normal text-slate-400">· each work needs a priority</span></span>
              <div className="space-y-2">
                {it.works.map((w, j) => {
                  const wObj = typeof w === 'string' ? { text: w, priority: null } : w
                  const prioErr = errors[`${idx}.work.${j}.priority`]
                  if (wObj.completed) return (
                    <div key={j} className="flex items-start gap-2">
                      <span className="text-xs text-slate-400 w-5 text-right tabular-nums mt-2.5">{j + 1}.</span>
                      <div className="flex-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-surface-2 px-3 py-2">
                        <CheckCircle2 size={15} className="text-green-600 shrink-0" />
                        <span className="flex-1 min-w-0 text-sm text-slate-500">{wObj.text}</span>
                        <span className="text-[11px] font-medium text-green-600 shrink-0">Completed · locked</span>
                      </div>
                    </div>
                  )
                  return (
                    <div key={j} className="flex items-start gap-2">
                      <span className="text-xs text-slate-400 w-5 text-right tabular-nums mt-2.5">{j + 1}.</span>
                      <div className="flex-1 space-y-1">
                        <Input value={wObj.text} onChange={e => setWork(idx, j, 'text', e.target.value)} maxLength={500}
                          placeholder={j === 0 ? 'e.g. Build the login screen' : 'Another work'} aria-label={`Work ${j + 1}`}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addWork(idx) } }} />
                        <Dropdown value={wObj.priority || ''} error={prioErr}
                          onChange={v => { setWork(idx, j, 'priority', v || null); clear(`${idx}.work.${j}.priority`) }} placeholder="Select priority *"
                          options={[{ value: 'high', label: '🔴 High' }, { value: 'medium', label: '🟡 Medium' }, { value: 'low', label: '🟢 Low' }]} />
                      </div>
                      <button type="button" onClick={() => removeWork(idx, j)} className="text-slate-400 hover:text-red-600 p-1 mt-1" aria-label={`Remove work ${j + 1}`}><X size={15} /></button>
                    </div>
                  )
                })}
              </div>
              {errors[`${idx}.works`] && <span className="block text-xs text-red-600 mt-1">{errors[`${idx}.works`]}</span>}
              <button type="button" onClick={() => addWork(idx)} className="mt-2 text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add work</button>
            </div>
          </div>
        ))}

        <button type="button" onClick={() => setItems(list => [...list, blankItem()])} disabled={allTaken}
          className="w-full rounded-xl border-2 border-dashed border-slate-200 py-3 text-sm font-medium text-indigo-600 hover:border-indigo-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5">
          <Plus size={16} />{allTaken ? 'Every project is already added' : 'Add another project'}
        </button>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : item.id ? 'Save changes' : 'Allot work'}</Button>
        </div>
      </form>
      {qa.node}
    </Modal>
  )
}

// One day's allotment for a project: a collapsed summary row that expands to the full detail.
function DateEntry({ a, i, employees, departments, me, onEdit, onRemove, onChanged, showNames }) {
  const [open, setOpen] = useState(false)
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
  return (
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
  )
}

const todayFirst = (x, y) => (y.a.is_today ? 1 : 0) - (x.a.is_today ? 1 : 0) || String(y.a.allot_date || '').localeCompare(String(x.a.allot_date || ''))

function ByEmployee({ rows, departments, onEdit, onRemove, me, onChanged }) {
  const people = new Map()
  for (const a of rows) for (const i of a.items) for (const e of i.employees) {
    // On carry-over rows, hide the works this person already finished; skip the job if nothing is left for them.
    const works = a.carry_over ? i.works.filter(w => !(w.completed_by || []).includes(e.id)) : i.works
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
    catch (x) { toast.error(x.message) }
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

function EodDialog({ a, i, onClose, onDone }) {
  const [points, setPoints] = useState([''])
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState(false)
  // Auto-correct: when on, each point is rewritten into a clean sentence by AI once you leave the field.
  const [ai, setAi] = useState(() => localStorage.getItem('eod.ai') !== 'off')
  const [busyK, setBusyK] = useState(null)
  const polished = useMemo(() => ({ current: {} }), []) // last value we already corrected per index
  const filled = points.map(x => x.trim()).filter(Boolean)
  const setAt = (k, v) => setPoints(ps => ps.map((x, j) => (j === k ? v : x)))
  useEffect(() => { localStorage.setItem('eod.ai', ai ? 'on' : 'off') }, [ai])

  const polish = async k => {
    const raw = (points[k] || '').trim()
    if (!ai || !raw || busyK !== null || polished.current[k] === raw) return
    setBusyK(k)
    try {
      const { text } = await api('/work-allotments/polish', { method: 'POST', body: { text: raw } })
      if (text) { setAt(k, text); polished.current[k] = text } else polished.current[k] = raw
    } catch (x) { polished.current[k] = raw; toast.error(x.message) } finally { setBusyK(null) }
  }

  const submit = async () => {
    try { await api(`/work-allotments/${a.id}/projects/${i.project_id}/eod`, { method: 'POST', body: { points: filled } }); toast.success('EOD submitted.'); onDone() }
    catch (x) { toast.error(x.message) }
  }
  return (
    <Modal title="End of day" sub={`${i.project_name} · what you did today`} onClose={onClose} size="max-w-lg">
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-surface-2 px-3 py-2">
          <span className="text-xs text-slate-600 inline-flex items-center gap-1.5"><Sparkles size={14} className="text-violet" />Auto-correct each point into a clear sentence</span>
          <button type="button" role="switch" aria-checked={ai} onClick={() => setAi(v => !v)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${ai ? 'bg-violet-600' : 'bg-slate-300'}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${ai ? 'translate-x-4' : 'translate-x-0.5'}`} />
          </button>
        </div>
        {points.map((x, k) => (
          <div key={k} className="flex items-start gap-2">
            <span className="mt-2.5 text-sm text-slate-400 tabular-nums w-5 text-right">{k + 1}.</span>
            <div className="flex-1 relative">
              <textarea rows={2} value={x} autoFocus={k === points.length - 1} maxLength={1000} disabled={busyK === k}
                onChange={ev => { setAt(k, ev.target.value); setErr('') }} onBlur={() => polish(k)}
                placeholder="e.g. Finished the approval mail template"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:opacity-60" />
              {busyK === k && <span className="absolute right-2 top-2 text-[11px] text-violet inline-flex items-center gap-1"><span className="w-3 h-3 rounded-full border-2 border-violet-300 border-t-violet-600 animate-spin" />Fixing…</span>}
            </div>
            <button type="button" onClick={() => setPoints(ps => (ps.length > 1 ? ps.filter((_, j) => j !== k) : ['']))} className="mt-2 p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setPoints(ps => [...ps, ''])} className="text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add point</button>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => (filled.length ? setConfirm(true) : setErr('Add at least one point.'))}><Send size={14} className="inline -mt-0.5 mr-1" />Submit EOD</Button>
        </div>
      </div>
      {confirm && <ConfirmDialog title="Submit EOD?" message={`${filled.length} point${filled.length === 1 ? '' : 's'} for ${i.project_name}. You won't be able to change it.`} confirmLabel="Submit" tone="warn"
        onConfirm={submit} onClose={() => setConfirm(false)} />}
    </Modal>
  )
}

// Self-allot form (now with priority)
function SelfAllotForm({ onClose, onSaved }) {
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
      else if (filled.some(w => !w.priority)) errs[`${i}.priority`] = 'Set a priority for every task.'
    })
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Fill in the highlighted fields.'); return }
    setBusy(true)
    try {
      await api('/work-allotments/self', { method: 'POST', body: { items: items.map(it => ({ project_id: Number(it.project_id), works: it.works.filter(w => w.text.trim()) })) } })
      toast.success('Your work for today is added.'); onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title="Assign yourself work" sub={opts?.department_label ? `Today's work · ${opts.department_label}` : "Today's work"} onClose={onClose} size="max-w-2xl">
      {!opts ? <div className="p-8 text-center text-slate-400">Loading…</div>
        : !projects.length ? (
          <div className="p-8 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-600">No projects are assigned to you yet.</p>
            <p className="text-sm text-slate-400 mt-1">Ask an admin to add you to a project in Projects.</p>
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
                        <Dropdown value={w.priority || ''} onChange={v => setWork(idx, j, 'priority', v || null)} placeholder="Priority (required)"
                          options={[{ value: 'high', label: '🔴 High' }, { value: 'medium', label: '🟡 Medium' }, { value: 'low', label: '🟢 Low' }]} />
                      </div>
                      <button type="button" onClick={() => removeWork(idx, j)} className="mt-2 p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
                    </div>
                  ))}
                </div>
                {errors[`${idx}.works`] && <span className="block text-xs text-red-600 mt-1">{errors[`${idx}.works`]}</span>}
                {errors[`${idx}.priority`] && <span className="block text-xs text-red-600 mt-1">{errors[`${idx}.priority`]}</span>}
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
