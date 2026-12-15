// End-of-day report: one or more projects, each with "Works Done" points (pre-filled from the day's tasks).
// "Add Another Project" adds the next project in the same dialog, so everything goes in one Save / Submit.
// Save keeps drafts (they survive signing out); Submit sends them, together with any other saved EOD of
// the day, to the admins. Anything still saved is submitted automatically at check-out.
import { useEffect, useRef, useState } from 'react'
import { Sparkles, Plus, X, Send, Save, ClipboardList, FolderKanban, Trash2, RotateCcw } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Modal, Button, Dropdown } from './ui.jsx'
import { useEodPreview, EodMailFrame } from './EodMailPreview.jsx'

export const SAVED_NOTE = 'Your EOD has been saved. You can review it and submit it whenever you are ready. Any saved EOD is submitted automatically when you check out.'

let seq = 0
const block = (pid = '', points = null, fixed = false) => ({ key: ++seq, pid: pid ? String(pid) : '', points, fixed })

// projectId: start with this project, fixed (from My Tasks). reports: open these saved EODs together.
export function EodForm({ projectId, reports, onClose, onDone }) {
  const [projects, setProjects] = useState(null)
  const [mine, setMine] = useState([]) // today's EODs (saved / submitted)
  const [blocks, setBlocks] = useState(() => (reports?.length
    ? reports.map(r => block(r.project_id, r.points.slice(r.sent_count || 0)))
    : [block(projectId, null, !!projectId)]))
  const [errs, setErrs] = useState({})
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [aiBusy, setAiBusy] = useState(null) // `${block key}:${style}` while the AI rewrites a project's points
  const [before, setBefore] = useState({})    // block key -> points as typed, for "Undo AI"
  const scroller = useRef(null)
  // A newly added project section scrolls into view.
  const addBlock = () => { setBlocks(bs => [...bs, block()]); setTimeout(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }), 50) }

  useEffect(() => {
    Promise.all([api('/eods/projects'), api('/eods')]).then(([p, e]) => {
      setProjects(p.projects)
      const today = e.reports.filter(r => r.eod_date === p.date)
      setMine(today)
      const saved = today.filter(r => r.status === 'saved')
      if (!projectId && !reports?.length && saved.length) setBlocks([...saved.map(r => block(r.project_id, r.points.slice(r.sent_count || 0))), block()])
      // Nothing saved yet: start with every project worked on today (its tasks fill the points), not an empty pick.
      else if (!projectId && !reports?.length) {
        const done = new Set(today.filter(r => r.status === 'submitted').map(r => String(r.project_id)))
        const worked = p.projects.filter(x => x.tasks?.length && !done.has(String(x.project_id)))
        if (worked.length) setBlocks(worked.map(x => block(x.project_id)))
      }
    }).catch(x => toast.error(x.message))
  }, [])

  const projOf = pid => projects?.find(p => String(p.project_id) === String(pid))
  const reportOf = pid => mine.find(r => String(r.project_id) === String(pid))
  // Points to edit for a project: a draft's unsent points; nothing for an already-submitted one (new
  // points are added after what the admins already have); otherwise the project's tasks.
  const newPointsOf = pid => {
    const r = reportOf(pid)
    if (r?.status === 'saved') { const p = r.points.slice(r.sent_count || 0); return p.length ? p : [''] }
    if (r?.status === 'submitted') return ['']
    return projOf(pid)?.tasks?.length ? [...projOf(pid).tasks] : ['']
  }
  const sentCount = pid => { const r = reportOf(pid); return r ? (r.status === 'submitted' ? r.points.length : r.sent_count || 0) : 0 }
  // A block without points yet gets its saved EOD, or the project's tasks, or one empty line.
  useEffect(() => {
    if (!projects) return
    setBlocks(bs => bs.map(b => (b.pid && b.points == null
      ? { ...b, points: newPointsOf(b.pid) }
      : b)))
  }, [projects, mine, blocks.map(b => b.pid).join()])

  const update = (key, patch) => { setBlocks(bs => bs.map(b => (b.key === key ? { ...b, ...patch } : b))); setErrs({}) }
  const setPoint = (key, k, v) => setBlocks(bs => bs.map(b => (b.key === key ? { ...b, points: b.points.map((x, j) => (j === k ? v : x)) } : b)))
  const taken = blocks.map(b => b.pid)
  const open = projects || [] // submitted ones stay: more points can be added later the same day
  const canAdd = open.some(p => !taken.includes(String(p.project_id)))

  // Same as Leave: "Write with AI" rewrites a project's points; then style chips and Undo.
  const rewrite = async (key, style = 'write') => {
    const b = blocks.find(x => x.key === key)
    // Same point pasted twice counts once.
    const seen = new Set()
    const pts = (b?.points || []).map(x => x.trim()).filter(x => { const k = x.toLowerCase().replace(/\s+/g, ' '); return x && !seen.has(k) && seen.add(k) })
    if (!pts.length || aiBusy) return
    setAiBusy(`${key}:${style}`)
    try {
      const { points } = await api('/work-allotments/polish', { method: 'POST', body: { points: pts, style } })
      setBefore(o => (key in o ? o : { ...o, [key]: b.points }))
      update(key, { points })
    } catch (x) { toast.error(x.message) } finally { setAiBusy(null) }
  }
  const undoAi = key => { const p = before[key]; setBefore(({ [key]: _, ...o }) => o); if (p) update(key, { points: p }) }

  const items = blocks.map(b => ({ b, project_id: Number(b.pid), points: (b.points || []).map(x => x.trim()).filter(Boolean) }))
  const check = () => {
    const e = {}
    for (const it of items) {
      if (!it.b.pid) e[it.b.key] = 'Select a project.'
      else if (!it.points.length) e[it.b.key] = 'Add at least one point.'
    }
    setErrs(e)
    return !Object.keys(e).length
  }
  const otherSaved = mine.filter(r => r.status === 'saved' && !taken.includes(String(r.project_id)))

  const send = async action => {
    if (!check()) return
    setBusy(action)
    try {
      const r = await api('/eods', { method: 'POST', body: { action, items: items.map(({ project_id, points }) => ({ project_id, points })) } })
      if (action === 'save') toast.success(r.saved > 1 ? SAVED_NOTE.replace('Your EOD has been saved.', `Your EODs for ${r.saved} projects have been saved.`) : SAVED_NOTE)
      else toast.success(r.submitted > 1 ? `Your EOD has been submitted for ${r.submitted} projects. Thank you!` : 'Your EOD has been submitted successfully. Thank you!')
      onDone?.(action)
    } catch (x) { toast.error(x.message); setBusy('') }
  }

  return (
    <Modal title="Submit EOD" sub={`End of day report · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`} onClose={onClose} size="max-w-4xl">
      <div className="flex flex-col h-[min(82vh,760px)]">
        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/70 text-sm text-slate-600">{blocks.length} project{blocks.length === 1 ? '' : 's'} in this report</div>

        <div ref={scroller} className="flex-1 overflow-y-auto p-6 space-y-5">
          {blocks.map((b, bi) => {
            const proj = projOf(b.pid)
            const rep = reportOf(b.pid)
            const choices = open.filter(p => String(p.project_id) === b.pid || !taken.includes(String(p.project_id)))
            return (
              <div key={b.key} className="rounded-2xl border border-slate-200 bg-surface shadow-sm">
                <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
                  <span className="w-8 h-8 shrink-0 rounded-xl bg-indigo-50 text-indigo-600 grid place-items-center"><FolderKanban size={16} /></span>
                  {b.fixed ? <span className="font-semibold text-slate-800">{proj?.project_name || 'Loading…'}</span> : (
                    <Dropdown className="flex-1 max-w-sm" value={b.pid} onChange={v => update(b.key, { pid: String(v), points: null })}
                      placeholder={projects ? (choices.length ? 'Select a project' : 'No more projects to report') : 'Loading…'}
                      options={choices.map(p => ({ value: String(p.project_id), label: `${p.project_name}${reportOf(p.project_id)?.status === 'submitted' ? ' · submitted · add more' : reportOf(p.project_id)?.status === 'saved' ? ' · saved' : p.tasks.length ? ` · ${p.tasks.length} task${p.tasks.length === 1 ? '' : 's'}` : ''}` }))} />
                  )}
                  {sentCount(b.pid) > 0
                    ? <span className="rounded-full bg-emerald-100 text-emerald-700 px-2 py-0.5 text-[11px] font-semibold">Submitted · adding more</span>
                    : rep?.status === 'saved' && <span className="rounded-full bg-amber-100 text-amber-700 px-2 py-0.5 text-[11px] font-semibold">Saved draft</span>}
                  {blocks.length > 1 && !b.fixed && (
                    <button type="button" onClick={() => setBlocks(bs => bs.filter(x => x.key !== b.key))} className="ml-auto inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600"><Trash2 size={13} />Remove</button>
                  )}
                </div>
                {b.pid && (
                  <div className="p-4">
                    {sentCount(b.pid) > 0 && (
                      <div className="mb-3 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-xs text-slate-500">
                        <div className="font-semibold mb-1">Already sent to the admins</div>
                        <ol className="list-decimal ml-4 space-y-0.5">{(rep?.points || []).slice(0, sentCount(b.pid)).map((x, i) => <li key={i}>{x}</li>)}</ol>
                      </div>
                    )}
                    <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500"><ClipboardList size={14} className="text-indigo-600" />{sentCount(b.pid) > 0 ? 'More work done' : 'Works Done'}</div>
                    <div className="space-y-2">
                      {(b.points || ['']).map((x, k) => (
                        <div key={k} className="flex items-start gap-2">
                          <span className="mt-2 w-6 h-6 shrink-0 rounded-full bg-indigo-50 text-indigo-600 text-xs font-semibold grid place-items-center tabular-nums">{k + 1}</span>
                          <div className="flex-1 relative">
                            <textarea rows={2} value={x} maxLength={1000} disabled={!!aiBusy?.startsWith(`${b.key}:`)}
                              onChange={ev => { setPoint(b.key, k, ev.target.value); setErrs({}) }}
                              placeholder="e.g. Completed the leave approval email template"
                              className="w-full [field-sizing:content] min-h-[3.75rem] max-h-72 border border-slate-200 rounded-xl px-3 py-2 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:opacity-60" />
                          </div>
                          <button type="button" onClick={() => update(b.key, { points: (b.points || []).length > 1 ? b.points.filter((_, j) => j !== k) : [''] })} className="mt-2 p-1 text-slate-400 hover:text-red-600" aria-label="Remove point"><X size={15} /></button>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => update(b.key, { points: [...(b.points || ['']), ''] })} className="mt-2 ml-8 text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add Point</button>
                    <AiBar written={b.key in before} busy={aiBusy?.startsWith(`${b.key}:`) ? aiBusy.split(':')[1] : aiBusy ? 'other' : null}
                      enough={(b.points || []).some(x => x.trim())} onWrite={st => rewrite(b.key, st)} onUndo={() => undoAi(b.key)} />
                    {proj?.tasks?.length > 0 && rep?.status !== 'saved' && bi === 0 && <p className="mt-2 ml-8 text-xs text-slate-400">Your tasks for today are filled in. Edit them to describe what you actually did.</p>}
                  </div>
                )}
                {errs[b.key] && <p className="px-4 pb-3 text-xs text-red-600">{errs[b.key]}</p>}
              </div>
            )
          })}

          {canAdd && (
            <button type="button" onClick={addBlock}
              className="w-full rounded-2xl border-2 border-dashed border-indigo-200 py-4 text-sm font-semibold text-indigo-600 hover:bg-indigo-50/60 hover:border-indigo-300 transition inline-flex items-center justify-center gap-2">
              <Plus size={16} />Add Another Project
            </button>
          )}
          {otherSaved.length > 0 && <p className="text-xs text-slate-500">Submitting also sends your saved EOD{otherSaved.length > 1 ? 's' : ''} for {otherSaved.map(r => r.project_name).join(', ')}.</p>}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200">
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>Cancel</Button>
          <Button onClick={() => send('save')} disabled={!!busy}><Save size={14} className="inline -mt-0.5 mr-1.5" />{busy === 'save' ? 'Saving…' : 'Save'}</Button>
          <Button variant="primary" onClick={() => check() && setConfirm(true)} disabled={!!busy}>
            <Send size={14} className="inline -mt-0.5 mr-1.5" />{busy === 'submit' ? 'Submitting…' : blocks.length > 1 ? `Submit ${blocks.length} Projects` : 'Submit'}
          </Button>
        </div>
      </div>
      {confirm && <SubmitPreview items={items.map(({ project_id, points }) => ({ project_id, points }))} busy={busy === 'submit'}
        onConfirm={() => send('submit')} onClose={() => setConfirm(false)} />}
    </Modal>
  )
}

// Step 2 of Submit: the email exactly as the admins will get it, then "Confirm & submit".
export function SubmitPreview({ items = [], busy, onConfirm, onClose }) {
  const preview = useEodPreview(items)
  return (
    <Modal title="Preview your EOD" sub="This is what the admins will receive. Once submitted it cannot be changed." onClose={onClose} size="max-w-2xl">
      <div className="px-6 py-5"><EodMailFrame preview={preview} height={480} /></div>
      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200">
        <Button variant="ghost" onClick={onClose} disabled={busy}>Back to edit</Button>
        <Button variant="primary" onClick={onConfirm} disabled={busy || preview.loading || !!preview.error}>
          <Send size={14} className="inline -mt-0.5 mr-1.5" />{busy ? 'Submitting…' : 'Confirm & submit'}
        </Button>
      </div>
    </Modal>
  )
}

// "Write with AI" for one project's points, then the same style chips as the Leave letter.
const STYLES = [['polish', 'Polish'], ['formal', 'More formal'], ['shorter', 'Shorter'], ['simpler', 'Simpler'], ['write', 'Rewrite']]
function AiBar({ written, busy, enough, onWrite, onUndo }) {
  const spin = c => <span className={`w-3 h-3 rounded-full border-2 animate-spin ${c}`} />
  return written ? (
    <div className="mt-3 ml-8 flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-xs text-fg-3 mr-1"><Sparkles size={13} className="text-violet" />Make it</span>
      {STYLES.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onWrite(k)} disabled={!enough || !!busy}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition disabled:opacity-40 ${busy === k ? 'border-violet bg-violet-tint text-violet-strong' : 'border-line text-fg-2 hover:border-violet hover:text-fg'}`}>
          {busy === k && spin('border-violet/40 border-t-violet')}{l}
        </button>))}
      {!busy && <button type="button" onClick={onUndo} className="ml-auto inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg"><RotateCcw size={12} />Undo AI</button>}
    </div>
  ) : (
    <div className="mt-3 ml-8 flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
      <span className="text-xs text-fg-3">{busy && busy !== 'other' ? 'Rewriting your points…' : enough ? 'Type rough notes; the AI turns them into clear points.' : 'Type a point first.'}</span>
      <button type="button" onClick={() => onWrite('write')} disabled={!enough || !!busy}
        className="inline-flex items-center gap-1.5 rounded-lg grad-brand px-3 py-1.5 text-xs font-medium text-white shadow-glow transition hover:-translate-y-px disabled:opacity-40 disabled:hover:translate-y-0 disabled:shadow-none">
        {busy && busy !== 'other' ? spin('border-white/40 border-t-white') : <Sparkles size={13} />}Write with AI
      </button>
    </div>
  )
}
