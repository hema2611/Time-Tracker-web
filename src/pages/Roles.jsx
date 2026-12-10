import { useEffect, useState } from 'react'
import { Plus, Pencil, Lock } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Input, Table, Modal, Dropdown } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'

const blank = { department_id: '', name: '', status: 'active' }

export default function Roles() {
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null) // null = closed, {} = new, {id,...} = edit

  const load = () => {
    setLoading(true)
    api('/roles').then(d => setRoles(d.roles)).catch(e => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [])

  return (
    <div>
      <PageHeader title="Role Master" sub="The roles in each department. The employee form shows the active roles of the chosen department."
        actions={<Button variant="primary" onClick={() => setEditing({ ...blank })}><Plus size={16} className="inline -mt-0.5 mr-1" />Add Role</Button>} />

      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : roles.length === 0 ? <div className="p-8 text-center text-slate-400">No roles yet. Add the first one.</div>
          : (
            <Table head={['Department', 'Role', 'Status', '']} filters={[{ select: true, get: r => r.department_name }, r => r.name, { select: true, get: r => r.status === 'active' ? 'Active' : 'Inactive' }, null]} rows={roles} render={r => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="text-slate-600">{r.department_name || '—'}</td>
                  <td className="font-medium text-slate-800">{r.name}
                    {!!r.is_qa && <span className="ml-2 inline-flex items-center rounded-md bg-violet-tint text-violet-strong px-1.5 py-0.5 text-[11px] font-semibold">Testing team</span>}
                    {!!r.is_system && <span className="ml-1.5 inline-flex items-center gap-1 rounded-md bg-amber-50 text-amber-700 px-1.5 py-0.5 text-[11px] font-semibold"><Lock size={10} />System</span>}
                  </td>
                  <td><Pill tone={r.status === 'active' ? 'ok' : 'neutral'}>{r.status === 'active' ? 'Active' : 'Inactive'}</Pill></td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setEditing(r)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                  </td>
                </tr>
              )} />
          )}
      </Card>

      {editing && <RoleForm role={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

export function RoleForm({ role, onClose, onSaved }) {
  const [f, setF] = useState({ department_id: role.department_id || '', name: role.name || '', is_qa: role.is_qa ? 1 : 0, status: role.status || 'active' })
  // A system role carries a backend rule (e.g. the testing team keys off is_qa); its QA flag and
  // status are locked here so the portal can't turn the rule off. Name/department stay editable.
  const locked = !!role.is_system
  const [departments, setDepartments] = useState([])
  const loadDepartments = () => api('/departments?status=active').then(d => setDepartments(d.departments)).catch(() => {})
  useEffect(() => { loadDepartments() }, [])
  const qa = useQuickAdd() // "+ Add new department" inside the Department list
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.department_id) errs.department_id = 'Select a department.'
    if (!f.name.trim()) errs.name = 'Role Name is required.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    try {
      let id = role.id
      if (role.id) { await api(`/roles/${role.id}`, { method: 'PUT', body: f }); toast.success(`Role “${f.name}” updated.`) }
      else { id = (await api('/roles', { method: 'POST', body: f })).id; toast.success(`Role “${f.name}” added.`) }
      onSaved(id)
    } catch (x) { setBusy(false); setErrors({ name: x.message }) }
  }

  return (
    <Modal title={role.id ? 'Edit Role' : 'Add Role'} onClose={onClose} size="max-w-md">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <Dropdown label="Department" required value={f.department_id} error={errors.department_id} onChange={v => set('department_id', v)} placeholder="Select department"
          options={departments.map(d => ({ value: d.id, label: d.name }))}
          {...qa.props('department', async id => { await loadDepartments(); set('department_id', id) })} />
        <Input label="Role Name" req value={f.name} error={errors.name} onChange={e => set('name', e.target.value)} placeholder="Enter role name" />
        <label className={`flex items-start gap-2.5 rounded-xl border border-slate-200 bg-surface-2 px-3 py-2.5 ${locked ? 'opacity-70' : 'cursor-pointer'}`}>
          <input type="checkbox" checked={!!f.is_qa} disabled={locked} onChange={e => set('is_qa', e.target.checked ? 1 : 0)} className="mt-0.5 h-4 w-4 accent-indigo-600 disabled:cursor-not-allowed" />
          <span className="text-sm text-slate-700">QA / testing team
            <span className="block text-xs text-slate-400">People in this role can move a ticket from In Testing to Completed, or back to In Progress.</span>
            {locked && <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-600"><Lock size={11} />System role — this can’t be changed from here.</span>}
          </span>
        </label>
        {locked
          ? <div><div className="text-sm font-medium text-slate-700 mb-1">Status</div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface-2 px-3 py-2.5 text-sm text-slate-600">
                <Lock size={13} className="text-amber-500" /><span className="capitalize">{f.status}</span>
                <span className="text-xs text-slate-400">· locked (system role)</span></div></div>
          : <Dropdown label="Status" value={f.status} onChange={v => set('status', v)}
              options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
      {qa.node}
    </Modal>
  )
}
