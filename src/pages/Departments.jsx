import { useEffect, useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Input, Table, Modal, Dropdown } from '../components/ui.jsx'

// Department master: a name and a status. Roles are added per department in the Role master.
export default function Departments() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null) // null = closed, {} = new, {id,...} = edit

  const load = () => {
    setLoading(true)
    api('/departments').then(d => setRows(d.departments)).catch(e => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [])

  return (
    <div>
      <PageHeader title="Department Master" sub="Departments used in the Role master, the employee form and work allotment."
        actions={<Button variant="primary" onClick={() => setEditing({})}><Plus size={16} className="inline -mt-0.5 mr-1" />Add Department</Button>} />

      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : rows.length === 0 ? <div className="p-8 text-center text-slate-400">No departments yet. Add the first one.</div>
          : (
            <Table head={['Department', 'Roles', 'Status', '']} filters={[d => d.name, null, { select: true, get: d => d.status === 'active' ? 'Active' : 'Inactive' }, null]} rows={rows} render={d => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="font-medium text-slate-800">{d.name}</td>
                  <td className="text-slate-600">{Number(d.role_count) || '—'}</td>
                  <td><Pill tone={d.status === 'active' ? 'ok' : 'neutral'}>{d.status === 'active' ? 'Active' : 'Inactive'}</Pill></td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setEditing(d)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                  </td>
                </tr>
              )} />
          )}
      </Card>

      {editing && <DepartmentForm department={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

export function DepartmentForm({ department, onClose, onSaved }) {
  const [f, setF] = useState({ name: department.name || '', status: department.status || 'active' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async e => {
    e.preventDefault()
    if (!f.name.trim()) { setError('Department Name is required.'); return }
    setBusy(true)
    try {
      let id = department.id
      if (id) { await api(`/departments/${id}`, { method: 'PUT', body: f }); toast.success(`Department “${f.name}” updated.`) }
      else { id = (await api('/departments', { method: 'POST', body: f })).id; toast.success(`Department “${f.name}” added.`) }
      onSaved(id)
    } catch (x) { setBusy(false); setError(x.message) }
  }

  return (
    <Modal title={department.id ? 'Edit Department' : 'Add Department'} onClose={onClose} size="max-w-md">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <Input label="Department Name" req value={f.name} error={error} onChange={e => { setF(s => ({ ...s, name: e.target.value })); setError('') }} maxLength={120} placeholder="Enter department name" />
        <Dropdown label="Status" value={f.status} onChange={v => setF(s => ({ ...s, status: v }))}
          options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Modal>
  )
}
