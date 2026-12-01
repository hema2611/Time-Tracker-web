import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2, X, Briefcase, Globe, Smartphone, ListChecks } from 'lucide-react'
import { api, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Input, Modal, ConfirmDialog, Dropdown, MultiSelect, Avatar, DatePicker } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'

const TEAM_ICON = { website: Globe, application: Smartphone }
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const blankItem = () => ({ key: Math.random().toString(36).slice(2), project_id: '', employee_ids: [], works: [''] })

export default function WorkAllotment() {
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const [teams, setTeams] = useState({ website: 'Website Team', application: 'Application Development' })
  const [scope, setScope] = useState('all')
  const [team, setTeam] = useState('')
  const [date, setDate] = useState(todayISO())
  const [rows, setRows] = useState([])
  const [group, setGroup] = useState(() => (localStorage.getItem('allot.group') === 'project' ? 'project' : 'employee'))
  useEffect(() => { localStorage.setItem('allot.group', group) }, [group])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)

  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.work_allotment || {})).catch(() => {}) }, [])
  const manager = perms.create || perms.edit

  const load = () => {
    setLoading(true)
    const q = new URLSearchParams({ ...(date && { date }), ...(team && { team }), ...(manager && scope === 'mine' && { scope: 'mine' }) })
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
    message: `The ${teams[a.team]} allotment with ${a.items.length} project${a.items.length === 1 ? '' : 's'} will be removed for everyone on it.`,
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
            {[{ v: 'all', label: perms.edit ? 'All allotments' : 'Assigned by me & mine' }, { v: 'mine', label: 'My work' }].map(t => (
              <button key={t.v} onClick={() => setScope(t.v)} aria-pressed={scope === t.v}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${scope === t.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</button>
            ))}
          </div>
        )}
        <DatePicker className="w-52" value={date} onChange={v => setDate(v || todayISO())} />
        {date !== todayISO() && <button onClick={() => setDate(todayISO())} className="text-sm font-medium text-indigo-600 hover:underline">Back to today</button>}
        <Dropdown className="w-60" value={team} onChange={setTeam} placeholder="All teams"
          options={[{ value: '', label: 'All teams' }, ...Object.entries(teams).map(([v, label]) => ({ value: v, label }))]} />
        <div className="ml-auto inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm">
          {[{ v: 'employee', label: 'By employee' }, { v: 'project', label: 'By project' }].map(t => (
            <button key={t.v} onClick={() => setGroup(t.v)} aria-pressed={group === t.v}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${group === t.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</button>
          ))}
        </div>
      </div>

      {loading ? <Card className="p-8 text-center text-slate-400">Loading…</Card>
        : rows.length === 0 ? (
          <Card className="p-10 text-center">
            <Briefcase size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="text-slate-500">{date === todayISO() ? (manager && scope === 'all' ? 'No work allotted today.' : 'No work allotted to you today.') : `No allotments on ${fmtDate(date)}.`}</p>
            {perms.create && date === todayISO() && <p className="text-sm text-slate-400 mt-1">Use <b>Allot work</b> above.</p>}
          </Card>
        ) : group === 'employee' ? <ByEmployee rows={rows} teams={teams} onEdit={edit} onRemove={removeFrom} />
        : group === 'project' ? <ByProject rows={rows} teams={teams} onEdit={edit} onRemove={removeItem} /> : (
          <div className="space-y-4">
            {rows.map(a => {
              const Icon = TEAM_ICON[a.team] || Briefcase
              return (
                <Card key={a.id} className="p-0 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
                    <span className="w-9 h-9 rounded-xl grid place-items-center bg-indigo-50 text-indigo-600 shrink-0"><Icon size={17} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800">{teams[a.team]}</div>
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

  return (
    <Modal title={item.id ? 'Edit allotment' : 'Allot work'} sub="Pick the team, then a project, its employees and the works. Add more projects below." onClose={onClose} size="max-w-3xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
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
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"><Icon size={12} />{teams[j.team]}</span>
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
function ByProject({ rows, teams, onEdit, onRemove }) {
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
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"><Icon size={12} />{teams[a.team]}</span>
                      {a.can_edit ? <>
                        <button onClick={() => onEdit(a)} className="text-slate-400 hover:text-indigo-600 p-1 -mt-0.5" title="Edit this allotment"><Pencil size={15} /></button>
                        <button onClick={() => onRemove(a, i)} className="text-slate-400 hover:text-red-600 p-1 -mt-0.5" title="Remove this project from the allotment"><Trash2 size={15} /></button>
                      </> : !a.is_today && <span className="text-xs text-slate-400" title="Past allotments cannot be changed">Locked</span>}
                    </div>
                    <ul className="mt-2 space-y-1">
                      {i.works.map((w, k) => <li key={k} className="flex gap-2 text-sm text-slate-700"><ListChecks size={15} className="text-indigo-600 shrink-0 mt-0.5" /><span className="whitespace-pre-line">{w}</span></li>)}
                    </ul>
                    {a.created_by_name && <div className="mt-1.5 text-xs text-slate-400">Allotted by {a.created_by_name}</div>}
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
