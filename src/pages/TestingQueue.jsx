import { useEffect, useMemo, useState } from 'react'
import { FlaskConical, RotateCcw, CheckCircle2, X, Clock, Plus, Play, Pause, Square } from 'lucide-react'
import { api } from '../lib/api.js'
import { SelfAllotForm } from './WorkAllotment.jsx'
import { fmtDT, clock } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Modal, Textarea, useTableTools } from '../components/ui.jsx'

const Q_FILTERS = [t => t.text, { select: true, get: t => t.project_name }, { select: true, get: t => t.priority }, { select: true, get: t => t.moved_by_name }]
const Q_LABELS = ['Task', 'Project', 'Priority', 'Moved by']

// Status chip (shared vocabulary with My Tasks).
const ST = {
  not_started: { label: 'Not started', color: 'var(--t-fg-3)' },
  in_testing: { label: 'In Testing', color: 'var(--t-violet)' },
  returned: { label: 'Returned', color: 'var(--t-off)' },
  completed: { label: 'Completed', color: 'var(--t-ok)' },
}
const StatusChip = ({ status }) => {
  const c = ST[status] || ST.in_testing
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-surface-2" style={{ color: c.color }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: c.color }} />{c.label}
    </span>
  )
}
const PR = { high: { t: 'High', c: 'var(--t-off)' }, medium: { t: 'Medium', c: 'var(--t-idle)' }, low: { t: 'Low', c: 'var(--t-fg-3)' } }
const PrChip = ({ p }) => p && PR[p] ? <span className="text-[11px] font-semibold" style={{ color: PR[p].c }}>{PR[p].t}</span> : null

const TABS = [
  { v: '', label: 'All', line: 'border-violet' },
  { v: 'not_started', label: 'Not started', line: 'border-slate-400' },
  { v: 'in_testing', label: 'In Testing', line: 'border-violet' },
  { v: 'returned', label: 'Returned', line: 'border-rose-500' },
  { v: 'completed', label: 'Completed', line: 'border-emerald-500' },
]

