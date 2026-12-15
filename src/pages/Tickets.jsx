import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Move, LayoutGrid, List, Search, Clock, MessageSquare, Paperclip, Upload, X, FileText, Image as ImageIcon, Sheet, Link2, Timer, Mic, MicOff, Sparkles, Ticket, UserX, UserPlus, ChevronLeft, ChevronRight, CircleDot, Loader, FlaskConical, ArrowRight, CircleCheck, Lock, RotateCcw, Pause, Play, Undo2, Check } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../auth.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Input, Textarea, Table, Modal, Dropdown, MultiSelect, DatePicker, Avatar, ConfirmDialog } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'
import { QaReturnDialog, TimerConfirm } from './TicketDetail.jsx'
import { STATUSES, CLIENT_STATUSES, clientStatus, STATUS, TYPES, PRIORITIES, REPORTERS, CREATE_TYPE_OPTIONS, CREATE_PRIORITY_OPTIONS, TypeTag, PriorityTag, StatusTag, DueTag, dueInfo, dur, clock, fmtDT } from '../lib/tickets.jsx'
import { useInstantTimer } from '../lib/instantTimer.js'

const opts = obj => Object.entries(obj).map(([value, x]) => ({ value, label: typeof x === 'string' ? x : x.label }))
const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
// First and last day of the current calendar month — the default ticket range everyone opens on.
const monthRange = () => {
  const d = new Date()
  return { from: isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}

// Accent per card: top bar, icon chip and split text.
const CARD_TONE = {
  unassigned: { bar: 'bg-rose-500', chip: 'bg-rose-100 text-rose-600', text: 'text-rose-600' },
  open: { bar: 'bg-sky-500', chip: 'bg-sky-100 text-sky-600', text: 'text-sky-600' },
  in_progress: { bar: 'bg-amber-500', chip: 'bg-amber-100 text-amber-600', text: 'text-amber-600' },
  dev_completed: { bar: 'bg-sky-500', chip: 'bg-sky-100 text-sky-600', text: 'text-sky-600' },
  in_testing: { bar: 'bg-violet-500', chip: 'bg-violet-100 text-violet-600', text: 'text-violet-600' },
  completed: { bar: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-600', text: 'text-emerald-600' },
  closed: { bar: 'bg-slate-400', chip: 'bg-slate-100 text-slate-500', text: 'text-slate-500' },
}
const STATUS_ICON = { open: CircleDot, in_progress: Loader, dev_completed: CircleCheck, in_testing: FlaskConical, completed: CircleCheck, closed: Lock }
// Client view: no internal stages. "To review" = completed tickets they can close; "Open" = everything
// still with our team (open + in progress + in testing, shown as one); "Closed" = history.
const CLIENT_CARDS = [
  { v: 'completed', label: 'To review' },
  { v: 'open', label: 'Open' },
  { v: 'closed', label: 'Closed' },
]

export default function Tickets() {
  const nav = useNavigate()
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const [projects, setProjects] = useState([])
  const [employees, setEmployees] = useState([])
  const [f, setF] = useState(() => {
    const base = { project_id: '', sort: 'desc', type: '', status: '', priority: '', q: '', mine: '', source: '', assigned: '', limit: 25, page: 1 }
    let saved = {}
    try { saved = JSON.parse(localStorage.getItem('tickets.filters') || '{}') } catch {}
    // The date range always resets to the current month and the tab to All on open; the rest is remembered.
    const { from, to, source, assigned, page, ...rest } = saved
    return { ...base, ...rest, page: 1, ...monthRange() }
  })
  const [data, setData] = useState({ counts: {}, summary: {}, cards: {}, total: 0, tickets: [], page: 1, pages: 1, matched: 0 })
  const [loading, setLoading] = useState(true)
  const [raising, setRaising] = useState(false)
  const [timers, setTimers] = useState([])
  const [assigning, setAssigning] = useState(null) // admin: ticket to pick assignees for
  const [claiming, setClaiming] = useState(null)   // team member: ticket to take
  const listBox = useRef(null)
  const { user } = useAuth()
  const isClient = user?.role === 'client'
  const manager = user?.role === 'admin'
  const isQa = !!user?.isQa
  const rowActions = !isClient // developer / tester steps live in their own last column
  const [returning, setReturning] = useState(null) // tester: ticket being sent back, with a reason
  const [starting, setStarting] = useState(null) // { t, other }: start-timer confirm, as on the ticket page
  // Same rule as the API: testers on any ticket in testing; otherwise assignees, not on done or in-testing tickets; not if mine already runs here.
  const canStart = t => !timers.some(x => x.id === t.id) && (t.status === 'in_testing' ? isQa
    : !['dev_completed', 'completed', 'closed'].includes(t.status) && t.assignees.some(a => a.user_id === user?.id))
  const askStart = async (e, t) => {
    e.stopPropagation()
    let other = null
    try { other = (await api('/tickets/timers/mine')).timers.find(x => x.state === 'running' && x.id !== t.id) || null } catch {}
    setStarting({ t, other })
  }
  // Developer steps right from the list (same order as the ticket page); the API checks who may do it.
  // Row status buttons ask first, saying what happens next; the move runs only on Yes.
  const [moving, setMoving] = useState(null)
  const NEXT = {
    dev_completed: ['Mark completed?', 'Your work on it is done. Next, move it to testing.', 'Yes, mark completed'],
    in_progress: ['Reopen?', 'It goes back to In Progress so you can keep working on it.', 'Yes, reopen'],
    in_testing: ['Move to testing?', 'The testing team is told and picks it up. Its timers stop.', 'Yes, move to testing'],
    completed: ['Mark passed?', 'Testing passed. It is marked completed and the client closes it.', 'Yes, mark passed'],
    closed: ['Close this ticket?', 'It is closed and the developer and raiser are told. The testing team can reopen an internal ticket; a client ticket only the client can reopen.', 'Yes, close it'],
  }
  const moveTicket = (e, t, to, label) => {
    e.stopPropagation()
    const [title, message, confirmLabel] = to === 'completed' && t.source !== 'client'
      ? ['Pass & close?', 'Testing passed. This internal ticket is closed and the developer and raiser are told. The testing team can reopen it if needed.', 'Yes, pass & close']
      : NEXT[to]
    setMoving({ title: `${title.replace('?', '')} ${t.ticket_no}?`, message, confirmLabel, onConfirm: async () => {
      try { await api(`/tickets/${t.id}/status`, { method: 'POST', body: { status: to } }); toast.success(`${t.ticket_no} moved to ${label}.`); f.status ? set('status', to) : load() }
      catch (err) { toast.error(err.message) }
    } })
  }

  const set = (k, v) => setF(s => ({ ...s, [k]: v, ...(k === 'page' ? {} : { page: 1 }) }))
  useEffect(() => { const { from, to, ...rest } = f; localStorage.setItem('tickets.filters', JSON.stringify(rest)) }, [f])
  useEffect(() => {
    api('/permissions/me').then(p => setPerms(p.modules?.tickets || {})).catch(() => {})
    api('/tickets/options').then(d => { setProjects(d.filterProjects || d.projects); setEmployees(d.employees || []) }).catch(() => {})
    if (!isClient) api('/tickets/timers/mine').then(d => setTimers(d.timers)).catch(() => {})
  }, [])

  const load = () => {
    setLoading(true)
    const q = new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))
    return api(`/tickets?${q}`).then(d => { setData(d); listBox.current?.scrollTo?.({ top: 0 }) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { const t = setTimeout(load, f.q ? 250 : 0); return () => clearTimeout(t) }, [f])

  const project = projects.find(p => String(p.id) === String(f.project_id))
  const LIST = isClient ? CLIENT_CARDS : STATUSES
  const countOf = v => (isClient && v === 'open'
    ? (data.counts.open || 0) + (data.counts.in_progress || 0) + (data.counts.dev_completed || 0) + (data.counts.in_testing || 0)
    : data.counts[v] ?? 0)
  const sum = data.summary || {}

  const claim = async t => {
    try { await api(`/tickets/${t.id}/assign-me`, { method: 'POST' }); toast.success(`${t.ticket_no} is now assigned to you.`); setClaiming(null); load() }
    catch (e) { toast.error(e.message); setClaiming(null); load() }
  }

  const tabs = [{ v: '', label: 'All', n: sum.total }, { v: 'client', label: 'Clients', n: sum.client }, { v: 'internal', label: 'Internal', n: sum.internal }]

  return (
    <div>
      {moving && <ConfirmDialog tone="warn" {...moving} onClose={() => setMoving(null)} />}
      {starting && <TimerConfirm action="start" ticket={starting.t} session={0} other={starting.other} onClose={() => setStarting(null)} onConfirm={async () => {
        const { t, other } = starting
        try {
          await api(`/tickets/${t.id}/timer`, { method: 'POST', body: { action: 'start', ...(other && { switch: true }) } })
          toast.success(other ? `${other.ticket_no} timer stopped and time saved. Timer started on ${t.ticket_no}.` : `Timer started on ${t.ticket_no}.`)
          setStarting(null); load()
        } catch (err) { toast.error(err.message) }
      }} />}
      {returning && <QaReturnDialog t={returning} onClose={() => setReturning(null)} onSubmit={async note => {
            try { await api(`/tickets/${returning.id}/status`, { method: 'POST', body: { status: 'in_progress', note } }); toast.success(`${returning.ticket_no} sent back to the developer.`); setReturning(null); load() }
            catch (err) { toast.error(err.message) }
          }} />}
      <PageHeader title="Ticketing System" sub={project ? `${project.name} · tickets ${project.prefix}-${isClient ? 'C' : 'IMG'}-1, -2 …` : isClient ? 'Tickets on your projects: raise a new one and follow its progress.' : 'Every change on a project is a ticket. Track it from open to completed, with the time spent.'}
        actions={perms.create && <Button variant="primary" onClick={() => setRaising(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />Raise ticket</Button>} />

      {timers.length > 0 && (
        <div className="mb-4 space-y-2">
          {timers.map(t => <ActiveTimer key={t.id} t={t} onOpen={() => nav(`/tickets/${t.id}`)} onChanged={load} />)}
        </div>
      )}

      {/* Team: Clients / Internal source toggle sits above the status tabs. */}
      {!isClient && (
        <div className="flex items-center gap-1 mb-3 p-1 rounded-xl bg-surface-2 w-fit">
          {[{ v: '', label: 'All' }, { v: 'client', label: 'Clients' }, { v: 'internal', label: 'Internal' }].map(t => (
            <button key={t.v || 'all'} type="button" onClick={() => set('source', t.v)} aria-pressed={f.source === t.v}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${f.source === t.v ? 'bg-surface text-violet-strong shadow-sm' : 'text-fg-2 hover:text-fg'}`}>{t.label}</button>
          ))}
        </div>
      )}

      {/* Clients get their own tabs (All / In progress / Ready for review / Closed); the team gets status tabs. */}
      {isClient ? (
        <ClientTabs allTotal={data.cards?.all?.total || 0} countOf={countOf} status={f.status}
          onPick={v => setF(s => ({ ...s, status: s.status === v ? '' : v, page: 1 }))} />
      ) : (
        <TeamTabs counts={data.counts || {}} cards={data.cards || {}} summary={data.summary || {}}
          status={f.status} assigned={f.assigned} source={f.source}
          onStatus={v => setF(s => ({ ...s, status: s.status === v ? '' : v, assigned: '', page: 1 }))}
          onUnassigned={() => setF(s => ({ ...s, assigned: s.assigned === 'none' ? '' : 'none', status: '', page: 1 }))} />
      )}

      {/* Filters (team only — clients use the tabs above) */}
      {!isClient && (
      <div className="space-y-2.5 mb-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <Dropdown className="w-full" value={f.project_id} onChange={v => set('project_id', v)} placeholder="All projects"
            options={[{ value: '', label: 'All projects' }, ...projects.map(p => ({ value: p.id, label: p.name }))]} />
          <Dropdown className="w-full" value={f.sort} onChange={v => set('sort', v)}
            options={[{ value: 'desc', label: 'Newest first' }, { value: 'asc', label: 'Oldest first' }]} />
          <Dropdown className="w-full" value={f.type} onChange={v => set('type', v)} placeholder="All types" options={[{ value: '', label: 'All types' }, ...opts(TYPES)]} />
          <Dropdown className="w-full" value={f.priority} onChange={v => set('priority', v)} placeholder="All priorities" options={[{ value: '', label: 'All priorities' }, ...opts(PRIORITIES)]} />
          <Dropdown className="w-full" value={f.due || ''} onChange={v => set('due', v)} placeholder="Any due date"
            options={[{ value: '', label: 'Any due date' }, { value: 'overdue', label: 'Overdue' }, { value: 'nodue', label: 'No due date' }]} />
        </div>
        <div className="flex items-center gap-1.5" title="Tickets raised between these dates">
          <DatePicker className="w-40" value={f.from || ''} onChange={v => setF(s => ({ ...s, from: v || '', to: s.to && v && s.to < v ? v : s.to }))} placeholder="From" />
          <span className="text-slate-400 text-sm">–</span>
          <DatePicker className="w-40" value={f.to || ''} min={f.from || undefined} onChange={v => set('to', v || '')} placeholder="To" />
        </div>
      </div>
      )}

      {loading && !data.tickets.length ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : isClient ? (
        <Card className="p-0 overflow-hidden">
          {!data.tickets.length ? <div className="p-10 text-center text-slate-500">No tickets here yet.</div> : (
            <div className="divide-y divide-line">
              {data.tickets.map(t => <ClientTicketRow key={t.id} t={t} nav={nav} onChanged={load} />)}
            </div>
          )}
          <Pager page={data.page || 1} pages={data.pages || 1} limit={Number(f.limit) || 25} matched={data.matched || 0}
            onPage={n => set('page', n)} onLimit={n => setF(s => ({ ...s, limit: n, page: 1 }))} />
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          {!data.tickets.length ? <div className="p-10 text-center text-slate-500">No tickets match these filters.</div> : (
            <div ref={listBox} className={`max-h-[calc(100vh-300px)] min-h-[240px] overflow-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-surface-2 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <Table head={['Ticket', 'Title', 'Project', 'Assigned To', 'Type', 'Priority', 'Status', 'Time', 'Raised', ...(rowActions ? ['Actions'] : [])]}>
              {data.tickets.map(t => (
                <tr key={t.id} onClick={() => nav(`/tickets/${t.id}`)} className={`cursor-pointer ${dueInfo(t)?.overdue ? 'bg-red-50/60 hover:bg-red-50 shadow-[inset_3px_0_0_#ef4444]' : 'hover:bg-slate-50'}`}>
                  <td className="font-semibold text-indigo-600 whitespace-nowrap">{t.ticket_no}{!isClient && t.source === 'client' && <span className="ml-1.5 rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold">Client</span>}</td>
                  <td className="max-w-[300px]"><div className="truncate text-slate-800 font-medium">{t.title}</div><DueTag t={t} /></td>
                  <td className="text-slate-600 whitespace-nowrap">{t.project_name}</td>
                  {!isClient && (
                    <td onClick={e => e.stopPropagation()} className="whitespace-nowrap">
                      {t.assignees.length ? (
                        <div className="flex items-center gap-2">
                          <div className="flex -space-x-1.5">{t.assignees.slice(0, 4).map(a => <span key={a.id} title={a.name} className="rounded-full ring-2 ring-surface"><Avatar photo={a.photo} name={a.name} size={24} /></span>)}</div>
                          {manager && <button type="button" onClick={() => setAssigning(t)} className="text-xs text-slate-400 hover:text-indigo-600" title="Change assignees"><UserPlus size={14} /></button>}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-rose-50 text-rose-700 px-1.5 py-0.5 text-[11px] font-semibold">Unassigned</span>
                          {manager
                            ? <button type="button" onClick={() => setAssigning(t)} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"><UserPlus size={12} />Assign To</button>
                            : <button type="button" onClick={() => setClaiming(t)} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"><UserPlus size={12} />Assign To Me</button>}
                        </div>
                      )}
                    </td>
                  )}
                  {!isClient && <td><TypeTag type={t.type} /></td>}
                  {!isClient && <td><PriorityTag priority={t.priority} /></td>}
                  <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><StatusTag status={isClient ? (['completed', 'closed'].includes(t.status) ? t.status : 'open') : t.status} />{!isClient && t.running_timers > 0 && <span className="inline-flex items-center gap-1 text-xs text-green-700"><span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />Timer on</span>}</span>
                    {!isClient && (t.tested_by_name || t.done_by_name) && <div className="text-[11px] text-slate-500 mt-0.5 whitespace-normal max-w-[11rem]">{[t.tested_by_name && `Tested by ${t.tested_by_name}`, t.done_by_name && `${t.status === 'closed' ? 'Closed' : 'Completed'} by ${t.done_by_name}`].filter(Boolean).join(' · ')}</div>}</td>
                  {!isClient && <td className="tabular-nums text-slate-600 whitespace-nowrap">{t.seconds ? dur(t.seconds) : '—'}</td>}
                  <td className="text-slate-600 whitespace-nowrap">{fmtDT(t.created_at)}{t.created_by_name && <div className="text-[11px] text-slate-500">by {t.created_by_name}</div>}</td>
                  {rowActions && <td className="whitespace-nowrap text-right"><span className="inline-flex gap-1.5">
                    {canStart(t) && <Button className="group relative !p-1.5 !gap-0" variant="primary" aria-label="Start timer" onClick={e => askStart(e, t)}><Play size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">Start timer</span></Button>}
                    {isQa ? <>
                    {/* Same tester steps as the ticket page. */}
                    {(t.status === 'in_testing' || (['completed', 'closed'].includes(t.status) && t.source !== 'client')) && <Button className="group relative !p-1.5 !gap-0" variant="danger" aria-label="Return to developer" onClick={e => { e.stopPropagation(); setReturning(t) }}><Undo2 size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">Return to developer</span></Button>}
                    {t.status === 'in_testing' && <Button className="group relative !p-1.5 !gap-0" variant="success" aria-label={t.source === 'client' ? 'Mark passed (client closes it)' : 'Pass testing and close the ticket'} onClick={e => moveTicket(e, t, 'completed', t.source === 'client' ? 'Completed' : 'Closed')}><Check size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">{t.source === 'client' ? 'Mark passed (client closes it)' : 'Pass testing and close the ticket'}</span></Button>}
                    {t.source !== 'client' && !['closed', 'in_testing'].includes(t.status) && <Button className="group relative !p-1.5 !gap-0" aria-label="Close ticket (internal)" onClick={e => moveTicket(e, t, 'closed', 'Closed')}><Lock size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">Close ticket (internal)</span></Button>}
                  </> : <>
                    {['open', 'in_progress'].includes(t.status) && <Button className="group relative !p-1.5 !gap-0" aria-label="Mark completed" onClick={e => moveTicket(e, t, 'dev_completed', 'Work Completed')}><CircleCheck size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">Mark completed</span></Button>}
                    {t.status === 'dev_completed' && <Button className="group relative !p-1.5 !gap-0" aria-label="Reopen" onClick={e => moveTicket(e, t, 'in_progress', 'In Progress')}><RotateCcw size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">Reopen</span></Button>}
                    {['open', 'in_progress', 'dev_completed'].includes(t.status) && <Button className="group relative !p-1.5 !gap-0" variant="primary" aria-label="Move to testing" onClick={e => moveTicket(e, t, 'in_testing', 'In Testing')}><ArrowRight size={14} /><span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-1.5 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-fg text-bg px-2 py-0.5 text-xs z-10">Move to testing</span></Button>}
                  </>}
                    {/* Finished tickets have no buttons here: say who acts next. */}
                    {['completed', 'closed'].includes(t.status) && !(isQa && t.source !== 'client') && <span className="text-[11px] text-slate-500 whitespace-normal inline-block max-w-[10rem] text-left">{t.source === 'client' ? `Raised by client · ${t.status === 'completed' ? 'client closes it' : 'only the client can reopen it'}` : 'Internal · testing team reopens it'}</span>}
                    {!isQa && t.status === 'in_testing' && <span className="text-[11px] text-slate-500">With testing team</span>}
                  </span></td>}
                </tr>
              ))}
            </Table>
            </div>
          )}
          <Pager page={data.page || 1} pages={data.pages || 1} limit={Number(f.limit) || 25} matched={data.matched || 0}
            onPage={n => set('page', n)} onLimit={n => setF(s => ({ ...s, limit: n, page: 1 }))} />
        </Card>
      )}

      {assigning && <AssignTicket t={assigning} employees={employees} projects={projects} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); load() }} />}
      {claiming && <ConfirmDialog title={`Assign ${claiming.ticket_no} to yourself?`} message={`“${claiming.title}” on ${claiming.project_name} will be assigned to you, and you can start working on it.`}
        confirmLabel="Yes, assign to me" tone="warn" onConfirm={() => claim(claiming)} onClose={() => setClaiming(null)} />}
      {raising && <RaiseTicket client={isClient} projects={projects} defaultProject={f.project_id} onClose={() => setRaising(false)} onSaved={t => { setRaising(false); toast.success(`Ticket ${t.ticket_no} raised.`); if (manager || isClient) nav(`/tickets/${t.id}`); else load() }} />}
    </div>
  )
}

// Underline colour per status, shared by the team status tabs.
const TAB_LINE = { open: 'border-sky-500', in_progress: 'border-amber-500', dev_completed: 'border-sky-500', in_testing: 'border-violet', completed: 'border-emerald-500', closed: 'border-slate-400' }

// Team / admin status tabs: All · Open · In Progress · In Testing · Completed · Closed · Unassigned.
function TeamTabs({ counts, cards, summary, status, assigned, source, onStatus, onUnassigned }) {
  const srcTotal = source === 'client' ? summary.client : source === 'internal' ? summary.internal : summary.total
  const un = cards?.unassigned || {}
  const unTotal = source === 'client' ? un.client : source === 'internal' ? un.internal : un.total
  const tabs = [
    { key: 'all', label: 'All', n: srcTotal || 0, line: 'border-violet', on: !status && assigned !== 'none', go: () => onStatus('') },
    ...STATUSES.map(s => ({ key: s.v, label: s.label, n: counts[s.v] || 0, line: TAB_LINE[s.v] || 'border-slate-400', on: status === s.v && assigned !== 'none', go: () => onStatus(s.v) })),
    { key: 'unassigned', label: 'Unassigned', n: unTotal || 0, line: 'border-rose-500', on: assigned === 'none', go: onUnassigned },
  ]
  return (
    <div className="flex flex-wrap gap-1 mb-4 border-b border-line">
      {tabs.map(t => (
        <button key={t.key} type="button" onClick={t.go} aria-pressed={t.on}
          className={`relative -mb-px px-3.5 py-2.5 text-sm font-medium inline-flex items-center gap-2 border-b-2 transition-colors ${t.on ? `${t.line} text-fg` : 'border-transparent text-fg-2 hover:text-fg'}`}>
          {t.label}
          <span className={`min-w-[20px] text-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${t.on ? 'bg-violet-tint text-violet-strong' : 'bg-surface-2 text-fg-2 border border-line'}`}>{t.n}</span>
        </button>
      ))}
    </div>
  )
}

// Client status tabs: All / To review / Open / Closed, each with a count (the prototype layout).
function ClientTabs({ allTotal, countOf, status, onPick }) {
  const tabs = [
    { v: '', label: 'All tickets', n: allTotal, line: 'border-violet' },
    { v: 'open', label: 'In progress', n: countOf('open'), line: 'border-sky-500' },
    { v: 'completed', label: 'Ready for your review', n: countOf('completed'), line: 'border-emerald-500' },
    { v: 'closed', label: 'Closed', n: countOf('closed'), line: 'border-slate-400' },
  ]
  const active = status || ''
  return (
    <div className="flex flex-wrap gap-1 mb-5 border-b border-line">
      {tabs.map(t => {
        const on = active === t.v
        return (
          <button key={t.v || 'all'} type="button" onClick={() => onPick(t.v)} aria-pressed={on}
            className={`relative -mb-px px-4 py-2.5 text-sm font-medium inline-flex items-center gap-2 border-b-2 transition-colors ${on ? `${t.line} text-fg` : 'border-transparent text-fg-2 hover:text-fg'}`}>
            {t.label}
            <span className={`min-w-[20px] text-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${on ? 'bg-violet-tint text-violet-strong' : 'bg-surface-2 text-fg-2 border border-line'}`}>{t.n}</span>
          </button>
        )
      })}
    </div>
  )
}

// One ticket row in the client list: ticket no, title, status chip, and the one action they can take.
function ClientTicketRow({ t, nav, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const [reopening, setReopening] = useState(false)
  const done = t.status === 'completed'
  const closed = t.status === 'closed'
  const label = done ? 'Completed' : closed ? 'Closed' : 'Open'
  const chip = done ? 'bg-emerald-50 text-emerald-600' : 'bg-surface-2 text-fg-2'
  const note = done ? 'Done — ready for you to review and close'
    : closed ? 'Closed' : 'Our team is working on this'
  const close = async () => {
    setBusy(true)
    try { await api(`/tickets/${t.id}/status`, { method: 'POST', body: { status: 'closed' } }); toast.success(`${t.ticket_no} closed.`); setClosing(false); onChanged() }
    catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface-2/60">
      <div className="flex-1 min-w-0 cursor-pointer" onClick={() => nav(`/tickets/${t.id}`)}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold"><Ticket size={11} />{t.ticket_no}</span>
          <span className="text-sm font-medium text-fg truncate">{t.title}</span>
          <span className="text-[11px] text-fg-3">· {t.project_name}</span>
        </div>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${chip}`}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: done ? 'var(--t-ok)' : 'var(--t-fg-3)' }} />{label}</span>
          <span className="text-[11px] text-fg-3">{note}</span>
          <span className="text-[11px] text-fg-3">· Raised {fmtDT(t.created_at)}</span>
          {t.type && TYPES[t.type] && <span className="text-[11px] text-fg-3">· {TYPES[t.type].label}</span>}
        </div>
      </div>
      <div className="shrink-0">
        {done ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setReopening(true)} disabled={busy}><RotateCcw size={13} className="mr-1" />Reopen</Button>
            <Button size="sm" variant="primary" onClick={() => setClosing(true)} disabled={busy}><X size={13} className="mr-1" />Close ticket</Button>
          </div>
        ) : <span className="text-xs text-fg-3">{closed ? 'Closed' : 'Being worked on…'}</span>}
      </div>
      {closing && <ConfirmDialog title={`Close ${t.ticket_no}?`} message={`“${t.title}” will be marked closed. You can reopen it later if something’s still wrong.`}
        confirmLabel="Close ticket" tone="warn" onConfirm={close} onClose={() => setClosing(false)} />}
      {reopening && <ReopenDialog t={t} onClose={() => setReopening(false)} onDone={() => { setReopening(false); toast.success(`${t.ticket_no} reopened.`); onChanged() }} />}
    </div>
  )
}

// Client reopens a completed ticket: capture why (reopens it to Open for the team, via client-change).
function ReopenDialog({ t, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!note.trim()) { toast.error('Tell the team what still needs work.'); return }
    const fd = new FormData(); fd.append('note', note.trim())
    setBusy(true)
    try { await sendForm(`/tickets/${t.id}/client-change`, fd); onDone() }
    catch (e) { setBusy(false); toast.error(e.message) }
  }
  return (
    <Modal title={`Reopen ${t.ticket_no}`} sub="Tell the team what isn’t working. This reopens the ticket." onClose={busy ? () => {} : onClose} size="max-w-lg">
      <div className="p-5 space-y-3">
        <Textarea value={note} onChange={e => setNote(e.target.value)} rows={4} placeholder="What still needs work?" autoFocus />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={busy}>{busy ? 'Reopening…' : 'Reopen ticket'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// A count card: total in the middle, plus the client / internal split.
function StatCard({ label, icon: I, c, split, tone, hero, active, onClick }) {
  const n = c || {}
  if (hero) return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`relative overflow-hidden rounded-2xl p-4 text-center text-white bg-gradient-to-br from-indigo-600 to-violet-600 shadow-sm transition ${active ? 'ring-2 ring-offset-2 ring-indigo-400' : 'hover:shadow-md hover:-translate-y-px'}`}>
      <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-white/85"><I size={14} />{label}</div>
      <div className="text-3xl leading-none font-semibold tabular-nums mt-2.5">{n.total ?? 0}</div>
      {split && (
        <div className="mt-3 pt-2.5 border-t border-white/20 grid grid-cols-2 divide-x divide-white/20 text-[11px]">
          <span><b className="block text-sm tabular-nums">{n.client ?? 0}</b><span className="text-white/75">Clients</span></span>
          <span><b className="block text-sm tabular-nums">{n.internal ?? 0}</b><span className="text-white/75">Internal</span></span>
        </div>
      )}
    </button>
  )
  const t = tone || CARD_TONE.closed
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`relative overflow-hidden rounded-2xl border bg-surface p-4 text-center shadow-sm transition ${active ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-slate-200 hover:shadow-md hover:-translate-y-px'}`}>
      <span className={`absolute inset-x-0 top-0 h-1 ${t.bar}`} />
      <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600">
        <span className={`w-6 h-6 rounded-lg grid place-items-center ${t.chip}`}><I size={13} /></span>{label}
      </div>
      <div className="text-3xl leading-none font-semibold tabular-nums text-slate-900 mt-2.5">{n.total ?? 0}</div>
      {split && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-2 divide-x divide-slate-100 text-[11px] text-slate-500">
          <span><b className={`block text-sm tabular-nums ${t.text}`}>{n.client ?? 0}</b>Clients</span>
          <span><b className={`block text-sm tabular-nums ${t.text}`}>{n.internal ?? 0}</b>Internal</span>
        </div>
      )}
    </button>
  )
}

// "Showing 1–25 of 120" · rows per page · page buttons.
function Pager({ page, pages, limit, matched, onPage, onLimit }) {
  if (!matched) return null
  const from = (page - 1) * limit + 1, to = Math.min(matched, page * limit)
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b)
  const btn = 'h-8 min-w-8 px-2 rounded-lg text-sm font-medium transition disabled:opacity-40 disabled:cursor-not-allowed'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-surface">
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <span>Showing <b className="text-slate-800 tabular-nums">{from}–{to}</b> of <b className="text-slate-800 tabular-nums">{matched}</b></span>
        <span className="hidden sm:inline text-slate-300">|</span>
        <label className="inline-flex items-center gap-2">Rows per page
          <select value={limit} onChange={e => onLimit(Number(e.target.value))} className="h-8 rounded-lg border border-slate-200 bg-surface px-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200">
            {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={`${btn} text-slate-600 hover:bg-slate-100`} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        {nums.map((n, i) => (
          <span key={n} className="inline-flex items-center">
            {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-slate-400">…</span>}
            <button type="button" onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined}
              className={`${btn} ${n === page ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}>{n}</button>
          </span>
        ))}
        <button type="button" className={`${btn} text-slate-600 hover:bg-slate-100`} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </div>
  )
}

// Admin: pick who works on a ticket. The project's own employees are listed first.
function AssignTicket({ t, employees, onClose, onSaved }) {
  const [ids, setIds] = useState(t.assignees.map(a => a.id))
  const [busy, setBusy] = useState(false)
  const [members, setMembers] = useState([])
  useEffect(() => { api('/tickets/options').then(d => setMembers(d.projects.find(p => p.name === t.project_name)?.members || [])).catch(() => {}) }, [])
  const on = new Set(members)
  const options = [...employees].sort((a, b) => (on.has(b.id) ? 1 : 0) - (on.has(a.id) ? 1 : 0))
    .map(e => ({ value: e.id, label: `${e.role_name ? `${e.name} · ${e.role_name}` : e.name}${on.has(e.id) ? ' · on this project' : ''}` }))
  const save = async () => {
    setBusy(true)
    try { await api(`/tickets/${t.id}/assignees`, { method: 'POST', body: { employee_ids: ids.map(Number) } }); toast.success(ids.length ? `${t.ticket_no} assigned.` : `${t.ticket_no} is now unassigned.`); onSaved() }
    catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title={`Assign ${t.ticket_no}`} sub={t.title} onClose={onClose} size="max-w-lg">
      <div className="p-5 space-y-4">
        <MultiSelect label="Assign To" value={ids} onChange={setIds} placeholder="Select employees" options={options} hint="Newly assigned people get an email with the ticket link." />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// A running or paused timer of the signed-in user, ticking live.
function ActiveTimer({ t, onOpen, onChanged }) {
  const [busy, setBusy] = useState(false)
  // Pause / resume right here; Stop stays on the ticket page, where it asks what was done.
  const act = async (e, action) => {
    e.stopPropagation(); setBusy(true)
    it.mark(action)
    try { await api(`/tickets/${t.id}/timer`, { method: 'POST', body: { action } }); toast.success(`Timer ${action === 'pause' ? 'paused' : 'resumed'}.`); onChanged() }
    catch (err) { it.undo(); toast.error(err.message); if (err.status === 409) onChanged() } finally { setBusy(false) }
  }
  const [, setNow] = useState(Date.now())
  const base = useRef(Date.now())
  const it = useInstantTimer(t.state, t.session_seconds, base.current)
  const state = it.state
  useEffect(() => { if (state !== 'running') return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, [state])
  const secs = it.live
  return (
    <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => e.key === 'Enter' && onOpen()} className={`w-full cursor-pointer flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition hover:shadow ${state === 'running' ? 'border-green-200 bg-green-50' : 'border-amber-300 bg-amber-50'}`}>
      <Timer size={18} className={state === 'running' ? 'text-green-700' : 'text-amber-700'} />
      <span className="text-sm text-slate-700"><b>{state === 'running' ? 'Timer running' : 'Timer paused'}</b> on <b className="text-indigo-600">{t.ticket_no}</b> · {t.title}</span>
      <span className="ml-auto font-mono tabular-nums font-semibold text-slate-800">{clock(secs)}</span>
      {state === 'running'
        ? <Button size="sm" onClick={e => act(e, 'pause')} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>
        : <Button size="sm" variant="primary" onClick={e => act(e, 'resume')} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
    </div>
  )
}

/* ---------- Raise ticket ---------- */

export const MAX_FILE = 2 * 1024 * 1024
const FILE_OK = /^(image\/|application\/pdf$|application\/vnd\.ms-excel$|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet$|text\/csv$)/
export const fileIcon = mime => (mime?.startsWith('image/') ? ImageIcon : mime === 'application/pdf' ? FileText : Sheet)
const size = b => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`)
const isUrl = v => { try { return ['http:', 'https:'].includes(new URL(v).protocol) } catch { return false } }

// File + link picker used when raising a ticket and on the detail page.
export function AttachPicker({ files, setFiles, links, setLinks, error }) {
  const input = useRef(null)
  const [drag, setDrag] = useState(false)
  const add = list => {
    const all = [...list]
    const big = all.filter(x => x.size > MAX_FILE)
    if (big.length) window.alert(`${big.map(x => x.name).join(', ')} ${big.length === 1 ? 'is' : 'are'} larger than 2 MB. Each file must be 2 MB or smaller.`)
    const bad = all.filter(x => !FILE_OK.test(x.type) && !big.includes(x))
    if (bad.length) toast.error(`${bad.map(x => x.name).join(', ')}: only images, PDF or Excel files.`)
    bad.push(...big)
    setFiles(cur => [...cur, ...all.filter(x => !bad.includes(x) && !cur.some(c => c.name === x.name && c.size === x.size))].slice(0, 10))
  }
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}
        className={`w-full rounded-xl border-2 border-dashed px-4 py-4 text-center transition ${drag ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50'}`}>
        <Upload size={18} className="mx-auto text-slate-400 mb-1" />
        <div className="text-sm text-slate-700"><b className="text-indigo-600">Choose files</b> or drop them here</div>
        <div className="text-xs text-slate-400">Images, PDF or Excel · up to 10 files · 2 MB each</div>
      </button>
      <input ref={input} type="file" multiple accept="image/*,application/pdf,.xls,.xlsx,.csv" className="hidden" onChange={e => { add(e.target.files); e.target.value = '' }} />
      {files.map((x, i) => {
        const I = fileIcon(x.type)
        return (
          <div key={x.name + x.size} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm">
            <I size={15} className="text-slate-500 shrink-0" /><span className="truncate flex-1 text-slate-700">{x.name}</span>
            <span className="text-xs text-slate-400">{size(x.size)}</span>
            <button type="button" onClick={() => setFiles(c => c.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600 p-0.5" aria-label={`Remove ${x.name}`}><X size={14} /></button>
          </div>
        )
      })}
      {links.map((l, i) => (
        <div key={i} className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Link2 size={15} className="text-slate-400 shrink-0" />
            <input value={l} onChange={e => setLinks(c => c.map((x, j) => (j === i ? e.target.value : x)))} placeholder="https://…" aria-label={`Link ${i + 1}`}
              className={`flex-1 border rounded-xl px-3 py-1.5 text-sm focus:outline-none focus:ring-2 ${l && !isUrl(l) ? 'border-red-300 focus:ring-red-200' : 'border-slate-200 focus:ring-indigo-200'}`} />
            <button type="button" onClick={() => setLinks(c => c.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600 p-0.5" aria-label="Remove link"><X size={14} /></button>
          </div>
          {l && !isUrl(l) && <p className="text-xs text-red-600 pl-5">Enter a valid URL starting with https://</p>}
        </div>
      ))}
      <button type="button" onClick={() => setLinks(c => [...c, ''])} className="text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Link2 size={14} />Add a link</button>
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </div>
  )
}

// Sends a multipart form; returns JSON.
export async function sendForm(path, fd) {
  let res
  try { res = await fetch('/api' + path, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'tracker-ui' }, body: fd }) }
  catch { throw new Error('Cannot reach the server. Check your connection and try again.') }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

function RaiseTicket({ client, projects: initialProjects, defaultProject, onClose, onSaved }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const isQa = !!user?.isQa // testers raise bugs for the team — the ticket goes unassigned, not to themselves
  const [projects, setProjects] = useState(initialProjects)
  const [f, setF] = useState({ project_id: defaultProject || '', title: '', description: '', type: 'bug', priority: 'medium', reported_by: 'client', reporter_name: '', due_date: '', assignee_ids: [] })
  const [employees, setEmployees] = useState([])
  const [files, setFiles] = useState([])
  const [links, setLinks] = useState([])
  // The single voice recording for this ticket (latest recording wins; none if typed only).
  const voiceClip = useRef(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [splitting, setSplitting] = useState(false)
  // Special access "Raise tickets for others": such a person picks the assignees like an admin does.
  const [forOthers, setForOthers] = useState(false)
  useEffect(() => { if (!isAdmin && !client) api('/permissions/me').then(p => setForOthers(!!p.modules?.tickets_for_others?.create)).catch(() => {}) }, [])
  const canPick = isAdmin || forOthers
  const loadOptions = () => api('/tickets/options').then(d => { setEmployees(d.employees); setProjects(d.projects) }).catch(() => {})
  useEffect(() => { loadOptions() }, [])
  const qa = useQuickAdd()
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }
  const project = projects.find(p => String(p.id) === String(f.project_id))
  // Assignee picker: when a project is chosen, its own employees come first; the rest stay available to mention.
  const memberIds = new Set(project?.members || [])
  const assigneeOptions = [...employees]
    .sort((a, b) => (memberIds.has(b.id) ? 1 : 0) - (memberIds.has(a.id) ? 1 : 0))
    .map(e => ({ value: e.id, label: `${e.role_name ? `${e.name} · ${e.role_name}` : e.name}${memberIds.has(e.id) ? ' · on this project' : ''}` }))
  // A client with one project gets it picked already.
  useEffect(() => { if (client && !f.project_id && projects.length === 1) set('project_id', projects[0].id) }, [client, projects])
  // Non-admin: assigned to self once employees load (with the special access, as the starting pick they can change).
  const myEmployee = !isAdmin && !isQa && !client ? employees.find(e => e.user_id === user?.id) : null
  useEffect(() => {
    if (myEmployee) setF(s => ({ ...s, assignee_ids: s.assignee_ids.length ? s.assignee_ids : [myEmployee.id] }))
  }, [myEmployee?.id])

  const splitTasks = async () => {
    if (!f.description.trim()) { toast.error('Add a description first, then split it into tasks.'); return }
    setSplitting(true)
    try {
      const { tasks } = await api('/tickets/split-tasks', { method: 'POST', body: { text: f.description } })
      if (tasks) set('description', tasks)
      else toast.error('Could not split tasks. Try rephrasing the description.')
    } catch (x) { toast.error(x.message) } finally { setSplitting(false) }
  }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.project_id) errs.project_id = 'Pick a project.'
    if (!f.title.trim()) errs.title = 'Issue title is required.'
    if (!f.description.trim()) errs.description = 'Details are required.'
    const ls = links.map(l => l.trim()).filter(Boolean)
    const badLinks = ls.filter(l => !isUrl(l))
    if (badLinks.length) errs.links = `Fix invalid link${badLinks.length > 1 ? 's' : ''} before submitting.`
    if (Object.keys(errs).length) { setErrors(errs); return }
    // Non-admin: always assign to self
    const payload = { ...f }
    if (!canPick && !client && myEmployee) payload.assignee_ids = [myEmployee.id]
    const fd = new FormData()
    Object.entries(payload).filter(([k]) => !client || ['project_id', 'title', 'description', 'type'].includes(k))
      .forEach(([k, v]) => fd.append(k, k === 'assignee_ids' ? JSON.stringify(v.map(Number)) : typeof v === 'string' ? v.trim() : v))
    fd.append('links', JSON.stringify(ls))
    files.forEach(x => fd.append('files', x))
    if (voiceClip.current) {
      const blob = voiceClip.current
      fd.append('voice', blob, `voice.${/mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : /mpeg/.test(blob.type) ? 'mp3' : /wav/.test(blob.type) ? 'wav' : 'webm'}`)
    }
    setBusy(true)
    // Go to My Tasks to start it only when the person raising it is one of its assignees — decided by who it is
    // actually assigned to, not by role (a non-admin may be allowed to raise tickets for others). Admins are not
    // time-tracked, so they never go there; a ticket for someone else or for no one stays on this page.
    const meEmp = myEmployee || employees.find(e => Number(e.user_id) === Number(user?.id))
    const forMe = !isAdmin && !client && !!meEmp && (payload.assignee_ids || []).map(Number).includes(Number(meEmp.id))
    try { onSaved({ ...(await sendForm('/tickets', fd)), forMe }) } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title="Raise ticket" sub={project ? `Will be numbered ${project.prefix}-…` : 'Every change on a project gets its own ticket.'} onClose={onClose} size="max-w-2xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <Dropdown label="Project" required value={f.project_id} error={errors.project_id} onChange={v => set('project_id', v)} placeholder="Select a project"
          options={projects.map(p => ({ value: p.id, label: `${p.name} (${p.prefix})` }))}
          {...(client ? {} : qa.props('project', async id => { await loadOptions(); set('project_id', id) }))} />
        {isQa && !client && <p className="-mt-1 text-xs text-slate-500">This goes to the project team to pick up — you don't choose who works on it.</p>}
        <Input label="Issue" req value={f.title} error={errors.title} onChange={e => set('title', e.target.value)} maxLength={200} placeholder="e.g. SAP data sync failure" />
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-slate-600">Details <span className="text-red-500">*</span></span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={splitTasks} disabled={splitting || busy}
                title="Use AI to split the description into task points"
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border border-slate-200 text-violet-600 hover:bg-violet-50 transition disabled:opacity-60">
                {splitting ? <><span className="w-3 h-3 rounded-full border-2 border-violet-300 border-t-violet-600 animate-spin" />Splitting…</>
                  : <><Sparkles size={13} />Split tasks</>}
              </button>
              <VoiceInput onAudio={b => { voiceClip.current = b }} onText={t => setF(s => ({ ...s, description: (s.description ? `${s.description.replace(/\s+$/, '')} ` : '') + t }))} />
            </div>
          </div>
          <Textarea rows={4} value={f.description} error={errors.description} onChange={e => set('description', e.target.value)} maxLength={5000} placeholder="Steps to reproduce, what was expected, what happened…" />
          <p className="mt-1 text-xs text-slate-500 flex items-center gap-1.5"><Mic size={12} className="shrink-0" />Speak in any Indian language — Tamil, Hindi, Telugu, Kannada, Malayalam, Marathi, English — your words convert to English text automatically.</p>
        </div>
        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1">Attachments (optional)</span>
          <AttachPicker files={files} setFiles={setFiles} links={links} setLinks={setLinks} error={errors.links} />
        </div>
        {client ? null : <>
        <div className="grid sm:grid-cols-3 gap-3">
          <Dropdown label="Type" value={f.type} onChange={v => set('type', v)} options={CREATE_TYPE_OPTIONS} />
          <Dropdown label="Priority" value={f.priority} onChange={v => set('priority', v)} options={CREATE_PRIORITY_OPTIONS} />
          <Dropdown label="Reported By" value={f.reported_by} onChange={v => set('reported_by', v)} options={opts(REPORTERS)} />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Reporter Name (optional)" value={f.reporter_name} onChange={e => set('reporter_name', e.target.value)} maxLength={160} placeholder="Who reported it" />
          <DatePicker label="Due Date (optional)" value={f.due_date} min={isoDate(new Date())} onChange={v => set('due_date', v || '')} hint="Today or later" />
        </div>
        {canPick && !isQa ? (
          <MultiSelect label="Assign To (optional)" value={f.assignee_ids} onChange={v => set('assignee_ids', v)} placeholder="Select employees"
            options={assigneeOptions}
            {...(isAdmin ? qa.props('employee', async id => { await loadOptions(); setF(s => ({ ...s, assignee_ids: [...s.assignee_ids, id] })) }) : {})} />
        ) : myEmployee ? (
          <div className="text-sm text-slate-600">
            <span className="text-xs font-medium text-slate-500 block mb-1">Assigned to</span>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <Avatar photo={myEmployee.photo} name={myEmployee.name} size={24} />
              <span className="font-medium text-slate-800">{myEmployee.name}</span>
              {myEmployee.role_name && <span className="text-slate-400">· {myEmployee.role_name}</span>}
            </div>
          </div>
        ) : null}
        </>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || splitting}>{busy ? 'Raising…' : 'Raise ticket'}</Button>
        </div>
      </form>
      {qa.node}
    </Modal>
  )
}

// Voice typing — always records and sends to the server so Whisper can handle any Indian language
// (Tamil, Hindi, Telugu, Kannada, Malayalam, Marathi, etc.) and translate it to English text.
const MAX_REC_MS = 2 * 60 * 1000
export function VoiceInput({ onText, onAudio }) {
  const canRecord = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== 'undefined'
  const rec = useRef(null)
  const timer = useRef(null)
  const [state, setState] = useState('idle') // idle | listening | working
  useEffect(() => () => { clearTimeout(timer.current); try { rec.current?.stop?.() } catch {} }, [])
  const micError = e => toast.error(e?.name === 'NotAllowedError'
    ? 'Allow microphone access in the browser to use voice typing.' : e?.name === 'NotFoundError' ? 'No microphone found on this device.' : 'Voice typing stopped. Please try again.')
  const add = t => { t = (t || '').trim(); if (t) onText(t.charAt(0).toUpperCase() + t.slice(1)) }

  const startRecording = async () => {
    let stream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch (e) { micError(e); return }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => window.MediaRecorder.isTypeSupported?.(t))
    const mr = new window.MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const chunks = []
    mr.ondataavailable = e => { if (e.data?.size) chunks.push(e.data) }
    mr.onstop = async () => {
      clearTimeout(timer.current)
      stream.getTracks().forEach(t => t.stop())
      const blob = new Blob(chunks, { type: mr.mimeType || type || 'audio/webm' })
      if (blob.size < 1000) { setState('idle'); toast.error('No speech heard. Click the microphone and try again.'); return }
      // Hand the raw recording up so it can be stored with the ticket (no UI shown for it).
      try { onAudio?.(blob) } catch {}
      setState('working')
      try {
        const fd = new FormData()
        fd.append('audio', blob, `voice.${/mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm'}`)
        const { text } = await sendForm('/tickets/voice', fd)
        if (text) add(text); else toast.error('No speech heard. Click the microphone and try again.')
      } catch (x) { toast.error(x.message) } finally { setState('idle') }
    }
    rec.current = mr
    mr.start()
    setState('listening')
    timer.current = setTimeout(() => { if (mr.state === 'recording') mr.stop() }, MAX_REC_MS)
  }

  if (!canRecord) return <span className="text-[11px] text-slate-400">Voice typing needs microphone access, which this browser does not allow.</span>
  const toggle = () => {
    if (state === 'working') return
    if (state === 'listening') { try { rec.current?.stop() } catch {} return }
    startRecording()
  }
  return (
    <button type="button" onClick={toggle} aria-pressed={state === 'listening'} disabled={state === 'working'} title={state === 'listening' ? 'Stop recording' : 'Speak in any language — Tamil, Hindi, Telugu, Kannada, Malayalam, Marathi, English…'}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition disabled:opacity-70 ${state === 'listening' ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 text-indigo-600 hover:bg-indigo-50'}`}>
      {state === 'listening' ? <><span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /><MicOff size={13} />Recording… click to stop</>
        : state === 'working' ? <><span className="w-3 h-3 rounded-full border-2 border-indigo-300 border-t-indigo-600 animate-spin" />Converting…</>
        : <><Mic size={13} />Voice</>}
    </button>
  )
}

// Asked before a ticket is moved to Completed.
// Also asked for any move while a timer is running, since the move stops it.
function CompleteDialog({ t, to, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false)
  const from = STATUS[t.status]?.label || t.status
  const toLabel = STATUS[to]?.label || to
  const done = to === 'completed' || to === 'closed'
  const timer = t.running_timers > 0
  return (
    <Modal title={done ? `Mark ${t.ticket_no} as ${toLabel.toLowerCase()}?` : `Move ${t.ticket_no} to ${toLabel}?`} sub={t.title} onClose={busy ? () => {} : onClose} size="max-w-md">
      <div className="p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm"><StatusTag status={t.status} /><span className="text-slate-400">→</span><StatusTag status={to} /></div>
        <p className="text-sm text-slate-600">
          This ticket is currently <b className="text-slate-800">{from}</b>{timer ? ' and a timer is running on it' : ''}.
          {done ? ' Completing it closes the work on this ticket' : ` Moving it to ${toLabel}`}
          {timer ? <>{done ? ', and' : ''} <b className="text-slate-800">{done ? 'the running timer will be stopped' : 'will stop the running timer'}</b> with the time saved to the log</> : ''}.
          {done && ' You can reopen it later by moving it back.'}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Keep {from}</Button>
          <Button variant="primary" disabled={busy} autoFocus onClick={async () => { setBusy(true); await onConfirm(); setBusy(false) }}>{busy ? 'Moving…' : done ? `Yes, mark ${toLabel.toLowerCase()}` : `Yes, move to ${toLabel}`}</Button>
        </div>
      </div>
    </Modal>
  )
}

