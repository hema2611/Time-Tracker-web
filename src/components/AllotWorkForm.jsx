import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, X, Check, Clock } from 'lucide-react'
import { api, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Modal, Button, Dropdown, Avatar } from './ui.jsx'

// Allot work: projects get their people; tasks are optional, and every task names who does it.
// New allotments start from the last working day, the same weekday last week, or blank.
// `item` is an existing allotment to edit (from the Tasks page) or null for a new one.

const PRI = ['high', 'medium', 'low']
const PRI_LABEL = { high: 'High', medium: 'Medium', low: 'Low' }
const PRI_CLASS = { high: 'bg-off/15 text-off', medium: 'bg-idle/15 text-idle', low: 'bg-surface-2 text-fg-3' }
const key = () => Math.random().toString(36).slice(2)
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d }
const WEEKDAY = d => d.toLocaleDateString('en-IN', { weekday: 'long' })
const first = name => (name || '').trim().split(/\s+/)[0]

// Turn one typed line into a task: "!high" sets priority, "@name" picks people (by first name).
function parseLine(line, people) {
  let priority = 'medium'
  const m = line.match(/!(high|medium|med|low|h|m|l)\b/i)
  if (m) { const k = m[1][0].toLowerCase(); priority = k === 'h' ? 'high' : k === 'l' ? 'low' : 'medium'; line = line.replace(m[0], '') }
  const picked = []
  line = line.replace(/@(\w+)/g, (x, n) => {
    const f = people.find(p => first(p.name).toLowerCase() === n.toLowerCase() || p.name.toLowerCase().startsWith(n.toLowerCase()))
    if (f) { picked.push(f.id); return '' }
    return x
  })
  const text = line.replace(/\s+/g, ' ').trim().replace(/^[-•*\d.)\s]+/, '')
  return text ? { key: key(), text, priority, assignees: picked.length ? [...new Set(picked)] : people.map(p => p.id) } : null
}

