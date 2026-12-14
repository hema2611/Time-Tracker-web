import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { ChevronRight, Play, Pause, Square, PlusCircle, Pencil, Trash2, Link2, Download, MessageSquare, Clock, History as HistoryIcon, FileText, Send, StickyNote, Mic, Upload, ListChecks, Sparkles } from 'lucide-react'
import { api, fmtDate, localDay } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { useAuth } from '../auth.jsx'
import { Card, Button, Input, Textarea, Table, Modal, ConfirmDialog, Dropdown, MultiSelect, DatePicker, Avatar } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'
import { STATUSES, clientStatus, STATUS, TYPES, PRIORITIES, REPORTERS, typeOptionsWith, priorityOptionsWith, TypeTag, PriorityTag, StatusTag, DueTag, dueInfo, dur, clock, fmtDT } from '../lib/tickets.jsx'
import { AttachPicker, sendForm, fileIcon, VoiceInput } from './Tickets.jsx'

const opts = obj => Object.entries(obj).map(([value, x]) => ({ value, label: typeof x === 'string' ? x : x.label }))
const ACTION = {
  start: { label: 'Started timer', icon: Play, cls: 'bg-green-100 text-green-700' },
  pause: { label: 'Paused', icon: Pause, cls: 'bg-amber-100 text-amber-700' },
  resume: { label: 'Resumed', icon: Play, cls: 'bg-indigo-100 text-indigo-700' },
  stop: { label: 'Stopped timer', icon: Square, cls: 'bg-red-100 text-red-700' },
  manual: { label: 'Logged time', icon: PlusCircle, cls: 'bg-slate-100 text-slate-700' },
}
const dayOf = v => localDay(v)