export default function TestingQueue() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('')
  const [returning, setReturning] = useState(null) // the task being returned
  const [adding, setAdding] = useState(false) // tester allotting themselves a new task
  const [fetchedAt, setFetchedAt] = useState(() => Date.now())
  const [, tick] = useState(0)
  const anyRunning = (data?.tasks || []).some(t => t.timer?.state === 'running')
  useEffect(() => { if (!anyRunning) return; const id = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(id) }, [anyRunning])

  // Testing timer. Starting a not-started task moves it to In Testing, so follow it there.
  // The clock changes the moment the button is pressed (no waiting for the server); the server's answer then
  // replaces it. If the server refuses, reloading puts the real state back.
  const timer = async (t, action) => {
    const now = Date.now(), st = t.timer?.state || 'idle'
    const live = (t.seconds || 0) + (st === 'running' ? Math.floor((now - (t._base || fetchedAt)) / 1000) : 0)
    const next = { start: 'running', resume: 'running', pause: 'paused', stop: 'idle' }[action]
    setData(d => d && { ...d, tasks: d.tasks.map(x => x === t
      ? { ...x, seconds: live, _base: now, timer: { ...(x.timer || {}), state: next }, status: action === 'start' && x.status === 'not_started' ? 'in_testing' : x.status }
      : x) })
    try {
      await api(`/work-allotments/${t.allotment_id}/projects/${t.project_id}/tasks/${t.work_id}/timer`, { method: 'POST', body: { action } })
      toast.success(`Testing ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`)
      if (action === 'start' && tab) setTab('in_testing')
      load(true)
    } catch (e) { toast.error(e.message); load(true) }
  }

  // quiet: refresh in place after an action, without swapping the list for 'Loading…'.
  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    return api('/work-allotments/testing-queue')
      .then(d => { setData(d); setFetchedAt(Date.now()) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const counts = useMemo(() => {
    const c = { '': 0, not_started: 0, in_testing: 0, returned: 0, completed: 0 }
    for (const t of data?.tasks || []) { c['']++; if (c[t.status] != null) c[t.status]++ }
    return c
  }, [data])

  const act = async (task, action, reason) => {
    try {
      await api(`/work-allotments/items/${task.item_id}/tasks/${task.work_id}/status`, { method: 'POST', body: { action, ...(reason && { reason }) } })
      toast.success({ complete: 'Marked completed.', qa_complete: 'Marked completed.', qa_return: 'Sent back to the developer.', qa_close: 'Task closed.' }[action])
      setReturning(null)
      // Follow the task to its new tab when a tab is picked (closed has no tab).
      const next = { complete: 'completed', qa_complete: 'completed', qa_return: 'returned' }[action]
      if (next && tab) setTab(next)
      load(true)
    } catch (e) { toast.error(e.message) }
  }

  const rows = (data?.tasks || []).filter(t => !tab || t.status === tab)
  const qt = useTableTools(rows, Q_FILTERS)

  return (
    <div className="max-w-5xl">
      <PageHeader title="Testing Queue" sub="Everything waiting for the testing team to verify — and your own testing tasks."
        actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />New task</Button>} />
      {adding && <SelfAllotForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setTab('not_started'); load() }} />}

      {!loading && (
        <div className="flex flex-wrap gap-1 mb-4 border-b border-line">
          {TABS.map(t => {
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
        : !data?.tasks?.length ? (
          <Card className="p-10 text-center">
            <FlaskConical size={26} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">Nothing in the testing queue right now.</p>
            <p className="text-sm text-slate-400 mt-1">When a developer moves a task to testing, it shows up here.</p>
          </Card>
        ) : !rows.length ? (
          <Card className="p-10 text-center text-slate-500">Nothing in {TABS.find(t => t.v === tab)?.label.toLowerCase()} right now.</Card>
        ) : (
          <Card className="p-0 overflow-hidden">
            {qt.toolbar}
            {qt.open && <div className="grid gap-2 sm:grid-cols-4 px-4 pb-3 border-b border-line">
              {Q_LABELS.map((h, i) => <label key={h} className="text-xs text-fg-3">{h}{qt.field(i, h)}</label>)}
            </div>}
            {qt.empty}
            <div className="divide-y divide-line border-t border-line">
              {qt.rows.map(t => (
                <QueueRow key={`${t.item_id}:${t.work_id}`} t={t} fetchedAt={fetchedAt} onAct={act} onTimer={timer} onReturn={() => setReturning(t)} />
              ))}
            </div>
            {qt.pager && <div className="border-t border-line">{qt.pager}</div>}
          </Card>
        )}

      {returning && <ReturnDialog task={returning} onClose={() => setReturning(null)} onSubmit={reason => act(returning, 'qa_return', reason)} />}
    </div>
  )
}

function QueueRow({ t, fetchedAt, onAct, onTimer, onReturn }) {
  const [busy, setBusy] = useState(false)
  const run = async fn => { setBusy(true); try { await fn() } finally { setBusy(false) } }
  const st = t.timer?.state || 'idle'
  const live = (t.seconds || 0) + (st === 'running' ? Math.floor((Date.now() - (t._base || fetchedAt)) / 1000) : 0)
  return (
    <div className={`px-4 py-3 ${t.status === 'returned' ? 'border-l-[3px] border-l-rose-400' : ''}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="text-sm text-fg">{t.text}</div>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <StatusChip status={t.status} />
            {t.mine && <span className="text-[11px] font-semibold text-violet-strong">Mine</span>}
            <PrChip p={t.priority} />
            <span className="text-[11px] text-fg-3">· {t.project_name}{t.client_name ? ` · ${t.client_name}` : ''}</span>
            {live > 0 && <span className={`text-xs font-mono tabular-nums font-semibold ${st === 'running' ? 'text-green-700' : 'text-fg-3'}`}>{clock(live)}</span>}
            {st === 'paused' && <span className="text-[11px] text-amber-600">Paused</span>}
            {t.testing_now && <span className="text-[11px] font-semibold inline-flex items-center gap-1" style={{ color: 'var(--t-ok)' }}><span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--t-ok)' }} />Testing now</span>}
            <span className="text-[11px] text-fg-3">· {t.mine ? 'added by' : t.status === 'in_testing' ? 'from' : t.status === 'returned' ? 'sent back' : 'passed'} {t.moved_by_name ? `${t.moved_by_name} · ` : ''}{fmtDT(t.moved_at)}</span>
          </div>
          {t.status === 'returned' && t.returned_reason && (
            <div className="mt-1.5 text-xs text-rose-600 bg-rose-50 rounded-md px-2 py-1 inline-flex items-start gap-1.5">
              <RotateCcw size={12} className="mt-0.5 shrink-0" /><span>You sent back: {t.returned_reason}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          {t.status === 'not_started' && <Button size="sm" variant="primary" onClick={() => run(() => onTimer(t, 'start'))} disabled={busy}><Play size={12} className="mr-1" />Start testing</Button>}
          {t.status === 'in_testing' && <>
            {st === 'idle' && <Button size="sm" onClick={() => run(() => onTimer(t, 'start'))} disabled={busy}><Play size={12} className="mr-1" />Start</Button>}
            {st === 'running' && <Button size="sm" onClick={() => run(() => onTimer(t, 'pause'))} disabled={busy}><Pause size={12} className="mr-1" />Pause</Button>}
            {st === 'paused' && <Button size="sm" onClick={() => run(() => onTimer(t, 'resume'))} disabled={busy}><Play size={12} className="mr-1" />Resume</Button>}
            {st !== 'idle' && <Button size="sm" variant="danger" onClick={() => run(() => onTimer(t, 'stop'))} disabled={busy}><Square size={11} className="mr-1" />Stop</Button>}
          </>}
          {t.mine ? (t.status === 'in_testing' && <Button size="sm" variant="primary" onClick={() => run(() => onAct(t, 'complete'))} disabled={busy}><CheckCircle2 size={13} className="mr-1" />Complete</Button>)
          : t.status === 'in_testing' && <>
            <Button size="sm" variant="danger" onClick={onReturn} disabled={busy}><RotateCcw size={12} className="mr-1" />Return</Button>
            <Button size="sm" variant="primary" onClick={() => run(() => onAct(t, 'qa_complete'))} disabled={busy}><CheckCircle2 size={13} className="mr-1" />Passed</Button>
            <Button size="sm" onClick={() => run(() => onAct(t, 'qa_close'))} disabled={busy}>Close</Button>
          </>}
          {!t.mine && t.status === 'returned' && <span className="text-xs text-fg-3 px-2 py-1.5">Back with the developer…</span>}
          {!t.mine && t.status === 'completed' && <Button size="sm" onClick={() => run(() => onAct(t, 'qa_close'))} disabled={busy}><X size={12} className="mr-1" />Close</Button>}
        </div>
      </div>
    </div>
  )
}

function ReturnDialog({ task, onClose, onSubmit }) {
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