export default function AllotWorkForm({ item, onClose, onSaved }) {
  const editing = !!item?.id
  const [opts, setOpts] = useState(null) // { projects (with team), employees, off_today }
  const [off, setOff] = useState(new Set())
  const [items, setItems] = useState([])
  const [carried, setCarried] = useState({}) // project_id -> [{text, names}] still pending from the earlier day (read-only)
  const [mode, setMode] = useState(editing ? null : 'last')
  const [source, setSource] = useState('') // what the plan was filled from
  const [loadingPlan, setLoadingPlan] = useState(false)
  const [pop, setPop] = useState(null) // "itemKey:workKey" of the open "who" menu
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const lastDay = useRef(null) // { date, allotments } of the most recent earlier day with work

  useEffect(() => {
    api('/work-allotments/options').then(o => {
      setOpts(o)
      setOff(new Set(o.off_today || []))
      if (editing) setItems(item.items.map(i => ({
        key: key(), project_id: i.project_id,
        employee_ids: i.employee_ids.map(Number),
        works: (i.works || []).filter(w => !w.by).map(w => ({
          key: key(), id: w.id, text: w.text, priority: w.priority || 'medium', completed: !!w.completed,
          assignees: (w.assignees || i.employee_ids).map(Number),
        })),
        self_added: (i.works || []).filter(w => w.by).length,
      })))
    }).catch(e => toast.error(e.message))
  }, [])

  const empBy = useMemo(() => new Map((opts?.employees || []).map(e => [Number(e.id), e])), [opts])
  const projBy = useMemo(() => new Map((opts?.projects || []).map(p => [Number(p.id), p])), [opts])
  const people = it => it.employee_ids.map(id => empBy.get(id)).filter(Boolean)

  // ---- Starting point for a new allotment ----
  const fromAllotments = (allotments, { copyWorks, showCarried }) => {
    const byProject = new Map(), carry = {}
    for (const a of allotments) for (const i of a.items) {
      const pid = Number(i.project_id)
      const cur = byProject.get(pid) || { key: key(), project_id: pid, employee_ids: [], works: [] }
      for (const e of i.employees) if (!off.has(Number(e.id)) && !cur.employee_ids.includes(Number(e.id))) cur.employee_ids.push(Number(e.id))
      for (const w of i.works || []) {
        if (w.by) continue // tasks people added for themselves are not copied
        const doers = (w.assignees || i.employees.map(e => e.id)).map(Number)
        if (copyWorks) cur.works.push({ key: key(), text: w.text, priority: w.priority || 'medium', assignees: doers })
        else if (showCarried && doers.some(d => !(w.completed_by || []).map(Number).includes(d)))
          (carry[pid] ||= []).push({ text: w.text, names: doers.map(d => first(empBy.get(d)?.name)).filter(Boolean).join(', ') })
      }
      byProject.set(pid, cur)
    }
    // Only people still on the project get the copied tasks.
    const list = [...byProject.values()].map(it => ({ ...it, works: it.works.map(w => ({ ...w, assignees: w.assignees.filter(a => it.employee_ids.includes(a)) })) }))
    setItems(list); setCarried(carry)
  }

  const pickMode = async m => {
    setMode(m); setErrors({}); setPop(null)
    if (m === 'blank') { setItems([]); setCarried({}); setSource(''); return }
    setLoadingPlan(true)
    try {
      if (m === 'last') {
        if (!lastDay.current) {
          for (let back = 1; back <= 7; back++) {
            const { allotments } = await api(`/work-allotments?date=${iso(daysAgo(back))}`)
            const real = (allotments || []).filter(a => !a.carry_over && !a.self_allotted)
            if (real.length) { lastDay.current = { back, date: iso(daysAgo(back)), allotments: real }; break }
          }
          lastDay.current ||= { back: 0, allotments: [] }
        }
        const ld = lastDay.current
        if (!ld.allotments.length) { setItems([]); setCarried({}); setSource('No allotment in the last 7 days. Starting blank.'); return }
        fromAllotments(ld.allotments, { copyWorks: false, showCarried: true })
        setSource(ld.back === 1 ? 'yesterday' : fmtDate(ld.date))
      } else {
        const d = daysAgo(7)
        const { allotments } = await api(`/work-allotments?date=${iso(d)}`)
        const real = (allotments || []).filter(a => !a.carry_over && !a.self_allotted)
        if (!real.length) { setItems([]); setCarried({}); setSource(`Nothing was allotted last ${WEEKDAY(d)}. Starting blank.`); return }
        fromAllotments(real, { copyWorks: true, showCarried: false })
        setSource(`last ${WEEKDAY(d)}`)
      }
    } catch (e) { toast.error(e.message) } finally { setLoadingPlan(false) }
  }
  useEffect(() => { if (opts && !editing) pickMode('last') }, [opts])

  // ---- Changes ----
  const setItem = (k, f) => setItems(list => list.map(it => (it.key === k ? f(it) : it)))
  const setWork = (ik, wk, f) => setItem(ik, it => ({ ...it, works: it.works.map(w => (w.key === wk ? f(w) : w)) }))
  const togglePerson = (ik, id) => setItem(ik, it => it.employee_ids.includes(id)
    ? { ...it, employee_ids: it.employee_ids.filter(x => x !== id), works: it.works.map(w => ({ ...w, assignees: w.assignees.filter(a => a !== id) })) }
    : { ...it, employee_ids: [...it.employee_ids, id] })
  const addTasks = (ik, text) => setItem(ik, it => {
    const ps = people(it)
    const added = text.split(/\n+/).map(l => parseLine(l, ps)).filter(Boolean)
    return { ...it, works: [...it.works, ...added].slice(0, 50) }
  })
  const addProject = pid => {
    const p = projBy.get(Number(pid))
    if (!p) return
    setItems(list => [...list, { key: key(), project_id: p.id, employee_ids: (p.team || []).map(Number).filter(id => !off.has(id) && empBy.has(id)), works: [] }])
  }

  const remaining = (opts?.projects || []).filter(p => !items.some(i => Number(i.project_id) === Number(p.id)))
  const workCount = items.reduce((n, i) => n + i.works.length, 0)
  const peopleCount = new Set(items.flatMap(i => i.employee_ids)).size
  const unassigned = items.reduce((n, i) => n + i.works.filter(w => !w.assignees.length).length, 0)

  const submit = async () => {
    const errs = {}
    if (!items.length) errs.form = 'Add at least one project.'
    for (const it of items) {
      if (!it.employee_ids.length) errs[it.key] = 'Pick at least one person for this project.'
      for (const w of it.works) if (!w.text.trim()) errs[w.key] = 'Write the task or remove it.'; else if (!w.assignees.length) errs[w.key] = 'Pick who does this task.'
    }
    setErrors(errs)
    if (Object.keys(errs).length) { toast.error(errs.form || 'Fix the highlighted items.'); return }
    setBusy(true)
    const body = {
      ...(editing && item.department_id ? { department_id: item.department_id } : {}),
      items: items.map(it => ({
        project_id: Number(it.project_id), employee_ids: it.employee_ids,
        works: it.works.map(w => ({ ...(w.id ? { id: w.id } : {}), text: w.text.trim(), priority: w.priority, assignees: w.assignees })),
      })),
    }
    try {
      if (editing) { await api(`/work-allotments/${item.id}`, { method: 'PUT', body }); toast.success('Allotment updated.'); onSaved({ id: item.id }) }
      else { const r = await api('/work-allotments', { method: 'POST', body }); onSaved({ id: r.id, works: workCount, people: peopleCount, projects: items.length }) }
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <Modal title={editing ? 'Edit allotment' : 'Allot work'} sub={`${today} · give each project its people; tasks are optional.`} onClose={onClose} size="max-w-3xl">
      <div className="p-5 space-y-4" onClick={() => setPop(null)}>
        {!opts ? <p className="text-sm text-fg-3 py-6 text-center">Loading…</p> : <>
          {!editing && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-violet-tint px-4 py-3">
              <span className="text-sm text-fg-2">
                {loadingPlan ? 'Loading…'
                  : mode === 'blank' ? <><b className="text-fg font-medium">Starting blank.</b> Add a project; its team is loaded for you.</>
                  : source.includes('.') ? source
                  : mode === 'last' ? <><b className="text-fg font-medium">Projects and people from {source}.</b> {Object.values(carried).flat().length ? `${Object.values(carried).flat().length} unfinished task(s) carry over by themselves.` : ''}</>
                  : <><b className="text-fg font-medium">Copied from {source}.</b> Change anything that's different.</>}
              </span>
              <div className="flex rounded-lg border border-line bg-surface p-0.5">
                {[['last', 'Last day'], ['week', `Last ${WEEKDAY(daysAgo(7))}`], ['blank', 'Blank']].map(([m, l]) => (
                  <button key={m} type="button" onClick={() => pickMode(m)}
                    className={`px-3 py-1 rounded-md text-xs ${mode === m ? 'grad-brand text-white font-medium' : 'text-fg-2 hover:bg-violet-tint'}`}>{l}</button>
                ))}
              </div>
            </div>
          )}

          {items.map(it => {
            const p = projBy.get(Number(it.project_id))
            const team = [...new Set([...(p?.team || []).map(Number), ...it.employee_ids])].filter(id => empBy.has(id))
            const outsiders = (opts.employees || []).filter(e => !team.includes(Number(e.id)))
            const ps = people(it)
            return (
              <div key={it.key} className={`rounded-2xl border bg-surface ${errors[it.key] ? 'border-off' : 'border-line'}`}>
                <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-line">
                  <div className="min-w-0">
                    <div className="font-medium text-fg">{p?.name || 'Project'}</div>
                    <div className="text-[11px] text-fg-3">{p?.client_name ? `${p.client_name} · ` : ''}Tap a person to add or take them off this project today</div>
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    {team.map(id => {
                      const e = empBy.get(id), on = it.employee_ids.includes(id), leave = off.has(id)
                      return (
                        <button key={id} type="button" onClick={() => togglePerson(it.key, id)} title={`${e.name}${leave ? ' (on leave today)' : ''}${on ? '' : ' (not on today)'}`}
                          className={`inline-flex items-center gap-1.5 rounded-full border pl-0.5 pr-2.5 py-0.5 text-xs transition ${on ? 'border-violet/40 bg-violet-tint text-fg' : 'border-line text-fg-3 line-through opacity-60'}`}>
                          <Avatar photo={e.photo} name={e.name} size={22} />{first(e.name)}{leave && <span className="no-underline text-[10px] text-idle">leave</span>}
                        </button>
                      )
                    })}
                    <Dropdown className="w-36" value="" onChange={v => v && togglePerson(it.key, Number(v))} placeholder="+ Person"
                      options={outsiders.map(e => ({ value: e.id, label: e.emp_no ? `${e.name} (${e.emp_no})` : e.name }))} />
                    <button type="button" onClick={() => setItems(list => list.filter(x => x.key !== it.key))} className="p-1.5 rounded-lg text-fg-3 hover:text-off hover:bg-surface-2" title="Remove project"><X size={15} /></button>
                  </div>
                  {errors[it.key] && <p className="w-full text-xs text-off">{errors[it.key]}</p>}
                </div>

                <div className="px-4 py-1">
                  {(carried[it.project_id] || []).map((c, i) => (
                    <div key={`c${i}`} className="flex items-center gap-2 py-2 border-b border-line text-sm text-fg-3">
                      <Clock size={13} className="text-idle shrink-0" /><span className="flex-1 min-w-0 truncate">{c.text}</span>
                      <span className="text-[10px] uppercase tracking-wide bg-surface-2 rounded-full px-2 py-0.5">carried over · {c.names}</span>
                    </div>
                  ))}
                  {it.works.map(w => {
                    const all = w.assignees.length && w.assignees.length === it.employee_ids.length
                    const open = pop === `${it.key}:${w.key}`
                    return (
                      <div key={w.key} className="relative py-2 border-b border-line last:border-0">
                        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
                          <input value={w.text} disabled={w.completed} onChange={e => setWork(it.key, w.key, x => ({ ...x, text: e.target.value }))} maxLength={500} aria-label="Task"
                            className="w-full min-w-0 bg-transparent text-sm text-fg rounded-md px-1 py-1 outline-none focus:bg-surface-2 disabled:text-fg-3" />
                          <button type="button" onClick={() => setWork(it.key, w.key, x => ({ ...x, priority: PRI[(PRI.indexOf(x.priority) + 1) % 3] }))}
                            className={`min-w-[72px] rounded-full px-3 py-1 text-xs font-medium ${PRI_CLASS[w.priority] || PRI_CLASS.medium}`} title="Change priority">{PRI_LABEL[w.priority] || 'Medium'}</button>
                          <button type="button" onClick={e => { e.stopPropagation(); setPop(open ? null : `${it.key}:${w.key}`) }}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs min-w-[110px] ${w.assignees.length ? 'border-line text-fg-2 hover:bg-surface-2' : 'border-idle/50 text-idle'}`}>
                            {w.assignees.length ? <>
                              <span className="flex -space-x-1.5">{w.assignees.slice(0, 3).map(a => <Avatar key={a} photo={empBy.get(a)?.photo} name={empBy.get(a)?.name} size={20} />)}</span>
                              {all ? 'Everyone' : w.assignees.length === 1 ? first(empBy.get(w.assignees[0])?.name) : `${w.assignees.length} people`}
                            </> : 'Pick who'}
                          </button>
                          <button type="button" disabled={w.completed} onClick={() => setItem(it.key, x => ({ ...x, works: x.works.filter(y => y.key !== w.key) }))}
                            className="p-1 text-fg-3 hover:text-off disabled:opacity-30" aria-label="Remove task"><X size={14} /></button>
                        </div>
                        {w.completed && <p className="text-[11px] text-ok mt-0.5">Completed · locked</p>}
                        {errors[w.key] && <p className="text-xs text-off mt-0.5">{errors[w.key]}</p>}
                        {open && (
                          <div onClick={e => e.stopPropagation()} className="absolute right-8 top-11 z-10 min-w-[200px] rounded-xl border border-line bg-surface p-1.5 shadow-xl">
                            {ps.length ? ps.map(e => (
                              <label key={e.id} className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm cursor-pointer hover:bg-violet-tint">
                                <input type="checkbox" className="accent-violet" checked={w.assignees.includes(Number(e.id))}
                                  onChange={() => setWork(it.key, w.key, x => ({ ...x, assignees: x.assignees.includes(Number(e.id)) ? x.assignees.filter(a => a !== Number(e.id)) : [...x.assignees, Number(e.id)] }))} />{e.name}
                              </label>
                            )) : <p className="px-2.5 py-1.5 text-xs text-fg-3">Add people to the project first.</p>}
                            {ps.length > 1 && <>
                              <hr className="my-1 border-line" />
                              <label className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm cursor-pointer hover:bg-violet-tint">
                                <input type="checkbox" className="accent-violet" checked={!!all} onChange={e => setWork(it.key, w.key, x => ({ ...x, assignees: e.target.checked ? [...it.employee_ids] : [] }))} />Everyone
                              </label>
                            </>}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                <div className="px-4 pt-2 pb-4">
                  <input placeholder="Add a task (optional) and press Enter. Paste a list to add many. Use !high and @name" aria-label="Add task"
                    className="w-full rounded-xl border border-dashed border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg outline-none focus:border-solid focus:border-violet"
                    onKeyDown={e => { if (e.key === 'Enter' && e.currentTarget.value.trim()) { e.preventDefault(); addTasks(it.key, e.currentTarget.value); e.currentTarget.value = '' } }}
                    onPaste={e => { const t = e.clipboardData.getData('text'); if (/\n/.test(t)) { e.preventDefault(); addTasks(it.key, t) } }} />
                  <p className="text-[11px] text-fg-3 mt-1.5">
                    {it.works.length ? 'A new task goes to everyone on this project. Change who does it with the button on the task.' : 'No tasks: the people on this project add their own from My Tasks.'}
                    {it.self_added ? ` ${it.self_added} task(s) people added themselves stay as they are.` : ''}
                  </p>
                </div>
              </div>
            )
          })}

          {remaining.length > 0 && (
            <Dropdown value="" onChange={addProject} placeholder="+ Add a project"
              options={remaining.map(p => ({ value: p.id, label: `${p.name}${p.client_name ? ` · ${p.client_name}` : ''}${p.team?.length ? ` · ${p.team.length} in team` : ''}` }))} />
          )}
        </>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-line">
        <span className="text-sm text-fg-2">
          <b className="text-fg font-medium">{items.length}</b> project{items.length === 1 ? '' : 's'} · <b className="text-fg font-medium">{peopleCount}</b> {peopleCount === 1 ? 'person' : 'people'} · <b className="text-fg font-medium">{workCount}</b> task{workCount === 1 ? '' : 's'}
          {unassigned > 0 && <span className="text-idle"> · {unassigned} need{unassigned === 1 ? 's' : ''} someone</span>}
        </span>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={busy || !opts}><Check size={15} className="inline -mt-0.5 mr-1" />{busy ? 'Saving…' : editing ? 'Save changes' : 'Allot work'}</Button>
        </div>
      </div>
    </Modal>
  )
}
