import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Move, LayoutGrid, List, Search, Clock, MessageSquare, Paperclip, Upload, X, FileText, Image as ImageIcon, Sheet, Link2, Timer, Mic, MicOff, Sparkles } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../auth.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Input, Textarea, Table, Modal, Dropdown, MultiSelect, DatePicker, Avatar } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'
import { STATUSES, CLIENT_STATUSES, clientStatus, STATUS, TYPES, PRIORITIES, REPORTERS, CREATE_TYPE_OPTIONS, CREATE_PRIORITY_OPTIONS, TypeTag, PriorityTag, StatusTag, DueTag, dueInfo, dur, clock, fmtDT } from '../lib/tickets.jsx'

const opts = obj => Object.entries(obj).map(([value, x]) => ({ value, label: typeof x === 'string' ? x : x.label }))
const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
// First and last day of the current calendar month — the default ticket range everyone opens on.
const monthRange = () => {
  const d = new Date()
  return { from: isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}

export default function Tickets() {
  const nav = useNavigate()
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const [projects, setProjects] = useState([])
  const [f, setF] = useState(() => {
    const base = { project_id: '', sort: 'desc', type: '', status: '', priority: '', q: '', mine: '' }
    let saved = {}
    try { saved = JSON.parse(localStorage.getItem('tickets.filters') || '{}') } catch {}
    // The date range always resets to the current month on open; the rest of the filters are remembered.
    const { from, to, ...rest } = saved
    return { ...base, ...rest, ...monthRange() }
  })
  const [view, setView] = useState(() => localStorage.getItem('tickets.view') || 'board')
  const [data, setData] = useState({ counts: {}, total: 0, tickets: [] })
  const [loading, setLoading] = useState(true)
  const [raising, setRaising] = useState(false)
  const [timers, setTimers] = useState([])
  const { user } = useAuth()
  // Clients see every ticket on their own projects, read only (they can raise new ones and comment).
  const isClient = user?.role === 'client'

  const set = (k, v) => setF(s => ({ ...s, [k]: v }))
  useEffect(() => { const { from, to, ...rest } = f; localStorage.setItem('tickets.filters', JSON.stringify(rest)) }, [f])
  useEffect(() => { localStorage.setItem('tickets.view', view) }, [view])
  useEffect(() => {
    api('/permissions/me').then(p => setPerms(p.modules?.tickets || {})).catch(() => {})
    api('/tickets/options').then(d => setProjects(d.filterProjects || d.projects)).catch(() => {})
    if (!isClient) api('/tickets/timers/mine').then(d => setTimers(d.timers)).catch(() => {})
  }, [])

  const load = () => {
    setLoading(true)
    const q = new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))
    return api(`/tickets?${q}`).then(setData).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { const t = setTimeout(load, f.q ? 250 : 0); return () => clearTimeout(t) }, [f])

  const project = projects.find(p => String(p.id) === String(f.project_id))
  // Only admins see everyone's tickets; everyone else sees the tickets assigned to them.
  const manager = user?.role === 'admin'
  // Everyone can switch Board ↔ List — the list is easier once there are many tickets.
  const mode = view
  // Drag rules: clients may drag a completed ticket (to close it); the team drags its own tickets.
  const canDrag = t => (isClient ? t.status === 'completed' : (!manager || t.is_mine))
  const LIST = isClient ? CLIENT_STATUSES : STATUSES
  // Count cards: an All Tickets card (clears the status filter) followed by each status.
  const statCards = [{ v: '', label: 'All Tickets', dot: 'bg-slate-400' }, ...LIST]
  const shown = mode === 'board' && f.status ? LIST.filter(s => s.v === f.status) : LIST
  const countOf = v => (isClient && v === 'in_progress' ? (data.counts.in_progress || 0) + (data.counts.in_testing || 0) : data.counts[v] ?? 0)
  const colOf = t => (isClient ? clientStatus(t.status) : t.status)
  const [dragId, setDragId] = useState(null)
  const [over, setOver] = useState(null)
  const [moving, setMoving] = useState(null) // { t, to } waiting for confirmation

  const move = async (t, to) => {
    const before = data
    // Show the move straight away; undo it if the server says no.
    setData(d => ({ ...d, tickets: d.tickets.map(x => (x.id === t.id ? { ...x, status: to } : x)), counts: { ...d.counts, [t.status]: (d.counts[t.status] || 1) - 1, [to]: (d.counts[to] || 0) + 1 } }))
    try {
      const out = await api(`/tickets/${t.id}/status`, { method: 'POST', body: { status: to } })
      toast.success(`${t.ticket_no} moved to ${STATUS[to].label}.${out.stopped_timers ? ` ${out.stopped_timers === 1 ? 'The running timer was' : `${out.stopped_timers} running timers were`} stopped and the time saved.` : ''}`)
      if (out.stopped_timers) api('/tickets/timers/mine').then(d => setTimers(d.timers)).catch(() => {})
      return true
    } catch (e) { setData(before); toast.error(e.message); return false }
  }
  const drop = to => {
    const t = data.tickets.find(x => x.id === dragId)
    setDragId(null); setOver(null)
    if (!t || t.status === to) return
    if (isClient) {
      // A client can only close a ticket, and only once it's completed.
      if (!(t.status === 'completed' && to === 'closed')) { toast.error('You can close a ticket only once it is marked completed.'); return }
      setMoving({ t, to }); return
    }
    if ((to === 'closed' || t.status === 'closed') && !manager) { toast.error('Only an admin or the client can close a ticket, and only an admin can reopen it.'); return }
    if (to === 'completed' || to === 'closed' || t.running_timers > 0) setMoving({ t, to })
    else move(t, to)
  }

  return (
    <div>
      <PageHeader title="Ticketing System" sub={project ? `${project.name} · tickets ${project.prefix}-${isClient ? 'C' : 'IMG'}-1, -2 …` : isClient ? 'Tickets on your projects: raise a new one and follow its progress.' : 'Every change on a project is a ticket. Track it from open to completed, with the time spent.'}
        actions={perms.create && <Button variant="primary" onClick={() => setRaising(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />Raise ticket</Button>} />

      {timers.length > 0 && (
        <div className="mb-4 space-y-2">
          {timers.map(t => <ActiveTimer key={t.id} t={t} onOpen={() => nav(`/tickets/${t.id}`)} />)}
        </div>
      )}

      {/* Status counts — leads with an All Tickets card that clears the status filter. */}
      <div className={`grid grid-cols-2 gap-3 mb-4 ${statCards.length === 6 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
        {statCards.map(s => (
          <button key={s.v || 'all'} type="button" onClick={() => set('status', f.status === s.v ? '' : s.v)} aria-pressed={f.status === s.v}
            className={`text-left rounded-2xl border p-4 transition ${f.status === s.v ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-slate-300'} bg-surface`}>
            <div className="flex items-center gap-2 text-sm font-medium text-slate-600"><span className={`w-2 h-2 rounded-full ${s.dot}`} />{s.label}</div>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 mt-1">{s.v === '' ? (data.total ?? 0) : countOf(s.v)}</div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <Dropdown className="w-56" value={f.project_id} onChange={v => set('project_id', v)} placeholder="All projects"
          options={[{ value: '', label: 'All projects' }, ...projects.map(p => ({ value: p.id, label: p.name }))]} />
        <Dropdown className="w-40" value={f.sort} onChange={v => set('sort', v)}
          options={[{ value: 'desc', label: 'Newest first' }, { value: 'asc', label: 'Oldest first' }]} />
        <Dropdown className="w-40" value={f.type} onChange={v => set('type', v)} placeholder="All types" options={[{ value: '', label: 'All types' }, ...opts(TYPES)]} />
        <Dropdown className="w-40" value={f.status} onChange={v => set('status', v)} placeholder="All status" options={[{ value: '', label: 'All status' }, ...LIST.map(s => ({ value: s.v, label: s.label }))]} />
        {manager && <Dropdown className="w-44" value={f.source || ''} onChange={v => set('source', v)} placeholder="Client & internal"
          options={[{ value: '', label: 'Client & internal' }, { value: 'client', label: 'Client tickets' }, { value: 'internal', label: 'Internal tickets' }]} />}
        <Dropdown className="w-40" value={f.priority} onChange={v => set('priority', v)} placeholder="All priorities" options={[{ value: '', label: 'All priorities' }, ...opts(PRIORITIES)]} />
        <Dropdown className="w-40" value={f.due || ''} onChange={v => set('due', v)} placeholder="Any due date"
          options={[{ value: '', label: 'Any due date' }, { value: 'overdue', label: 'Overdue' }, { value: 'nodue', label: 'No due date' }]} />
        <div className="flex items-center gap-1.5" title="Tickets raised between these dates">
          <DatePicker className="w-40" value={f.from || ''} onChange={v => setF(s => ({ ...s, from: v || '', to: s.to && v && s.to < v ? v : s.to }))} placeholder="From" />
          <span className="text-slate-400 text-sm">–</span>
          <DatePicker className="w-40" value={f.to || ''} min={f.from || undefined} onChange={v => set('to', v || '')} placeholder="To" />
        </div>
        <label className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={f.q} onChange={e => set('q', e.target.value)} placeholder="Ticket no or title" aria-label="Search tickets"
            className="w-52 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        </label>
        {mode === 'board' && <span className="ml-auto text-xs text-slate-500 inline-flex items-center gap-1.5"><Move size={13} />{isClient ? 'Drag a completed ticket to Closed to close it' : manager ? 'Drag your own tickets to change their status' : 'Drag a card to another column to change its status'}</span>}
        {(
          <div className={`${mode === 'board' ? '' : 'ml-auto'} inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm`}>
            {[{ v: 'board', icon: LayoutGrid, label: 'Board' }, { v: 'list', icon: List, label: 'List' }].map(o => (
              <button key={o.v} type="button" onClick={() => setView(o.v)} aria-pressed={view === o.v} title={`${o.label} view`}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${view === o.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}><o.icon size={15} />{o.label}</button>
            ))}
          </div>
        )}
      </div>

      {loading && !data.tickets.length ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : mode === 'board' ? (
          <div className={`grid gap-3 ${shown.length === 1 ? '' : shown.length === 5 ? 'grid-cols-5' : 'grid-cols-4'}`}>
            {shown.map(s => {
              const list = data.tickets.filter(t => colOf(t) === s.v)
              return (
                <div key={s.v} onDragOver={e => { if (dragId) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== s.v) setOver(s.v) } }}
                  onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(o => (o === s.v ? null : o)) }}
                  onDrop={e => { e.preventDefault(); drop(s.v) }}
                  className={`min-w-0 flex flex-col rounded-2xl ${s.col} border p-2.5 min-h-[200px] max-h-[calc(100vh-260px)] transition ${over === s.v ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200'}`}>
                  <div className="flex items-center gap-2 px-1 pb-2.5 font-semibold text-slate-800">
                    <span className={`w-2 h-2 rounded-full ${s.dot}`} />{s.label} <span className="text-slate-500 font-normal">({list.length})</span>
                  </div>
                  <div className="space-y-2 overflow-y-auto -mr-1 pr-1 flex-1">
                    {list.map(t => (
                      <button key={t.id} type="button" onClick={() => nav(`/tickets/${t.id}`)}
                        draggable={canDrag(t)} onDragStart={e => { if (!canDrag(t)) { e.preventDefault(); return } setDragId(t.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(t.id)) }} onDragEnd={() => { setDragId(null); setOver(null) }}
                        className={`w-full text-left rounded-xl border ${dueInfo(t)?.overdue ? 'border-red-400 ring-1 ring-red-200' : 'border-slate-200'} bg-surface p-3 shadow-sm hover:border-indigo-300 hover:shadow transition ${canDrag(t) ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${dragId === t.id ? 'opacity-40' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-indigo-600 inline-flex items-center gap-1.5">{t.ticket_no}{t.running_timers > 0 && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" title="Timer running" />}</span>
                          <span className="inline-flex items-center gap-1">
                            {isClient && t.status === 'in_testing' && <span className="rounded-md bg-green-100 text-green-700 px-1.5 py-0.5 text-[11px] font-semibold">Testing</span>}
                            {!isClient && t.source === 'client' && <span className="rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold">Client</span>}
                            {!isClient && <PriorityTag priority={t.priority} />}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-medium text-slate-800 line-clamp-2">{t.title}</div>
                        <div className="mt-1.5 inline-block max-w-full truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600" title={t.project_name}>{t.project_name}</div>
                        <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                          <TypeTag type={t.type} /><DueTag t={t} />
                          <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                            {t.seconds > 0 && <span className="inline-flex items-center gap-0.5" title="Time spent"><Clock size={12} />{dur(t.seconds)}</span>}
                            {t.comments > 0 && <span className="inline-flex items-center gap-0.5" title="Comments"><MessageSquare size={12} />{t.comments}</span>}
                            {t.attachments > 0 && <span className="inline-flex items-center gap-0.5" title="Attachments"><Paperclip size={12} />{t.attachments}</span>}
                          </span>
                        </div>
                        {t.assignees.length > 0 && (
                          <div className="mt-2 flex -space-x-1.5">{t.assignees.slice(0, 5).map(a => <span key={a.id} title={a.name} className="ring-2 ring-surface rounded-full"><Avatar photo={a.photo} name={a.name} size={22} /></span>)}</div>
                        )}
                      </button>
                    ))}
                    {!list.length && <div className="text-center text-sm text-slate-400 py-6">No tickets</div>}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <Card className="p-0 overflow-hidden">
            {!data.tickets.length ? <div className="p-10 text-center text-slate-500">No tickets match these filters.</div> : (
              <Table head={isClient ? ['Ticket', 'Title', 'Project', 'Status', 'Raised'] : ['Ticket', 'Title', 'Project', 'Assigned', 'Type', 'Priority', 'Status', 'Time', 'Raised']}>
                {data.tickets.map(t => (
                  <tr key={t.id} onClick={() => nav(`/tickets/${t.id}`)} className={`cursor-pointer ${dueInfo(t)?.overdue ? 'bg-red-50/60 hover:bg-red-50 shadow-[inset_3px_0_0_#ef4444]' : 'hover:bg-slate-50'}`}>
                    <td className="font-semibold text-indigo-600 whitespace-nowrap">{t.ticket_no}{!isClient && t.source === 'client' && <span className="ml-1.5 rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold">Client</span>}</td>
                    <td className="max-w-[320px]"><div className="truncate text-slate-800 font-medium">{t.title}</div><DueTag t={t} /></td>
                    <td className="text-slate-600 whitespace-nowrap">{t.project_name}</td>
                    {!isClient && <td>{t.assignees.length ? <div className="flex -space-x-1.5">{t.assignees.slice(0, 4).map(a => <span key={a.id} title={a.name} className="rounded-full ring-2 ring-surface"><Avatar photo={a.photo} name={a.name} size={24} /></span>)}</div> : <span className="text-slate-400">—</span>}</td>}
                    {!isClient && <td><TypeTag type={t.type} /></td>}
                    {!isClient && <td><PriorityTag priority={t.priority} /></td>}
                    <td><span className="inline-flex items-center gap-1.5"><StatusTag status={isClient ? clientStatus(t.status) : t.status} />{!isClient && t.running_timers > 0 && <span className="inline-flex items-center gap-1 text-xs text-green-700"><span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />Timer on</span>}</span></td>
                    {!isClient && <td className="tabular-nums text-slate-600 whitespace-nowrap">{t.seconds ? dur(t.seconds) : '—'}</td>}
                    <td className="text-slate-600 whitespace-nowrap">{fmtDT(t.created_at)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        )}

      {moving && <CompleteDialog {...moving} onClose={() => setMoving(null)} onConfirm={async () => { if (await move(moving.t, moving.to)) setMoving(null) }} />}
      {raising && <RaiseTicket client={isClient} projects={projects} defaultProject={f.project_id} onClose={() => setRaising(false)} onSaved={t => { setRaising(false); toast.success(`Ticket ${t.ticket_no} raised.`); if (manager || isClient) nav(`/tickets/${t.id}`); else load() }} />}
    </div>
  )
}

// A running or paused timer of the signed-in user, ticking live.
function ActiveTimer({ t, onOpen }) {
  const [now, setNow] = useState(Date.now())
  const base = useRef(Date.now())
  useEffect(() => { if (t.state !== 'running') return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, [t.state])
  const secs = t.session_seconds + (t.state === 'running' ? (now - base.current) / 1000 : 0)
  return (
    <button type="button" onClick={onOpen} className={`w-full flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition hover:shadow ${t.state === 'running' ? 'border-green-200 bg-green-50' : 'border-amber-300 bg-amber-50'}`}>
      <Timer size={18} className={t.state === 'running' ? 'text-green-700' : 'text-amber-700'} />
      <span className="text-sm text-slate-700"><b>{t.state === 'running' ? 'Timer running' : 'Timer paused'}</b> on <b className="text-indigo-600">{t.ticket_no}</b> · {t.title}</span>
      <span className="ml-auto font-mono tabular-nums font-semibold text-slate-800">{clock(secs)}</span>
    </button>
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
  // Non-admin: auto-assign to self once employees load.
  const myEmployee = !isAdmin && !client ? employees.find(e => e.user_id === user?.id) : null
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
    const ls = links.map(l => l.trim()).filter(Boolean)
    const badLinks = ls.filter(l => !isUrl(l))
    if (badLinks.length) errs.links = `Fix invalid link${badLinks.length > 1 ? 's' : ''} before submitting.`
    if (Object.keys(errs).length) { setErrors(errs); return }
    // Non-admin: always assign to self
    const payload = { ...f }
    if (!isAdmin && !client && myEmployee) payload.assignee_ids = [myEmployee.id]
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
    try { onSaved(await sendForm('/tickets', fd)) } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title="Raise ticket" sub={project ? `Will be numbered ${project.prefix}-…` : 'Every change on a project gets its own ticket.'} onClose={onClose} size="max-w-2xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <Dropdown label="Project" required value={f.project_id} error={errors.project_id} onChange={v => set('project_id', v)} placeholder="Select a project"
          options={projects.map(p => ({ value: p.id, label: `${p.name} (${p.prefix})` }))}
          {...(client ? {} : qa.props('project', async id => { await loadOptions(); set('project_id', id) }))} />
        <Input label="Issue" req value={f.title} error={errors.title} onChange={e => set('title', e.target.value)} maxLength={200} placeholder="e.g. SAP data sync failure" />
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-slate-600">Details (optional)</span>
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
          <Textarea rows={4} value={f.description} onChange={e => set('description', e.target.value)} maxLength={5000} placeholder="Steps to reproduce, what was expected, what happened…" />
          <p className="mt-1 text-xs text-slate-500 flex items-center gap-1.5"><Mic size={12} className="shrink-0" />Speak in any Indian language — Tamil, Hindi, Telugu, Kannada, Malayalam, Marathi, English — your words convert to English text automatically.</p>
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
        {isAdmin ? (
          <MultiSelect label="Assign To (optional)" value={f.assignee_ids} onChange={v => set('assignee_ids', v)} placeholder="Select employees"
            options={assigneeOptions}
            {...qa.props('employee', async id => { await loadOptions(); setF(s => ({ ...s, assignee_ids: [...s.assignee_ids, id] })) })} />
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
        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1">Attachments (optional)</span>
          <AttachPicker files={files} setFiles={setFiles} links={links} setLinks={setLinks} error={errors.links} />
        </div>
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