export default function TicketDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('details')
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [asking, setAsking] = useState(null) // 'start' | 'pause' | 'resume'
  const [other, setOther] = useState(null) // timer running on another ticket
  // Before start/resume, look for a timer already running on another ticket.
  const ask = async action => {
    let o = null
    if (action !== 'pause') { try { o = (await api('/tickets/timers/mine')).timers.find(x => x.state === 'running' && x.id !== t.id) || null } catch {} }
    setOther(o); setAsking(action)
  }
  const [logging, setLogging] = useState(false)
  const [editing, setEditing] = useState(false)
  const [changing, setChanging] = useState(false)
  const [returning, setReturning] = useState(false)
  const [confirming, setConfirming] = useState(null)
  const fetchedAt = useRef(Date.now())
  const [, tick] = useState(0)

  const load = () => api(`/tickets/${id}`).then(x => { fetchedAt.current = Date.now(); setD(x) }).catch(e => { toast.error(e.message); if (e.status === 404) nav('/tickets') })
  useEffect(() => { load() }, [id])
  const running = d?.my_timer.state === 'running'
  useEffect(() => { if (!running) return; const i = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(i) }, [running])

  if (!d) return <div className="p-10 text-center text-slate-400">Loading…</div>
  const t = d.ticket
  const live = running ? (Date.now() - fetchedAt.current) / 1000 : 0
  const session = d.my_timer.session_seconds + live
  const total = d.total_seconds + live

  // The clock reacts on the click (see lib/instantTimer.js); load() then puts the server's numbers in.
  const timer = async (action, note, sw) => {
    setBusy(true)
    const next = { start: 'running', resume: 'running', pause: 'paused', stop: 'idle' }[action]
    if (next) {
      const now = Date.now(), add = running ? (now - fetchedAt.current) / 1000 : 0
      fetchedAt.current = now
      setD(x => ({ ...x, total_seconds: x.total_seconds + add, my_timer: { ...x.my_timer, state: next, session_seconds: x.my_timer.session_seconds + add } }))
    }
    try { await api(`/tickets/${t.id}/timer`, { method: 'POST', body: { action, ...(note && { note }), ...(sw && { switch: true }) } }); await load(); return true }
    catch (e) { toast.error(e.message); load(); return false }
    finally { setBusy(false) }
  }
  const setStatus = status => {
    if (status === t.status) return
    const from = STATUS[t.status].label, to = STATUS[status].label
    const timerOn = d.my_timer.state !== 'idle' || (d.time_logs || []).some(l => !l.ended_at)
    // Tester passes an internal ticket: the API closes it in the same step, so say so.
    if (isQa && status === 'completed' && t.source !== 'client') return setConfirming({
      title: `Pass & close ${t.ticket_no}?`,
      message: `Testing passed. This internal ticket will be closed — the work is done and the developer and raiser are told. The testing team can reopen it if needed.${timerOn ? ' The running timer will be stopped and the time saved.' : ''}`,
      confirmLabel: 'Yes, pass & close', tone: 'warn',
      onConfirm: async () => {
        try { await api(`/tickets/${t.id}/status`, { method: 'POST', body: { status } }); toast.success(`${t.ticket_no} passed and closed.`); load() }
        catch (e) { toast.error(e.message) }
      },
    })
    setConfirming({
      title: status === 'closed' ? `Close ${t.ticket_no}?` : status === 'completed' ? `Mark ${t.ticket_no} as completed?` : `Move ${t.ticket_no} to ${to}?`,
      message: status === 'closed' ? `Closing confirms the work is finished and nothing more is needed. ${d.client ? 'You can reopen it later if something is not working.' : t.source === 'client' ? 'Only the client can reopen it.' : 'The testing team can reopen it.'}${timerOn ? ' The running timer will be stopped and the time saved.' : ''}` : `This ticket is currently ${from}.${status === 'completed' ? ' Completing it closes the work on this ticket and no new timer can be started until it is reopened.' : ''}${timerOn ? ' The running timer will be stopped and the time saved to the log.' : ''}`,
      confirmLabel: status === 'closed' ? 'Yes, close it' : status === 'completed' ? 'Yes, mark completed' : `Yes, move to ${to}`, tone: 'warn',
      onConfirm: async () => {
        try {
          const out = await api(`/tickets/${t.id}/status`, { method: 'POST', body: { status } })
          toast.success(`Moved to ${to}.${out.stopped_timers ? ' The running timer was stopped and the time saved.' : ''}`); load()
        } catch (e) { toast.error(e.message) }
      },
    })
  }
  const pending = t.approval === 'pending'
  const approve = async () => {
    setBusy(true)
    try { await api(`/tickets/${t.id}/approve`, { method: 'POST' }); toast.success(`${t.ticket_no} approved. The team can start work now.`); load() }
    catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  const closed = ['completed', 'closed'].includes(t.status)
  const removeTicket = () => setConfirming({
    title: `Delete ${t.ticket_no}?`, message: 'The ticket will be hidden from everyone. Its time logs and records are kept, and any running timer on it is stopped.', confirmLabel: 'Delete ticket',
    onConfirm: async () => { try { await api(`/tickets/${t.id}`, { method: 'DELETE' }); toast.success(`${t.ticket_no} deleted.`); nav('/tickets') } catch (e) { toast.error(e.message) } },
  })

  // Clients see details, comments and history; no timers, time logs or due dates.
  const client = !!d.client
  // Admins manage tickets but don't run their own timer, so the personal timer card is hidden for them.
  const admin = user?.role === 'admin'
  // Testing team (their employee role is flagged QA) — they pass / return / close tickets.
  const isQa = !!user?.isQa
  // Send a ticket back to the developer with a reason (recorded as a comment).
  const qaReturn = async note => {
    try { await api(`/tickets/${t.id}/status`, { method: 'POST', body: { status: 'in_progress', note } }); toast.success('Sent back to the developer.'); setReturning(false); load() }
    catch (e) { toast.error(e.message) }
  }
  // Clients see only the Details tab (no time logs, comments or history).
  const TABS = client ? [{ v: 'details', label: 'Details' }] : [
    { v: 'details', label: 'Details' },
    { v: 'time', label: 'Time Logs', n: d.time_logs.length },
    { v: 'comments', label: 'Comments', n: d.comments.length },
    { v: 'history', label: 'History' },
  ]

  return (
    <div className="max-w-6xl">
      <nav className="flex items-center gap-1.5 text-sm text-slate-500 mb-4" aria-label="Breadcrumb">
        <Link to="/tickets" className="hover:text-indigo-600">Tickets</Link><ChevronRight size={14} />
        <span className="font-semibold text-slate-800">{t.ticket_no}</span>
      </nav>

      <div className={`grid gap-4 items-start ${client ? '' : 'lg:grid-cols-[1fr_320px]'}`}>
        <div className="space-y-4 min-w-0">
          {/* Header */}
          <Card className={`p-5 ${dueInfo(t)?.overdue ? 'border-red-400 ring-1 ring-red-200' : ''}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-lg font-bold text-indigo-600">{t.ticket_no}</span>
                  <TypeTag type={t.type} /><PriorityTag priority={t.priority} />
                </div>
                <h1 className="text-xl font-semibold text-slate-900 mt-1.5 break-words">{t.title}</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusTag status={client ? clientStatus(t.status) : t.status} />
                {d.can.edit && <Button variant="ghost" onClick={() => setEditing(true)}><Pencil size={14} className="inline -mt-0.5 mr-1" />Edit</Button>}
              </div>
            </div>
            <dl className="mt-4 grid sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-2.5 text-sm">
              <Field k="Project">{t.project_name}{t.client_name ? <span className="text-slate-500"> · {t.client_name}</span> : null}</Field>
              <Field k="Reported by">{REPORTERS[t.reported_by]}{t.reporter_name ? ` · ${t.reporter_name}` : ''}</Field>
              <Field k="Priority"><PriorityTag priority={t.priority} /></Field>
              <Field k="Raised">{fmtDT(t.created_at)}</Field>
              {t.created_by_name && <Field k="Raised by">{t.created_by_name}</Field>}
              {!client && <Field k="Due"><span className="inline-flex items-center gap-2 flex-wrap"><span className={dueInfo(t)?.overdue ? 'text-red-700 font-medium' : ''}>{t.due_date ? fmtDate(t.due_date) : '—'}</span><DueTag t={t} /></span></Field>}
              {t.completed_at && <Field k="Completed">{fmtDT(t.completed_at)}</Field>}
              {t.closed_at && <Field k="Closed">{fmtDT(t.closed_at)}</Field>}
              {!client && whoDid(d.activity, /^In Testing →/) && <Field k="Tested by">{whoDid(d.activity, /^In Testing →/)}</Field>}
              {!client && t.completed_at && whoDid(d.activity, /→ Completed/) && <Field k="Completed by">{whoDid(d.activity, /→ Completed/)}</Field>}
              {!client && t.closed_at && whoDid(d.activity, /→ Closed/) && <Field k="Closed by">{whoDid(d.activity, /→ Closed/)}</Field>}
            </dl>

            {/* Status pipeline — everyone sees the stage; the actions below depend on the role. */}
            <Pipeline status={t.status} client={client} />
            <TicketActions d={d} t={t} client={client} admin={admin} isQa={isQa}
              setStatus={setStatus} setChanging={setChanging} setReturning={setReturning} />
          </Card>

          {/* New-work approval */}
          {pending && (
            <Card className="p-4 border-amber-300 bg-amber-50">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="text-sm text-amber-800"><b>New work — waiting for approval.</b> The assigned team can't start work on this ticket until an admin approves it.</div>
                {d.can.approve && <Button variant="primary" disabled={busy} onClick={approve}>{busy ? 'Approving…' : 'Approve'}</Button>}
              </div>
            </Card>
          )}
          {t.approval === 'approved' && (
            <div className="text-xs text-green-700 inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />Approved{t.approved_by_name ? ` by ${t.approved_by_name}` : ''}{t.approved_at ? ` · ${fmtDT(t.approved_at)}` : ''}
            </div>
          )}

          {/* Tabs */}
          <Card className="p-0 overflow-hidden">
            <div className="flex gap-1 border-b border-slate-200 px-3 overflow-x-auto" role="tablist">
              {TABS.map(x => (
                <button key={x.v} role="tab" aria-selected={tab === x.v} onClick={() => setTab(x.v)}
                  className={`px-3.5 py-3 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${tab === x.v ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
                  {x.label}{x.n ? <span className="ml-1.5 text-xs text-slate-400">{x.n}</span> : null}
                </button>
              ))}
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto">
              {tab === 'details' && <Details d={d} reload={load} me={user} />}
              {tab === 'time' && <TimeLogs d={d} live={live} me={user} />}
              {tab === 'comments' && <Comments d={d} reload={load} />}
              {tab === 'history' && <History d={d} />}
            </div>
          </Card>
        </div>

        {/* Timer side card */}
        {!client && <div className="space-y-4 lg:sticky lg:top-6">
          {!admin && <Card className="p-5">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Your timer</div>
            <div className={`mt-2 font-mono text-4xl font-semibold tabular-nums ${running ? 'text-green-700' : d.my_timer.state === 'paused' ? 'text-amber-700' : 'text-slate-800'}`}>{clock(session)}</div>
            <div className="text-xs text-slate-500 mt-1">{running ? 'Running' : d.my_timer.state === 'paused' ? 'Paused, resume when you are back' : closed ? 'Completed' : 'Not started'}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              {pending && d.my_timer.state === 'idle' && <p className="w-full text-sm text-amber-700">Waiting for admin approval — the timer can't start until this New work ticket is approved.</p>}
              {!pending && closed && d.my_timer.state === 'idle' && <p className="w-full text-sm text-slate-500">This ticket is {t.status === 'closed' ? 'closed' : 'completed'}. Move it back to another status to start a timer.</p>}
              {!pending && !closed && d.my_timer.state === 'idle' && !d.can.timer && <p className="w-full text-sm text-slate-500">Only the people assigned to this ticket can start its timer.</p>}
              {!pending && !closed && d.my_timer.state === 'idle' && d.can.timer && <Button variant="primary" disabled={busy} onClick={() => ask('start')}><Play size={15} className="inline -mt-0.5 mr-1" />Start timer</Button>}
              {running && <Button disabled={busy} onClick={() => ask('pause')}><Pause size={15} className="inline -mt-0.5 mr-1" />Pause</Button>}
              {d.my_timer.state === 'paused' && <Button variant="primary" disabled={busy} onClick={() => ask('resume')}><Play size={15} className="inline -mt-0.5 mr-1" />Resume</Button>}
              {d.my_timer.state !== 'idle' && <Button variant="danger" disabled={busy} onClick={() => setStopping(true)}><Square size={14} className="inline -mt-0.5 mr-1" />Stop</Button>}
              {!pending && <Button variant="ghost" onClick={() => setLogging(true)}><PlusCircle size={15} className="inline -mt-0.5 mr-1" />Log time</Button>}
            </div>
          </Card>}
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-slate-600">Total time spent</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">{dur(total)}</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {d.per_user.map(u => (
                <div key={u.user_id} className="flex items-center gap-2.5">
                  <Avatar photo={u.photo} name={u.user_name} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-800 truncate">{u.user_name}</div>
                    <div className="text-xs text-slate-500 truncate">{u.role_name || '—'}</div>
                  </div>
                  <span className="text-sm tabular-nums text-slate-700">{dur(u.seconds + (u.user_id === user.id ? live : 0))}</span>
                </div>
              ))}
              {!d.per_user.length && <p className="text-sm text-slate-400">No time logged yet.</p>}
            </div>
          </Card>
          {d.assignees.length > 0 && (
            <Card className="p-5">
              <div className="text-sm font-medium text-slate-600 mb-2.5">Assigned to</div>
              <div className="space-y-2">
                {d.assignees.map(a => (
                  <div key={a.id} className="flex items-center gap-2.5"><Avatar photo={a.photo} name={a.name} size={26} />
                    <div className="min-w-0"><div className="text-sm text-slate-800 truncate">{a.name}</div><div className="text-xs text-slate-500">{a.role_name || a.emp_no}</div></div></div>
                ))}
              </div>
            </Card>
          )}
        </div>}
      </div>

      {asking && <TimerConfirm action={asking} ticket={t} session={session} other={other} onClose={() => setAsking(null)}
        onConfirm={async () => { if (await timer(asking, null, !!other)) { toast.success(other ? `${other.ticket_no} timer stopped and time saved. Timer ${asking === 'resume' ? 'resumed' : 'started'} on ${t.ticket_no}.` : asking === 'pause' ? 'Timer paused.' : asking === 'resume' ? 'Timer resumed.' : 'Timer started.'); setAsking(null) } }} />}
      {stopping && <StopDialog onClose={() => setStopping(false)} onStop={async note => { if (await timer('stop', note)) { setStopping(false); toast.success('Timer stopped and time saved.') } }} session={session} />}
      {logging && <LogTimeDialog ticket={t} onClose={() => setLogging(false)} onDone={() => { setLogging(false); load() }} />}
      {editing && <EditTicket d={d} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load() }} />}
      {changing && <ClientChangeDialog t={t} onClose={() => setChanging(false)} onDone={() => { setChanging(false); toast.success('Sent to the team. The ticket is reopened.'); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
      {returning && <QaReturnDialog t={t} onClose={() => setReturning(false)} onSubmit={qaReturn} />}
    </div>
  )
}

// Name on the latest status change whose "From → To" note matches, e.g. who moved it out of testing.
const whoDid = (activity, re) => [...(activity || [])].reverse().find(a => a.action === 'status' && re.test(a.detail || ''))?.user_name

const Field = ({ k, children }) => (
  <div className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="text-slate-800 truncate">{children}</dd></div>
)

/* ---------- Details tab: description + attachments ---------- */
function Details({ d, reload, me }) {
  const [files, setFiles] = useState([])
  const [links, setLinks] = useState([])
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  // Timeline (New work): admins add manual work+time rows or upload reference files.
  const [tlWork, setTlWork] = useState('')
  const [tlMin, setTlMin] = useState('')
  const [tlBusy, setTlBusy] = useState(false)
  const addTlManual = async () => {
    if (!tlWork.trim()) { toast.error('Describe the work.'); return }
    setTlBusy(true)
    try { await api(`/tickets/${d.ticket.id}/timeline`, { method: 'POST', body: { work: tlWork.trim(), minutes: Number(tlMin) || 0 } }); setTlWork(''); setTlMin(''); reload() }
    catch (e) { toast.error(e.message) } finally { setTlBusy(false) }
  }
  const addTlFile = async file => {
    if (!file) return
    setTlBusy(true)
    const fd = new FormData(); fd.append('file', file)
    try { await sendForm(`/tickets/${d.ticket.id}/timeline`, fd); toast.success('Added to timeline.'); reload() }
    catch (e) { toast.error(e.message) } finally { setTlBusy(false) }
  }
  const removeTl = async e => { try { await api(`/tickets/${d.ticket.id}/timeline/${e.id}`, { method: 'DELETE' }); reload() } catch (x) { toast.error(x.message) } }
  const timeline = d.timeline || []
  const showTimeline = !d.client && (d.ticket.type === 'new_work' || timeline.length > 0)
  const save = async () => {
    const ls = links.map(l => l.trim()).filter(Boolean)
    if (!files.length && !ls.length) { toast.error('Choose a file or enter a link.'); return }
    const fd = new FormData()
    files.forEach(x => fd.append('files', x)); fd.append('links', JSON.stringify(ls))
    setBusy(true)
    try { await sendForm(`/tickets/${d.ticket.id}/attachments`, fd); toast.success('Attachments added.'); setFiles([]); setLinks([]); setAdding(false); reload() }
    catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  const remove = async a => {
    try { await api(`/tickets/${d.ticket.id}/attachments/${a.id}`, { method: 'DELETE' }); toast.success('Removed.'); reload() } catch (e) { toast.error(e.message) }
  }
  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-sm font-semibold text-slate-800 mb-1.5">Issue details</h3>
        {d.ticket.description ? <p className="text-sm text-slate-700 whitespace-pre-line break-words">{d.ticket.description}</p> : <p className="text-sm text-slate-400">No details added.</p>}
      </section>
      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-800">Attachments <span className="text-slate-400 font-normal">({d.attachments.length})</span></h3>
          {d.can.attach && !adding && <button onClick={() => setAdding(true)} className="text-sm font-medium text-indigo-600 hover:underline">Add files or links</button>}
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          {d.attachments.map(a => {
            const I = a.kind === 'link' ? Link2 : fileIcon(a.mime_type)
            const href = a.kind === 'link' ? a.url : `/api/tickets/files/${a.id}`
            return (
              <div key={a.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2">
                <I size={16} className="text-slate-500 shrink-0" />
                <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 text-sm text-indigo-600 hover:underline truncate" title={a.original_name || a.url}>{a.original_name || a.url.replace(/^https?:\/\//, '')}</a>
                {a.kind === 'file' && <a href={`${href}?download=1`} className="text-slate-400 hover:text-indigo-600 p-0.5" title="Download"><Download size={14} /></a>}
                {(d.can.delete || a.uploaded_by_name === me.name) && <button onClick={() => remove(a)} className="text-slate-400 hover:text-red-600 p-0.5" title="Remove"><Trash2 size={14} /></button>}
              </div>
            )
          })}
        </div>
        {!d.attachments.length && !adding && <p className="text-sm text-slate-400">No attachments.</p>}
        {!!d.voice_notes?.length && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-2">
              <Mic size={14} className="text-slate-500" />Voice recordings <span className="text-slate-400 font-normal">({d.voice_notes.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mb-2">The original speech behind the auto-translated details. Internal only — not visible to clients.</p>
            <div className="space-y-2">
              {d.voice_notes.map((v, i) => (
                <div key={v.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                  <audio controls preload="none" src={`/api/tickets/voice-notes/${v.id}`} className="h-9 min-w-0 flex-1" />
                  <a href={`/api/tickets/voice-notes/${v.id}?download=1`} className="text-slate-400 hover:text-indigo-600 p-0.5 shrink-0" title="Download recording"><Download size={14} /></a>
                </div>
              ))}
            </div>
          </div>
        )}
        {adding && (
          <div className="mt-3 space-y-3">
            <AttachPicker files={files} setFiles={setFiles} links={links} setLinks={setLinks} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setAdding(false); setFiles([]); setLinks([]) }}>Cancel</Button>
              <Button variant="primary" disabled={busy} onClick={save}>{busy ? 'Uploading…' : 'Add'}</Button>
            </div>
          </div>
        )}
      </section>
      {showTimeline && (
        <section>
          <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-1"><ListChecks size={15} className="text-slate-500" />Timeline <span className="text-slate-400 font-normal">({timeline.length})</span></h3>
          <p className="text-xs text-slate-500 mb-2">Planned works and times for this New work, with any reference files. Managed by admins.</p>
          <div className="space-y-2">
            {timeline.map(e => {
              const I = e.kind === 'file' ? fileIcon(e.mime_type) : FileText
              const href = `/api/tickets/timeline-files/${e.id}`
              return (
                <div key={e.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2">
                  <I size={16} className="text-slate-500 shrink-0" />
                  {e.kind === 'file'
                    ? <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 text-sm text-indigo-600 hover:underline truncate" title={e.original_name}>{e.original_name}</a>
                    : <span className="min-w-0 flex-1 text-sm text-slate-800 break-words">{e.work}</span>}
                  {e.kind === 'manual' && e.minutes > 0 && <span className="text-xs tabular-nums text-slate-500 shrink-0">{dur(e.minutes * 60)}</span>}
                  {e.kind === 'file' && <a href={`${href}?download=1`} className="text-slate-400 hover:text-indigo-600 p-0.5" title="Download"><Download size={14} /></a>}
                  {d.can.timeline && <button onClick={() => removeTl(e)} className="text-slate-400 hover:text-red-600 p-0.5" title="Remove"><Trash2 size={14} /></button>}
                </div>
              )
            })}
            {!timeline.length && <p className="text-sm text-slate-400">No timeline entries yet.</p>}
          </div>
          {d.can.timeline && (
            <div className="mt-3 rounded-xl border border-slate-200 p-3 space-y-2.5">
              <div className="flex flex-wrap items-end gap-2">
                <input value={tlWork} onChange={e => setTlWork(e.target.value)} maxLength={500} placeholder="Work / task" className="flex-1 min-w-[180px] border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
                <input value={tlMin} onChange={e => setTlMin(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Minutes" className="w-28 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
                <Button variant="primary" disabled={tlBusy} onClick={addTlManual}>Add</Button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 cursor-pointer">
                <Upload size={14} />{tlBusy ? 'Uploading…' : 'Upload file (image, PDF or Excel)'}
                <input type="file" className="hidden" disabled={tlBusy} accept="image/*,application/pdf,.xls,.xlsx,.csv" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; addTlFile(f) }} />
              </label>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

/* ---------- Time Logs tab ---------- */
// A reopen = a status change out of Completed or Closed. Each one starts a new round of work.
// Hand-logged time is filed at 09:00 of its date, so it is placed by when it was entered: the nth
// "manual" event of a person pairs with their nth hand log (both written in one transaction).
function reopenRounds(activity, logs, events) {
  const reopens = activity.filter(a => a.action === 'status' && /^(Completed|Closed) →/.test(a.detail || ''))
  const entered = new Map()
  const byId = (a, b) => a.id - b.id
  for (const uid of new Set(logs.map(l => l.user_id))) {
    const ev = events.filter(e => e.action === 'manual' && e.user_id === uid).sort(byId)
    logs.filter(l => l.source === 'manual' && l.user_id === uid).sort(byId).forEach((l, i) => ev[i] && entered.set(l.id, ev[i].at))
  }
  const roundOf = l => reopens.filter(r => String(r.at).localeCompare(String(entered.get(l.id) || l.started_at)) <= 0).length
  return [{ n: 0 }, ...reopens.map((r, i) => ({ n: i + 1, at: r.at, by: r.user_name, detail: r.detail }))]
    .map(r => ({ ...r, logs: logs.filter(l => roundOf(l) === r.n) }))
}

function TimeLogs({ d, live, me }) {
  const rounds = reopenRounds(d.activity, d.time_logs, d.time_events)
  const secs = l => l.seconds + (!l.ended_at && l.user_id === me.id ? live : 0)
  return (
    <div className="space-y-6">
      {rounds.length > 1 && (
        <section>
          <h3 className="text-sm font-semibold text-slate-800 mb-2">By round (reopened {rounds.length - 1} time{rounds.length > 2 ? 's' : ''})</h3>
          <Table head={['Round', 'Started', 'Time', 'Who']} rows={rounds} render={r => {
            const people = new Map()
            for (const l of r.logs) people.set(l.user_name, (people.get(l.user_name) || 0) + secs(l))
            return (
              <tr key={r.n} className="align-top">
                <td className="font-medium text-slate-800 whitespace-nowrap">{r.n ? `Reopen ${r.n}` : 'First round'}</td>
                <td className="text-slate-600">{r.n ? <>{fmtDT(r.at)}<div className="text-xs text-slate-500">{r.by || 'Someone'} · {r.detail}</div></> : 'When the ticket was raised'}</td>
                <td className="font-semibold tabular-nums text-slate-800 whitespace-nowrap">{dur(r.logs.reduce((s, l) => s + secs(l), 0))}</td>
                <td className="text-slate-600">{people.size ? [...people].map(([n, s]) => `${n} ${dur(s)}`).join(', ') : '—'}</td>
              </tr>
            )
          }} />
        </section>
      )}
      {d.per_user.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-slate-800 mb-2">By person</h3>
          <Table head={['User', 'Role', 'Total', 'Sessions', 'Starts', 'Pauses', 'Resumes', 'Stops']} filters={[u => u.user_name, { select: true, get: u => u.role_name }, null, null, null, null, null, null]} rows={d.per_user} render={u => (
              <tr key={u.user_id}>
                <td><div className="flex items-center gap-2"><Avatar photo={u.photo} name={u.user_name} size={26} /><span className="font-medium text-slate-800">{u.user_name}</span></div></td>
                <td className="text-slate-600">{u.role_name || '—'}</td>
                <td className="font-semibold tabular-nums text-slate-800">{dur(u.seconds + (u.user_id === me.id ? live : 0))}</td>
                {['sessions', 'starts', 'pauses', 'resumes', 'stops'].map(k => <td key={k} className="tabular-nums text-slate-600">{u[k]}</td>)}
              </tr>
            )} />
        </section>
      )}
      <section>
        <h3 className="text-sm font-semibold text-slate-800 mb-2">Every stretch of work</h3>
        {!d.time_logs.length ? <p className="text-sm text-slate-400">No time logged yet. Use Start timer or Log time.</p> : (
          <Table head={['User', 'Duration', 'Date', 'From – to', 'Notes']} filters={[l => l.user_name, null, null, null, l => l.note]} rows={d.time_logs} render={l => (
              <tr key={l.id} className="align-top">
                <td><div className="flex items-center gap-2"><Avatar photo={l.photo} name={l.user_name} size={26} />
                  <div><div className="font-medium text-slate-800">{l.user_name}</div><div className="text-xs text-slate-500">{l.role_name || '—'}</div></div></div></td>
                <td className="tabular-nums whitespace-nowrap font-medium text-slate-800">{dur(l.seconds + (!l.ended_at && l.user_id === me.id ? live : 0))}{!l.ended_at && <span className="ml-1.5 text-xs text-green-700">running</span>}</td>
                <td className="whitespace-nowrap text-slate-600">{fmtDate(dayOf(l.started_at))}</td>
                <td className="whitespace-nowrap text-slate-600">{l.source === 'manual' ? <span className="text-xs rounded bg-slate-100 px-1.5 py-0.5">Logged by hand</span>
                  : <>{fmtDT(l.started_at).split(', ').pop()} – {l.ended_at ? fmtDT(l.ended_at).split(', ').pop() : 'now'}</>}</td>
                <td className="text-slate-600 max-w-[280px]"><span className="line-clamp-2">{l.note || '—'}</span></td>
              </tr>
            )} />
        )}
      </section>
    </div>
  )
}

/* ---------- Comments tab ---------- */
function Comments({ d, reload }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async e => {
    e.preventDefault()
    if (!body.trim()) return
    setBusy(true)
    try { await api(`/tickets/${d.ticket.id}/comments`, { method: 'POST', body: { body: body.trim() } }); setBody(''); reload() }
    catch (x) { toast.error(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      {d.comments.map(c => (
        <div key={c.id} className="flex gap-3">
          <Avatar photo={c.photo} name={c.user_name} size={32} />
          <div className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5">
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
              <b className="text-sm text-slate-800">{c.user_name}</b>{c.role_name && <span>· {c.role_name}</span>}<span>· {fmtDT(c.created_at)}</span>
              {c.source === 'time_note' && <span className="inline-flex items-center gap-1 rounded bg-amber-50 text-amber-700 px-1.5 py-0.5"><StickyNote size={11} />Work note</span>}
            </div>
            <p className="text-sm text-slate-700 mt-1 whitespace-pre-line break-words">{c.body}</p>
          </div>
        </div>
      ))}
      {!d.comments.length && <p className="text-sm text-slate-400">No comments yet. Notes added when stopping the timer also appear here.</p>}
      <form onSubmit={send} className="flex gap-2 items-end pt-2">
        <Textarea className="flex-1" rows={2} value={body} onChange={e => setBody(e.target.value)} maxLength={5000} placeholder="Write a comment or note…"
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e) }} aria-label="Comment" />
        <Button type="submit" variant="primary" disabled={busy || !body.trim()} title="Send (Ctrl+Enter)"><Send size={15} className="inline -mt-0.5 mr-1" />Send</Button>
      </form>
    </div>
  )
}

/* ---------- History tab: timer clicks + ticket changes, by day ---------- */
function History({ d }) {
  const items = [
    ...d.time_events.map(e => ({ key: `e${e.id}`, at: e.at, who: e.user_name, ...ACTION[e.action], note: e.note })),
    ...d.activity.map(a => ({ key: `a${a.id}`, at: a.at, who: a.user_name, label: a.action === 'created' ? 'Raised the ticket' : a.action === 'status' ? 'Changed status' : a.action === 'edited' ? 'Edited' : a.action[0].toUpperCase() + a.action.slice(1), icon: a.action === 'status' ? Clock : a.action === 'created' ? FileText : Pencil, cls: 'bg-indigo-50 text-indigo-700', note: a.action === 'created' ? null : a.detail })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  const days = [...new Set(items.map(i => dayOf(i.at)))]
  if (!items.length) return <p className="text-sm text-slate-400">Nothing yet.</p>
  return (
    <div className="space-y-5">
      {days.map(day => (
        <section key={day}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{fmtDate(day)}</h3>
          <ol className="relative border-l border-slate-200 ml-3 space-y-3">
            {items.filter(i => dayOf(i.at) === day).map(i => (
              <li key={i.key} className="ml-5">
                <span className={`absolute -left-3 w-6 h-6 rounded-full grid place-items-center ${i.cls}`}><i.icon size={12} /></span>
                <div className="text-sm text-slate-800"><b>{i.who || 'Someone'}</b> · {i.label}<span className="text-slate-500"> · {fmtDT(i.at).split(', ').pop()}</span></div>
                {i.note && <div className="text-sm text-slate-600 mt-0.5 break-words">{i.note}</div>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

/* ---------- Dialogs ---------- */
const ASK = {
  start: { title: 'Start the timer?', text: 'Your time on this ticket will start counting now.', btn: 'Start timer', busy: 'Starting…', icon: Play, variant: 'primary', cls: 'bg-green-100 text-green-700' },
  pause: { title: 'Pause the timer?', text: 'The time stops counting until you resume. This session is kept.', btn: 'Pause', busy: 'Pausing…', icon: Pause, variant: 'default', cls: 'bg-amber-100 text-amber-700' },
  resume: { title: 'Resume the timer?', text: 'Your time continues from where you paused.', btn: 'Resume', busy: 'Resuming…', icon: Play, variant: 'primary', cls: 'bg-indigo-100 text-indigo-700' },
}
export function TimerConfirm({ action, ticket, session, other, onClose, onConfirm }) {
  const a = ASK[action]
  const [busy, setBusy] = useState(false)
  const go = async () => { setBusy(true); await onConfirm(); setBusy(false) }
  return (
    <Modal title={a.title} sub={`${ticket.ticket_no} · ${ticket.title}`} onClose={busy ? () => {} : onClose} size="max-w-sm">
      <div className="p-5 space-y-4 text-center">
        <span className={`w-12 h-12 mx-auto rounded-full grid place-items-center ${a.cls}`}><a.icon size={22} /></span>
        <p className="text-sm text-slate-600">{a.text}</p>
        {other && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 text-left">
            Your timer is already running on <b>{other.ticket_no}</b>{other.title ? ` (${other.title})` : ''}. {action === 'resume' ? 'Resuming' : 'Starting'} here will <b>stop that timer</b> (its time is saved) and {action === 'resume' ? 'resume' : 'start'} this one.
          </div>
        )}
        {action !== 'start' && <p className="font-mono text-2xl font-semibold tabular-nums text-slate-800">{clock(session)}</p>}
        <div className="flex gap-2 justify-center">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={a.variant} onClick={go} disabled={busy} autoFocus>{busy ? a.busy : other ? `Stop ${other.ticket_no} & ${action === 'resume' ? 'resume' : 'start'} here` : a.btn}</Button>
        </div>
      </div>
    </Modal>
  )
}

function StopDialog({ onClose, onStop, session }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title="Stop timer" sub={`This session: ${dur(session)}`} onClose={onClose} size="max-w-md">
      <div className="p-5 space-y-4">
        <Textarea label="What did you do? (optional)" rows={3} value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="e.g. Fixed the field mapping, testing pending" />
        <p className="text-xs text-slate-500">The note is saved with this time and also added to the comments.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Keep running</Button>
          <Button variant="danger" disabled={busy} onClick={async () => { setBusy(true); await onStop(note.trim()); setBusy(false) }}>{busy ? 'Stopping…' : 'Stop timer'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// Client "not working / request changes": a note (with voice typing) + the voice recording, which
// reopens the ticket to Open and is stored on it for the team.
// Status pipeline stepper. Clients see a simplified 3-stage view; the team sees all five.
function Pipeline({ status, client }) {
  const steps = client
    ? [['open', 'In progress'], ['completed', 'Ready for your review'], ['closed', 'Closed']]
    : STATUSES.map(s => [s.v, s.label])
  const cur = client ? clientStatus(status) : status
  let idx = steps.findIndex(s => s[0] === cur); if (idx < 0) idx = 0
  return (
    <div className="flex items-center mt-5">
      {steps.map(([v, label], i) => {
        const done = i < idx, on = i === idx
        const ball = done
          ? { background: 'var(--t-ok)', borderColor: 'var(--t-ok)', color: '#fff' }
          : on
            ? { background: 'var(--t-violet)', borderColor: 'var(--t-violet)', color: '#fff', boxShadow: '0 0 0 4px var(--t-violet-tint)' }
            : { background: 'var(--t-surface)', borderColor: 'var(--t-line)', color: 'var(--t-fg-3)' }
        return (
          <div key={v} className={`flex items-center ${i < steps.length - 1 ? 'flex-1' : ''}`}>
            <div className="flex flex-col items-center gap-1.5 min-w-[78px]">
              <div className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold border-2" style={ball}>{done ? '✓' : i + 1}</div>
              <span className={`text-[11px] text-center whitespace-nowrap ${done || on ? 'text-fg' : 'text-fg-3'}`}>{label}</span>
            </div>
            {i < steps.length - 1 && <div className="flex-1 h-0.5 -mt-5" style={{ background: i < idx ? 'var(--t-ok)' : 'var(--t-line)' }} />}
          </div>
        )
      })}
    </div>
  )
}

// The status actions each role can take. Admins deliberately get none — status moves only
// as the team and the client act on the ticket.
function TicketActions({ d, t, client, admin, isQa, setStatus, setChanging, setReturning }) {
  const st = t.status, can = d.can
  const qaCanClose = isQa && t.source !== 'client'
  let btns = null
  if (client) {
    btns = <>
      {can.change && <Button variant="default" onClick={() => setChanging(true)}>Not working — reopen</Button>}
      {can.close && st !== 'closed' && <Button variant="primary" onClick={() => setStatus('closed')}>Close ticket</Button>}
    </>
  } else if (admin) {
    btns = <span className="text-sm text-fg-3">Status moves as the team and client act on this ticket — admins don't change it here.</span>
  } else if (isQa) {
    btns = <>
      {(st === 'in_testing' || (['completed', 'closed'].includes(st) && qaCanClose)) && <Button variant="danger" onClick={() => setReturning(true)}>↩ {st === 'closed' ? 'Reopen for developer' : 'Return to developer'}</Button>}
      {/* Internal tickets close on pass (the API does it); client tickets wait for the client to close. */}
      {st === 'in_testing' && <Button variant="success" onClick={() => setStatus('completed')}>{qaCanClose ? '✓ Pass & close' : '✓ Mark passed'}</Button>}
      {qaCanClose && !['closed', 'in_testing'].includes(st) && <Button variant="default" onClick={() => setStatus('closed')}>Close (internal)</Button>}
    </>
  } else {
    // Developer: mark their own work completed first, then hand it to testing (strict order).
    btns = <>
      {can.status && ['open', 'in_progress'].includes(st) && <Button variant="default" onClick={() => setStatus('dev_completed')}>✓ Mark completed</Button>}
      {can.status && st === 'dev_completed' && <Button variant="default" onClick={() => setStatus('in_progress')}>↺ Reopen</Button>}
      {can.status && ['open', 'in_progress', 'dev_completed'].includes(st) && <Button variant="primary" onClick={() => setStatus('in_testing')}>⇅ Move to testing</Button>}
      {st === 'in_testing' && <span className="text-sm text-fg-3">With the testing team…</span>}
    </>
  }
  if (!btns || (Array.isArray(btns.props?.children) && btns.props.children.every(c => !c))) return null
  return <div className="mt-5 pt-4 border-t border-line flex flex-wrap gap-2 items-center">{btns}</div>
}

// Testing team → send a ticket back to the developer with a required reason.
export function QaReturnDialog({ t, onClose, onSubmit }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!note.trim()) { toast.error('Add a reason so the developer knows what to fix.'); return }
    setBusy(true)
    try { await onSubmit(note.trim()) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Return ${t.ticket_no} to the developer`} sub="This reopens the ticket and sends it back as In Progress. The reason is added to the comments." onClose={busy ? () => {} : onClose} size="max-w-lg">
      <div className="p-5 space-y-3">
        <span className="text-xs font-medium text-fg-2">What still needs fixing?</span>
        <Textarea rows={4} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Totals are still off by 1 cent on multi-currency invoices — please re-check the export." />
        <div className="flex justify-end gap-2">
          <Button variant="default" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" onClick={submit} disabled={busy}>{busy ? 'Sending…' : 'Send back to developer'}</Button>
        </div>
      </div>
    </Modal>
  )
}

function ClientChangeDialog({ t, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [splitting, setSplitting] = useState(false)
  const voiceClip = useRef(null)
  const splitTasks = async () => {
    if (!note.trim()) { toast.error('Add a description first, then split it into tasks.'); return }
    setSplitting(true)
    try {
      const { tasks } = await api('/tickets/split-tasks', { method: 'POST', body: { text: note } })
      if (tasks) setNote(tasks)
      else toast.error('Could not split tasks. Try rephrasing the description.')
    } catch (x) { toast.error(x.message) } finally { setSplitting(false) }
  }
  const submit = async () => {
    if (!note.trim() && !voiceClip.current) { toast.error('Describe what needs changing, or record a voice note.'); return }
    const fd = new FormData()
    if (note.trim()) fd.append('note', note.trim())
    const blob = voiceClip.current
    if (blob) fd.append('voice', blob, `voice.${/mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : /mpeg/.test(blob.type) ? 'mp3' : /wav/.test(blob.type) ? 'wav' : 'webm'}`)
    setBusy(true)
    try { await sendForm(`/tickets/${t.id}/client-change`, fd); onDone() }
    catch (e) { setBusy(false); toast.error(e.message) }
  }
  return (
    <Modal title={`Request changes on ${t.ticket_no}`} sub="Tell the team what isn't working. This reopens the ticket." onClose={busy ? () => {} : onClose} size="max-w-lg">
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">What needs to change?</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={splitTasks} disabled={splitting || busy}
              title="Use AI to split the description into task points"
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border border-slate-200 text-violet-600 hover:bg-violet-50 transition disabled:opacity-60">
              {splitting ? <><span className="w-3 h-3 rounded-full border-2 border-violet-300 border-t-violet-600 animate-spin" />Splitting…</>
                : <><Sparkles size={13} />Split tasks</>}
            </button>
            <VoiceInput onAudio={b => { voiceClip.current = b }} onText={x => setNote(s => (s ? `${s.replace(/\s+$/, '')} ` : '') + x)} />
          </div>
        </div>
        <Textarea rows={4} value={note} onChange={e => setNote(e.target.value)} maxLength={5000} placeholder="e.g. The totals on the report screen are wrong when…" />
        <p className="text-xs text-slate-500 flex items-center gap-1.5"><Mic size={12} className="shrink-0" />Speak in any language — it's converted to English, and your recording is saved for the team.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={busy}>{busy ? 'Sending…' : 'Send & reopen'}</Button>
        </div>
      </div>
    </Modal>
  )
}

function LogTimeDialog({ ticket, onClose, onDone }) {
  const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const [f, setF] = useState({ date: iso, h: '', m: '', note: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault()
    const minutes = (Number(f.h) || 0) * 60 + (Number(f.m) || 0)
    if (!minutes) { setErr('Enter the hours or minutes spent.'); return }
    if (minutes > 1440) { setErr('At most 24 hours in one entry.'); return }
    setBusy(true)
    try { await api(`/tickets/${ticket.id}/time`, { method: 'POST', body: { date: f.date, minutes, note: f.note.trim() || undefined } }); toast.success(`${dur(minutes * 60)} logged.`); onDone() }
    catch (x) { setBusy(false); toast.error(x.message) }
  }
  const num = (k, max) => e => { setErr(''); setF(s => ({ ...s, [k]: e.target.value.replace(/\D/g, '').slice(0, 2) })); void max }
  return (
    <Modal title="Log time" sub={`${ticket.ticket_no} · for time you forgot to track`} onClose={onClose} size="max-w-md">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <DatePicker label="Date" value={f.date} onChange={v => setF(s => ({ ...s, date: v || iso }))} maxYear={today.getFullYear()} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Hours" inputMode="numeric" value={f.h} onChange={num('h', 24)} placeholder="0" />
          <Input label="Minutes" inputMode="numeric" value={f.m} onChange={num('m', 59)} placeholder="0" />
        </div>
        {err && <p className="text-xs text-red-600 -mt-2">{err}</p>}
        <Textarea label="Notes (optional)" rows={2} value={f.note} onChange={e => setF(s => ({ ...s, note: e.target.value }))} maxLength={1000} placeholder="What you worked on" />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Log time'}</Button>
        </div>
      </form>
    </Modal>
  )
}

function EditTicket({ d, onClose, onSaved }) {
  const t = d.ticket
  const [f, setF] = useState({ title: t.title, description: t.description || '', type: t.type, priority: t.priority, reported_by: t.reported_by, reporter_name: t.reporter_name || '', due_date: t.due_date ? String(t.due_date).slice(0, 10) : '', assignee_ids: d.assignees.map(a => a.id) })
  const [employees, setEmployees] = useState([])
  const [memberIds, setMemberIds] = useState(new Set())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const loadEmployees = () => api('/tickets/options').then(x => {
    setEmployees(x.employees)
    const proj = x.projects.find(p => p.id === t.project_id)
    setMemberIds(new Set(proj?.members || []))
  }).catch(() => {})
  useEffect(() => { loadEmployees() }, [])
  const qa = useQuickAdd() // "+ Add new employee" inside the assignee list
  const set = (k, v) => setF(s => ({ ...s, [k]: v }))
  const submit = async e => {
    e.preventDefault()
    if (!f.title.trim()) { setErr('Issue title is required.'); return }
    setBusy(true)
    try { await api(`/tickets/${t.id}`, { method: 'PUT', body: { ...f, assignee_ids: f.assignee_ids.map(Number) } }); toast.success('Ticket updated.'); onSaved() }
    catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title={`Edit ${t.ticket_no}`} onClose={onClose} size="max-w-2xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <Input label="Issue" req value={f.title} error={err} onChange={e => { setErr(''); set('title', e.target.value) }} maxLength={200} />
        <Textarea label="Details (optional)" rows={4} value={f.description} onChange={e => set('description', e.target.value)} maxLength={5000} />
        <div className="grid sm:grid-cols-3 gap-3">
          <Dropdown label="Type" value={f.type} onChange={v => set('type', v)} options={typeOptionsWith(f.type)} />
          <Dropdown label="Priority" value={f.priority} onChange={v => set('priority', v)} options={priorityOptionsWith(f.priority)} />
          <Dropdown label="Reported By" value={f.reported_by} onChange={v => set('reported_by', v)} options={opts(REPORTERS)} />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Reporter Name (optional)" value={f.reporter_name} onChange={e => set('reporter_name', e.target.value)} maxLength={160} />
          <DatePicker label="Due Date (optional)" value={f.due_date} onChange={v => set('due_date', v || '')} />
        </div>
        <MultiSelect label="Assign To (optional)" value={f.assignee_ids} onChange={v => set('assignee_ids', v)} placeholder="Select employees"
          options={[...employees].sort((a, b) => (memberIds.has(b.id) ? 1 : 0) - (memberIds.has(a.id) ? 1 : 0)).map(e => ({ value: e.id, label: `${e.role_name ? `${e.name} · ${e.role_name}` : e.name}${memberIds.has(e.id) ? ' · on this project' : ''}` }))}
          {...qa.props('employee', async id => { await loadEmployees(); setF(s => ({ ...s, assignee_ids: [...s.assignee_ids, id] })) })} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
        </div>
      </form>
      {qa.node}
    </Modal>
  )
}
