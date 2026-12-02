import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Trash2, X, Copy, Layers, Building2, Briefcase, Globe, Smartphone, ListChecks, Play, Pause, Square, Timer, Ticket, ClipboardCheck, Send } from 'lucide-react'
import { api, fmtDate, toDate } from '../lib/api.js'
import { dur, clock } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Input, Modal, ConfirmDialog, Dropdown, MultiSelect, Avatar, DatePicker } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'

const TEAM_ICON = { website: Globe, application: Smartphone, both: Layers, administration: Building2 }
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const blankItem = () => ({ key: Math.random().toString(36).slice(2), project_id: '', employee_ids: [], works: [''] })

export default function WorkAllotment() {
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const [teams, setTeams] = useState({ website: 'Website Team', application: 'Application Development' })
  const [scope, setScope] = useState('all')
  const [team, setTeam] = useState('')
  const [date, setDate] = useState(todayISO())
  const [rows, setRows] = useState([])
  const [groupPick, setGroup] = useState(() => (localStorage.getItem('allot.group') === 'project' ? 'project' : 'employee'))
  useEffect(() => { localStorage.setItem('allot.group', groupPick) }, [groupPick])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const [selfOpen, setSelfOpen] = useState(false)

  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.work_allotment || {})).catch(() => {}) }, [])
  const { user } = useAuth()
  // Only admins see other people's work; everyone else sees their own, project by project.
  const manager = user?.role === 'admin'

  const group = manager ? groupPick : 'project'
  const load = () => {
    setLoading(true)
    const q = new URLSearchParams({ ...(date && { date }), ...(manager && team && { team }), ...(manager && scope === 'mine' && { scope: 'mine' }) })
    return api(`/work-allotments?${q}`).then(d => { setRows(d.allotments); setTeams(d.teams) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [date, team, scope, manager])

  const edit = a => setEditing({ id: a.id, team: a.team, items: a.items.map(i => ({ key: String(i.id), project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works.length ? i.works : [''] })) })
  // Employee view: take one person off one project. Last person on the project drops the project; last project removes the allotment.
  const removeFrom = (a, item, person) => {
    const items = a.items.map(i => (i.id === item.id ? { ...i, employees: i.employees.filter(e => e.id !== person.id) } : i)).filter(i => i.employees.length)
    setConfirming({
      title: `Remove ${person.name} from ${item.project_name}?`,
      message: items.length ? `Their work on ${item.project_name} in this allotment is removed. Everyone else stays as is.` : 'They are the only person on this allotment, so the whole allotment is removed.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          if (!items.length) await api(`/work-allotments/${a.id}`, { method: 'DELETE' })
          else await api(`/work-allotments/${a.id}`, { method: 'PUT', body: { team: a.team, items: items.map(i => ({ project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works })) } })
          toast.success(`${person.name} removed from ${item.project_name}.`); load()
        } catch (e) { toast.error(e.message) }
      },
    })
  }
  // Project view: take one project (with everyone on it) out of an allotment.
  const removeItem = (a, item) => {
    const items = a.items.filter(i => i.id !== item.id)
    setConfirming({
      title: `Remove ${item.project_name} from this allotment?`,
      message: items.length ? `The works on ${item.project_name} for ${item.employees.map(e => e.name).join(', ')} are removed.` : 'It is the only project in this allotment, so the whole allotment is removed.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          if (!items.length) await api(`/work-allotments/${a.id}`, { method: 'DELETE' })
          else await api(`/work-allotments/${a.id}`, { method: 'PUT', body: { team: a.team, items: items.map(i => ({ project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works })) } })
          toast.success(`${item.project_name} removed.`); load()
        } catch (e) { toast.error(e.message) }
      },
    })
  }
  const remove = a => setConfirming({
    title: 'Remove this allotment?',
    message: `The ${teams[a.team] || 'No team'} allotment with ${a.items.length} project${a.items.length === 1 ? '' : 's'} will be removed for everyone on it, together with the time recorded on it and any EODs. Running timers stop.`,
    confirmLabel: 'Remove',
    onConfirm: async () => {
      try { await api(`/work-allotments/${a.id}`, { method: 'DELETE' }); toast.success('Allotment removed.'); load() }
      catch (e) { toast.error(e.message) }
    },
  })

  return (
    <div>
      <PageHeader title="Work Allotment" sub={manager ? 'Assign works on projects to employees, team by team.' : 'Work assigned to you.'}
        actions={perms.create && <Button variant="primary" onClick={() => setEditing({ team: '', items: [blankItem()] })}><Plus size={16} className="inline -mt-0.5 mr-1" />Allot work</Button>} />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        {manager && (
          <div className="inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm">
            {[{ v: 'all', label: 'All allotments' }, { v: 'mine', label: 'My work' }].map(t => (
              <button key={t.v} onClick={() => setScope(t.v)} aria-pressed={scope === t.v}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${scope === t.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</button>
            ))}
          </div>
        )}
        <DatePicker className="w-52" value={date} onChange={v => setDate(v || todayISO())} />
        {date !== todayISO() && <button onClick={() => setDate(todayISO())} className="text-sm font-medium text-indigo-600 hover:underline">Back to today</button>}
        {manager && <Dropdown className="w-60" value={team} onChange={setTeam} placeholder="All teams"
          options={[{ value: '', label: 'All teams' }, ...Object.entries(teams).map(([v, label]) => ({ value: v, label }))]} />}
        {manager && <div className="ml-auto inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm">
          {[{ v: 'employee', label: 'By employee' }, { v: 'project', label: 'By project' }].map(t => (
            <button key={t.v} onClick={() => setGroup(t.v)} aria-pressed={group === t.v}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${group === t.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</button>
          ))}
        </div>}
      </div>

      {loading ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : rows.length === 0 ? (
          <Card className="p-10 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">{date === todayISO() ? (manager && scope === 'all' ? 'No work allotted today.' : 'No work allotted to you today.') : `No allotments on ${fmtDate(date)}.`}</p>
            {perms.create && date === todayISO() && manager && <p className="text-sm text-slate-400 mt-1">Use <b>Allot work</b> above.</p>}
            {!manager && date === todayISO() && <>
              <p className="text-sm text-slate-400 mt-1">Working on something today? Add it yourself so your time and EOD are recorded.</p>
              <Button variant="primary" className="mt-4" onClick={() => setSelfOpen(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />Allot yourself</Button>
            </>}
          </Card>
        ) : group === 'employee' ? <ByEmployee rows={rows} teams={teams} onEdit={edit} onRemove={removeFrom} />
        : group === 'project' ? <ByProject rows={rows} teams={teams} onEdit={edit} onRemove={removeItem} me={user} onChanged={load} /> : (
          <div className="space-y-4">
            {rows.map(a => {
              const Icon = TEAM_ICON[a.team] || Briefcase
              return (
                <Card key={a.id} className="p-0 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
                    <span className="w-9 h-9 rounded-xl grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Icon size={17} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800">{teams[a.team] || 'No team'}</div>
                      <div className="text-xs text-slate-500">{fmtDate(a.created_at)}{a.created_by_name ? ` · by ${a.created_by_name}` : ''} · {a.items.length} project{a.items.length === 1 ? '' : 's'}</div>
                    </div>
                    {!a.is_today && <span className="text-xs text-slate-400" title="Past allotments cannot be changed">Locked</span>}
                    {a.can_edit && (<>
                      <button onClick={() => setEditing({ id: a.id, team: a.team, items: a.items.map(i => ({ key: String(i.id), project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works.length ? i.works : [''] })) })}
                        className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                      <button onClick={() => remove(a)} className="text-slate-400 hover:text-red-600 p-1.5" title="Remove"><Trash2 size={16} /></button>
                    </>)}
                  </div>
                  <div className="divide-y divide-slate-200">
                    {a.items.map(i => (
                      <div key={i.id} className="px-4 py-3 grid md:grid-cols-[220px_1fr_1fr] gap-3">
                        <div>
                          <div className="font-medium text-slate-800">{i.project_name}</div>
                          {i.client_name && <div className="text-xs text-slate-500">{i.client_name}</div>}
                        </div>
                        <div className="flex flex-wrap gap-1.5 content-start">
                          {i.employees.map(e => (
                            <span key={e.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 pl-0.5 pr-2.5 py-0.5 text-sm text-slate-700">
                              <Avatar photo={e.photo} name={e.name} size={22} />{e.name}
                            </span>
                          ))}
                        </div>
                        <ul className="space-y-1">
                          {i.works.map((w, k) => (
                            <li key={k} className="flex gap-2 text-sm text-slate-700"><ListChecks size={15} className="text-indigo-600 shrink-0 mt-0.5" /><span className="whitespace-pre-line">{w}</span></li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </Card>
              )
            })}
          </div>
        )}

      {selfOpen && <SelfAllotForm onClose={() => setSelfOpen(false)} onSaved={() => { setSelfOpen(false); load() }} />}
      {editing && <AllotForm item={editing} teams={teams} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </div>
  )
}

/* ---------- Allot / edit ---------- */

function AllotForm({ item, teams, onClose, onSaved }) {
  const [team, setTeam] = useState(item.team)
  const [items, setItems] = useState(item.items)
  const [opts, setOpts] = useState({ projects: [], employees: [] })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  const loadOpts = () => api('/work-allotments/options').then(setOpts).catch(e => toast.error(e.message))
  useEffect(() => { loadOpts() }, [])
  const qa = useQuickAdd() // "+ Add new project / employee" inside the dropdowns

  const clear = k => setErrors(e => (e[k] ? { ...e, [k]: undefined } : e))
  const setItem = (idx, k, v) => { setItems(list => list.map((it, i) => (i === idx ? { ...it, [k]: v } : it))); clear(`${idx}.${k}`) }
  const setWork = (idx, w, v) => setItem(idx, 'works', items[idx].works.map((x, j) => (j === w ? v : x)))
  const addWork = idx => setItem(idx, 'works', [...items[idx].works, ''])
  const removeWork = (idx, w) => setItem(idx, 'works', items[idx].works.length > 1 ? items[idx].works.filter((_, j) => j !== w) : [''])

  const projectOptions = idx => {
    const taken = new Set(items.filter((_, i) => i !== idx).map(i => String(i.project_id)).filter(Boolean))
    return opts.projects.filter(p => !taken.has(String(p.id))).map(p => ({ value: p.id, label: p.client_name ? `${p.name} · ${p.client_name}` : p.name }))
  }
  const employeeOptions = opts.employees.map(e => ({ value: e.id, label: e.emp_no ? `${e.name} (${e.emp_no})` : e.name }))

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!team) errs.team = 'Pick a team.'
    items.forEach((it, i) => {
      if (!it.project_id) errs[`${i}.project_id`] = 'Pick a project.'
      if (!it.employee_ids.length) errs[`${i}.employee_ids`] = 'Pick at least one employee.'
      if (!it.works.some(w => w.trim())) errs[`${i}.works`] = 'Enter at least one work.'
    })
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Fill in the highlighted fields.'); return }
    setBusy(true)
    const body = { team, items: items.map(it => ({ project_id: Number(it.project_id), employee_ids: it.employee_ids.map(Number), works: it.works.map(w => w.trim()).filter(Boolean) })) }
    try {
      if (item.id) { await api(`/work-allotments/${item.id}`, { method: 'PUT', body }); toast.success('Allotment updated.') }
      else { await api('/work-allotments', { method: 'POST', body }); toast.success('Work allotted.') }
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  const allTaken = opts.projects.length > 0 && items.length >= opts.projects.length

  // New allotment: copy yesterday's (or the last day in the past week that has one), then edit freely.
  const [copying, setCopying] = useState(false)
  const copyYesterday = async () => {
    setCopying(true)
    try {
      for (let back = 1; back <= 7; back++) {
        const d = new Date(); d.setDate(d.getDate() - back)
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const { allotments } = await api(`/work-allotments?date=${day}${team ? `&team=${team}` : ''}`)
        if (!allotments?.length) continue
        const seen = new Set(), copied = []
        for (const a of allotments) for (const i of a.items) {
          if (seen.has(i.project_id)) continue
          seen.add(i.project_id)
          copied.push({ key: Math.random().toString(36).slice(2), project_id: i.project_id, employee_ids: i.employees.map(e => e.id), works: i.works.length ? [...i.works] : [''] })
        }
        if (!copied.length) continue
        if (!team) setTeam(allotments[0].team)
        setItems(copied); setErrors({})
        toast.success(back === 1 ? `Copied yesterday's allotment (${copied.length} project${copied.length === 1 ? '' : 's'}). Change anything before saving.` : `Nothing yesterday, so copied ${fmtDate(day)} (${copied.length} project${copied.length === 1 ? '' : 's'}).`)
        return
      }
      toast.error('No allotment found in the last 7 days to copy.')
    } catch (x) { toast.error(x.message) } finally { setCopying(false) }
  }

  return (
    <Modal title={item.id ? 'Edit allotment' : 'Allot work'} sub="Pick the team, then a project, its employees and the works. Add more projects below." onClose={onClose} size="max-w-3xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        {!item.id && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
            <span className="text-sm text-slate-600">Clone yesterday's allotment, then change only what's different.</span>
            <Button type="button" onClick={copyYesterday} disabled={copying}><Copy size={14} className="inline -mt-0.5 mr-1" />{copying ? 'Cloning…' : 'Clone yesterday'}</Button>
          </div>
        )}
        <Dropdown label="Team" required value={team} error={errors.team} onChange={v => { setTeam(v); clear('team') }} placeholder="Select a team"
          options={Object.entries(teams).map(([v, label]) => ({ value: v, label }))} />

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
                placeholder="Select employees" options={employeeOptions}
                {...qa.props('employee', async id => { await loadOpts(); setItem(idx, 'employee_ids', [...it.employee_ids, id]) })} />
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">Works<span className="text-red-500"> *</span></span>
              <div className="space-y-2">
                {it.works.map((w, j) => (
                  <div key={j} className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 w-5 text-right tabular-nums">{j + 1}.</span>
                    <Input className="flex-1" value={w} onChange={e => setWork(idx, j, e.target.value)} maxLength={500}
                      placeholder={j === 0 ? 'e.g. Build the login screen' : 'Another work'} aria-label={`Work ${j + 1}`}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addWork(idx) } }} />
                    <button type="button" onClick={() => removeWork(idx, j)} className="text-slate-400 hover:text-red-600 p-1" aria-label={`Remove work ${j + 1}`}><X size={15} /></button>
                  </div>
                ))}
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

/* ---------- Employee-wise view: every employee with all the work given to them ---------- */
function ByEmployee({ rows, teams, onEdit, onRemove }) {
  const people = new Map()
  for (const a of rows) for (const i of a.items) for (const e of i.employees) {
    if (!people.has(e.id)) people.set(e.id, { ...e, jobs: [] })
    people.get(e.id).jobs.push({ a, i, key: `${a.id}-${i.id}`, team: a.team, by: a.created_by_name, project: i.project_name, client: i.client_name, works: i.works })
  }
  const list = [...people.values()].sort((x, y) => x.name.localeCompare(y.name))
  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      {list.map(p => {
        const works = p.jobs.reduce((n, j) => n + j.works.length, 0)
        return (
          <Card key={p.id} className="p-0 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
              <Avatar photo={p.photo} name={p.name} size={36} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 truncate">{p.name}</div>
                <div className="text-xs text-slate-500">{p.jobs.length} project{p.jobs.length === 1 ? '' : 's'} · {works} work{works === 1 ? '' : 's'}</div>
              </div>
            </div>
            <div className="divide-y divide-slate-200">
              {p.jobs.map(j => {
                const Icon = TEAM_ICON[j.team] || Briefcase
                return (
                  <div key={j.key} className="px-4 py-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-800">{j.project}</div>
                        {j.client && <div className="text-xs text-slate-500">{j.client}</div>}
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"><Icon size={12} />{teams[j.team] || 'No team'}</span>
                      {j.a.can_edit ? <>
                        <button onClick={() => onEdit(j.a)} className="text-slate-400 hover:text-indigo-600 p-1 -mt-0.5" title="Edit this allotment"><Pencil size={15} /></button>
                        <button onClick={() => onRemove(j.a, j.i, p)} className="text-slate-400 hover:text-red-600 p-1 -mt-0.5" title={`Remove ${p.name} from this project`}><Trash2 size={15} /></button>
                      </> : !j.a.is_today && <span className="text-xs text-slate-400" title="Past allotments cannot be changed">Locked</span>}
                    </div>
                    <ul className="mt-2 space-y-1">
                      {j.works.map((w, k) => <li key={k} className="flex gap-2 text-sm text-slate-700"><ListChecks size={15} className="text-indigo-600 shrink-0 mt-0.5" /><span className="whitespace-pre-line">{w}</span></li>)}
                    </ul>
                    {j.by && <div className="mt-1.5 text-xs text-slate-400">Allotted by {j.by}</div>}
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

/* ---------- Project-wise view: every project with who works on what ---------- */
function ByProject({ rows, teams, onEdit, onRemove, me, onChanged }) {
  const projects = new Map()
  for (const a of rows) for (const i of a.items) {
    if (!projects.has(i.project_id)) projects.set(i.project_id, { id: i.project_id, name: i.project_name, client: i.client_name, jobs: [] })
    projects.get(i.project_id).jobs.push({ a, i })
  }
  const list = [...projects.values()].sort((x, y) => x.name.localeCompare(y.name))
  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      {list.map(p => {
        const people = new Set(p.jobs.flatMap(j => j.i.employees.map(e => e.id))).size
        return (
          <Card key={p.id} className="p-0 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
              <span className="w-9 h-9 rounded-xl grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Briefcase size={17} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 truncate">{p.name}</div>
                <div className="text-xs text-slate-500">{p.client ? `${p.client} · ` : ''}{people} employee{people === 1 ? '' : 's'}</div>
              </div>
            </div>
            <div className="divide-y divide-slate-200">
              {p.jobs.map(({ a, i }) => {
                const Icon = TEAM_ICON[a.team] || Briefcase
                return (
                  <div key={`${a.id}-${i.id}`} className="px-4 py-3">
                    <div className="flex items-start gap-2">
                      <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                        {i.employees.map(e => (
                          <span key={e.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 pl-0.5 pr-2.5 py-0.5 text-sm text-slate-700"><Avatar photo={e.photo} name={e.name} size={22} />{e.name}</span>
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"><Icon size={12} />{teams[a.team] || 'No team'}</span>
                      {a.can_edit ? <>
                        <button onClick={() => onEdit(a)} className="text-slate-400 hover:text-indigo-600 p-1 -mt-0.5" title="Edit this allotment"><Pencil size={15} /></button>
                        <button onClick={() => onRemove(a, i)} className="text-slate-400 hover:text-red-600 p-1 -mt-0.5" title="Remove this project from the allotment"><Trash2 size={15} /></button>
                      </> : !a.is_today && <span className="text-xs text-slate-400" title="Past allotments cannot be changed">Locked</span>}
                    </div>
                    <ul className="mt-2 space-y-1">
                      {i.works.map((w, k) => <li key={k} className="flex gap-2 text-sm text-slate-700"><ListChecks size={15} className="text-indigo-600 shrink-0 mt-0.5" /><span className="whitespace-pre-line">{w}</span></li>)}
                    </ul>
                    {a.created_by_name && <div className="mt-1.5 text-xs text-slate-400">{a.self_allotted ? "Self-allotted" : `Allotted by ${a.created_by_name}`}</div>}
                    <div className="mt-3 space-y-3">
                      {i.employees.map(e => <ProjectWork key={e.id} a={a} i={i} e={e} mine={e.user_id === me?.id} showName={i.employees.length > 1 || e.user_id !== me?.id} onChanged={onChanged} />)}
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

/* ---------- One person's work on one allotted project: timer, timeline (project + tickets), EOD ---------- */

const hm = v => (v ? toDate(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '')
const ASK = {
  start: { title: 'Start the timer?', text: 'Time on this project starts counting now. If you start a ticket, this pauses by itself and resumes when the ticket is paused or stopped.', btn: 'Start' },
  pause: { title: 'Pause the timer?', text: 'Time stops counting until you resume.', btn: 'Pause' },
  resume: { title: 'Resume the timer?', text: 'Time on this project starts counting again.', btn: 'Resume' },
  stop: { title: 'Stop the timer?', text: 'The time is saved to today’s timeline. You can start again later today.', btn: 'Stop' },
}

function ProjectWork({ a, i, e, mine, showName, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [eodOpen, setEodOpen] = useState(false)
  const [, tick] = useState(0)
  const running = e.timer?.state === 'running'
  const anyLive = (e.timeline || []).some(x => !x.ended_at)
  useEffect(() => { if (!anyLive) return; const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) }, [anyLive])
  const fetchedAt = useMemo(() => Date.now(), [e]) // live seconds count from when this data arrived
  const live = x => x.seconds + (x.ended_at ? 0 : Math.floor((Date.now() - fetchedAt) / 1000))
  const project = (e.timeline || []).filter(x => x.kind === 'project').reduce((n, x) => n + live(x), 0)
  const tickets = (e.timeline || []).filter(x => x.kind === 'ticket').reduce((n, x) => n + live(x), 0)
  const state = e.timer?.state || 'idle'

  const act = async action => {
    try { await api(`/work-allotments/${a.id}/projects/${i.project_id}/timer`, { method: 'POST', body: { action } }); toast.success(`Timer ${{ start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' }[action]}.`); onChanged() }
    catch (x) { toast.error(x.message) }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        {showName && <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800"><Avatar photo={e.photo} name={e.name} size={22} />{e.name}</span>}
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${running ? 'bg-green-50 text-green-700' : state === 'paused' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
          {running && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
          {running ? 'Running' : state === 'paused' ? (e.timer.auto_paused ? 'Paused for a ticket' : 'Paused') : 'Not running'}
        </span>
        <span className="font-mono text-lg font-semibold tabular-nums text-slate-800 ml-auto">{clock(project + tickets)}</span>
      </div>
      <div className="mt-1 text-xs text-slate-500">Project {dur(project) || '0m'} · Tickets {dur(tickets) || '0m'}</div>
      {state === 'paused' && e.timer.auto_paused && <p className="mt-1 text-xs text-amber-700">Paused while you work on a ticket. It resumes by itself when the ticket is paused or stopped.</p>}

      {mine && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {state === 'idle' && a.is_today && !e.eod && <Button variant="primary" onClick={() => setAsking('start')}><Play size={14} className="inline -mt-0.5 mr-1" />Start the task</Button>}
          {running && <Button onClick={() => setAsking('pause')}><Pause size={14} className="inline -mt-0.5 mr-1" />Pause</Button>}
          {state === 'paused' && a.is_today && !e.eod && <Button variant="primary" onClick={() => setAsking('resume')}><Play size={14} className="inline -mt-0.5 mr-1" />Resume</Button>}
          {state !== 'idle' && <Button variant="danger" onClick={() => setAsking('stop')}><Square size={13} className="inline -mt-0.5 mr-1" />Stop</Button>}
          {e.eod && <span className="text-xs text-slate-500 self-center">EOD submitted. This task is closed for today.</span>}
          {!e.eod && <Button variant="ghost" onClick={() => setEodOpen(true)}><ClipboardCheck size={14} className="inline -mt-0.5 mr-1" />Submit EOD</Button>}
        </div>
      )}

      {/* Timeline: project time and ticket time on this project, today */}
      <div className="mt-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">Timeline</div>
        {!(e.timeline || []).length ? <p className="text-sm text-slate-400">No time yet.</p> : (
          <ul className="space-y-1 max-h-48 overflow-y-auto pr-1">
            {e.timeline.map((x, k) => (
              <li key={k} className="flex items-center gap-2 text-sm">
                {x.kind === 'ticket'
                  ? <Link to={`/tickets/${x.ticket_id}`} className="inline-flex items-center gap-1 rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold hover:underline" title={x.title}><Ticket size={11} />{x.ticket_no}</Link>
                  : <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[11px] font-semibold"><Timer size={11} />Project</span>}
                <span className="text-slate-600 tabular-nums">{hm(x.started_at)} – {x.ended_at ? hm(x.ended_at) : <span className="text-green-700">now</span>}</span>
                <span className="ml-auto tabular-nums text-slate-700">{dur(live(x)) || '<1m'}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* EOD: read-only once submitted */}
      {e.eod && (
        <div className="mt-3 rounded-lg border border-green-200 bg-green-50/60 p-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-green-700"><ClipboardCheck size={13} />EOD submitted · {hm(e.eod.submitted_at)}</div>
          <ul className="mt-1.5 space-y-1 list-disc pl-5 text-sm text-slate-700">{e.eod.points.map((t, k) => <li key={k} className="whitespace-pre-line">{t}</li>)}</ul>
        </div>
      )}
      {!e.eod && !mine && <p className="mt-2 text-xs text-slate-400">EOD not submitted yet.</p>}

      {asking && <ConfirmDialog title={ASK[asking].title} message={`${i.project_name}: ${ASK[asking].text}`} confirmLabel={ASK[asking].btn} tone="warn"
        onConfirm={() => act(asking)} onClose={() => setAsking(null)} />}
      {eodOpen && <EodDialog a={a} i={i} onClose={() => setEodOpen(false)} onDone={() => { setEodOpen(false); onChanged() }} />}
    </div>
  )
}

function EodDialog({ a, i, onClose, onDone }) {
  const [points, setPoints] = useState([''])
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState(false)
  const filled = points.map(x => x.trim()).filter(Boolean)
  const setAt = (k, v) => setPoints(ps => ps.map((x, j) => (j === k ? v : x)))
  const submit = async () => {
    try { await api(`/work-allotments/${a.id}/projects/${i.project_id}/eod`, { method: 'POST', body: { points: filled } }); toast.success('EOD submitted.'); onDone() }
    catch (x) { toast.error(x.message) }
  }
  return (
    <Modal title="End of day" sub={`${i.project_name} · what you did today`} onClose={onClose} size="max-w-lg">
      <div className="p-5 space-y-3">
        {points.map((x, k) => (
          <div key={k} className="flex items-start gap-2">
            <span className="mt-2.5 text-sm text-slate-400 tabular-nums w-5 text-right">{k + 1}.</span>
            <textarea rows={2} value={x} autoFocus={k === points.length - 1} maxLength={1000} onChange={ev => { setAt(k, ev.target.value); setErr('') }} placeholder="e.g. Finished the approval mail template"
              className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-indigo-200" />
            <button type="button" onClick={() => setPoints(ps => (ps.length > 1 ? ps.filter((_, j) => j !== k) : ['']))} className="mt-2 p-1 text-slate-400 hover:text-red-600" title="Remove point"><X size={15} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setPoints(ps => [...ps, ''])} className="text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add point</button>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <p className="text-xs text-slate-500">Once submitted, the EOD cannot be changed, and the task is closed for today (a running timer stops).</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => (filled.length ? setConfirm(true) : setErr('Add at least one point.'))}><Send size={14} className="inline -mt-0.5 mr-1" />Submit EOD</Button>
        </div>
      </div>
      {confirm && <ConfirmDialog title="Submit EOD?" message={`${filled.length} point${filled.length === 1 ? '' : 's'} for ${i.project_name}. You won't be able to change it or start this task again today.`} confirmLabel="Submit" tone="warn"
        onConfirm={submit} onClose={() => setConfirm(false)} />}
    </Modal>
  )
}

/* ---------- Allot yourself: your assigned projects and the works, nothing else ---------- */
function SelfAllotForm({ onClose, onSaved }) {
  const [opts, setOpts] = useState(null)
  const [items, setItems] = useState([blankItem()])
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/work-allotments/self/options').then(setOpts).catch(e => { toast.error(e.message); setOpts({ projects: [] }) }) }, [])
  const setItem = (idx, k, v) => { setItems(l => l.map((it, i) => (i === idx ? { ...it, [k]: v } : it))); setErrors(e => ({ ...e, [`${idx}.${k}`]: undefined })) }
  const setWork = (idx, w, v) => setItem(idx, 'works', items[idx].works.map((x, j) => (j === w ? v : x)))
  const addWork = idx => setItem(idx, 'works', [...items[idx].works, ''])
  const removeWork = (idx, w) => setItem(idx, 'works', items[idx].works.length > 1 ? items[idx].works.filter((_, j) => j !== w) : [''])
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
      if (!it.works.some(w => w.trim())) errs[`${i}.works`] = 'Enter at least one work.'
    })
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Fill in the highlighted fields.'); return }
    setBusy(true)
    try {
      await api('/work-allotments/self', { method: 'POST', body: { items: items.map(it => ({ project_id: Number(it.project_id), works: it.works.map(w => w.trim()).filter(Boolean) })) } })
      toast.success('Your work for today is added.'); onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title="Allot yourself" sub={opts?.team_label ? `Today's work · ${opts.team_label}` : "Today's work"} onClose={onClose} size="max-w-2xl">
      {!opts ? <div className="p-8 text-center text-slate-400">Loading…</div>
        : !projects.length ? (
          <div className="p-8 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-600">No projects are assigned to you yet.</p>
            <p className="text-sm text-slate-400 mt-1">Ask an admin to add you to a project in Projects (Assign employees).</p>
            <Button className="mt-4" onClick={onClose}>Close</Button>
          </div>
        ) : (
        <form onSubmit={submit} noValidate className="p-5 space-y-4">
          {items.map((it, idx) => (
            <div key={it.key} className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Project {idx + 1}</span>
                {items.length > 1 && <button type="button" onClick={() => setItems(l => l.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 p-1 text-sm inline-flex items-center gap-1"><Trash2 size={14} />Remove project</button>}
              </div>
              <Dropdown label="Project" required value={it.project_id} error={errors[`${idx}.project_id`]} onChange={v => setItem(idx, 'project_id', v)} placeholder="Select a project" options={projectOptions(idx)} />
              <div>
                <span className="block text-xs font-medium text-slate-600 mb-1">Works<span className="text-red-500"> *</span></span>
                <div className="space-y-2">
                  {it.works.map((w, j) => (
                    <div key={j} className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 w-5 text-right tabular-nums">{j + 1}.</span>
                      <Input className="flex-1" value={w} onChange={e => setWork(idx, j, e.target.value)} maxLength={500} aria-label={`Work ${j + 1}`}
                        placeholder={j === 0 ? 'e.g. Build the login screen' : 'Another work'} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addWork(idx) } }} />
                      <button type="button" onClick={() => removeWork(idx, j)} className="text-slate-400 hover:text-red-600 p-1" aria-label={`Remove work ${j + 1}`}><X size={15} /></button>
                    </div>
                  ))}
                </div>
                {errors[`${idx}.works`] && <span className="block text-xs text-red-600 mt-1">{errors[`${idx}.works`]}</span>}
                <button type="button" onClick={() => addWork(idx)} className="mt-2 text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={14} />Add work</button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setItems(l => [...l, blankItem()])} disabled={items.length >= projects.length}
            className="w-full rounded-xl border-2 border-dashed border-slate-200 py-3 text-sm font-medium text-indigo-600 hover:border-indigo-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5">
            <Plus size={16} />{items.length >= projects.length ? 'All your projects are added' : 'Add another project'}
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
