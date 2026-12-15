import { useEffect, useRef, useState } from 'react'
import { Plus, Pencil, Upload, UserX, UserCheck } from 'lucide-react'
import { api, apiUpload, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Table, Modal, ConfirmDialog, Avatar, Input } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'
import { blankEmployee, toForm, toBody, validateEmployee, IdentityFields, EmployeeSections } from '../components/EmployeeFields.jsx'
export { BLOOD } from '../components/EmployeeFields.jsx'

const MAX_FILE = 2 * 1024 * 1024
// "inactive" is what Deactivate profile sets; the older statuses still show on records that have them.
const STATUS = [
  { v: 'active', label: 'Active', tone: 'ok' },
  { v: 'inactive', label: 'Deactivated', tone: 'late' },
  { v: 'notice_period', label: 'Notice Period', tone: 'risk' },
  { v: 'resigned', label: 'Resigned', tone: 'done' },
  { v: 'terminated', label: 'Terminated', tone: 'late' },
]
const statusMeta = v => STATUS.find(s => s.v === v) || STATUS[0]
const isActive = e => e.status !== 'inactive'

// Deactivate / Activate one profile, after a confirm. Calls done() once it is saved.
function useStatusToggle(done) {
  const [confirming, setConfirming] = useState(null)
  const ask = emp => {
    const off = isActive(emp)
    setConfirming({
      title: off ? 'Deactivate profile?' : 'Activate profile?',
      message: off ? `${emp.name} (${emp.emp_no}) will be marked deactivated and can no longer sign in. You can activate the profile again later.`
        : `${emp.name} (${emp.emp_no}) will be active again and can sign in.`,
      confirmLabel: off ? 'Deactivate profile' : 'Activate profile', tone: 'warn',
      onConfirm: async () => {
        try { await api(`/employees/${emp.id}/${off ? 'deactivate' : 'activate'}`, { method: 'POST' }); toast.success(`${emp.name} ${off ? 'deactivated' : 'activated'}.`); done(off ? 'inactive' : 'active') }
        catch (x) { toast.error(x.message) }
      },
    })
  }
  return { ask, node: confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} /> }
}

export default function Employees() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null)
  const [editingAdmin, setEditingAdmin] = useState(null)
  const toggle = useStatusToggle(() => load())

  const load = () => {
    setLoading(true)
    api('/employees?withAdmins=1')
      .then(e => setRows(e.employees))
      .catch(e => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [])

  return (
    <div>
      <PageHeader title="Employee Master" sub="Basic and professional details for every employee."
        actions={<Button variant="primary" onClick={() => setEditing({ ...blankEmployee })}><Plus size={16} className="inline -mt-0.5 mr-1" />Add Employee</Button>} />

      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : rows.length === 0 ? <div className="p-10 text-center text-slate-400">No employees yet. Add the first one.</div>
          : (
            <Table head={['S.No', 'Employee', 'Employee No', 'Email', 'Department', 'Role', 'Mobile No', 'Joining Date', 'Status', '']} filters={[null, e => e.name, e => e.emp_no, e => e.email, { select: true, get: e => e.department_name }, { select: true, get: e => e.role_name }, e => e.phone, e => fmtDate(e.join_date), { select: true, get: e => statusMeta(e.status).label }, null]} rows={rows} scroll render={(e, n) => (
                <tr key={e.id} className={`hover:bg-slate-50 align-middle [&>td]:whitespace-nowrap ${isActive(e) ? '' : 'opacity-60'}`}>
                  <td className="text-slate-500 tabular-nums">{n + 1}</td>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar photo={e.photo} name={e.name} />
                      <div>
                        <div className="font-medium text-slate-800">{e.name}</div>
                        <div className="text-xs text-slate-400">{e.blood_group || '—'}</div>
                      </div>
                    </div>
                  </td>
                  <td className="text-slate-600">{e.emp_no}</td>
                  <td className="text-slate-600">{e.email ? <a href={`mailto:${e.email}`} className="hover:text-indigo-600 hover:underline">{e.email}</a> : '—'}</td>
                  <td className="text-slate-600">{e.department_name || '—'}</td>
                  <td className="text-slate-600">{e.role_name || '—'}</td>
                  <td className="text-slate-600">{e.phone || '—'}</td>
                  <td className="text-slate-600">{fmtDate(e.join_date)}</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Pill tone={statusMeta(e.status).tone}>{statusMeta(e.status).label}</Pill>
                      {!!e.is_admin && <Pill tone="info">Admin</Pill>}
                    </div>
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {e.admin_user ? <button onClick={() => setEditingAdmin(e)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit admin"><Pencil size={16} /></button> : <>
                    <button onClick={() => setEditing(e)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                    <button onClick={() => toggle.ask(e)} className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg ${isActive(e) ? 'text-red-600 hover:bg-red-50' : 'text-emerald-600 hover:bg-emerald-50'}`}>
                      {isActive(e) ? <><UserX size={14} />Deactivate Profile</> : <><UserCheck size={14} />Activate Profile</>}
                    </button></>}
                  </td>
                </tr>
              )} />
          )}
      </Card>

      {editingAdmin && <AdminForm admin={editingAdmin} onClose={() => setEditingAdmin(null)} onSaved={() => { setEditingAdmin(null); load() }} />}
      {editing && <EmployeeForm emp={editing} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load() }} onStatusChanged={load} />}
      {toggle.node}
    </div>
  )
}

// When this profile was deactivated / activated, newest first.
function StatusLog({ empId, version }) {
  const [log, setLog] = useState([])
  useEffect(() => { api(`/employees/${empId}/status-log`).then(d => setLog(d.log)).catch(() => {}) }, [empId, version])
  if (!log.length) return null
  return (
    <div>
      <div className="text-sm font-semibold text-slate-800 mb-2">Profile History</div>
      <ul className="text-xs text-slate-500 space-y-1">
        {log.map((l, i) => <li key={i}><b className={l.action === 'deactivated' ? 'text-red-600' : 'text-emerald-600'}>{l.action === 'deactivated' ? 'Deactivated' : 'Activated'}</b>
          {' '}on {new Date(l.at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}{l.by_name ? ` by ${l.by_name}` : ''}</li>)}
      </ul>
    </div>
  )
}

export function EmployeeForm({ emp, onClose, onSaved, onStatusChanged }) {
  const qa = useQuickAdd() // "+ Add new department / role" inside those lists
  const [f, setF] = useState(() => toForm(emp))
  const [status, setStatus] = useState(emp.status || 'active')
  const [logVersion, setLogVersion] = useState(0)
  const toggle = useStatusToggle(st => { setStatus(st); setLogVersion(v => v + 1); onStatusChanged?.() })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }

  const pickPhoto = async e => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_FILE) { e.target.value = ''; window.alert(`“${file.name}” is larger than 2 MB. Please choose a smaller photo.`); return }
    setUploading(true)
    try { const { photo } = await apiUpload('/employees/photo', file); set('photo', photo) }
    catch (x) { toast.error(x.message) }
    setUploading(false)
  }

  const submit = async e => {
    e.preventDefault()
    const errs = validateEmployee(f)
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Please fix the highlighted fields.'); return }
    setBusy(true)
    try {
      const r = emp.id
        ? await api(`/employees/${emp.id}`, { method: 'PUT', body: toBody(f) })
        : await api('/employees', { method: 'POST', body: toBody(f) })
      // The PIN is never shown here: it is emailed to the employee only.
      if (r.pin && !r.pin.mailed) toast.error(`${f.name} ${emp.id ? 'updated' : 'added'}, but the PIN email could not be sent. They can use Forgot PIN on the sign-in page.`)
      else toast.success(`${f.name} ${emp.id ? 'updated' : 'added'}.${r.pin ? ` Login PIN emailed to ${f.email}.` : ''}`)
      onSaved(r.id || emp.id)
    } catch (x) {
      setBusy(false)
      // Put duplicate emp_no / email errors on their field; otherwise toast it.
      if (/employee number|this number|employee no/i.test(x.message)) setErrors(e => ({ ...e, emp_no: x.message }))
      else if (/email/i.test(x.message)) setErrors(e => ({ ...e, email: x.message }))
      else toast.error(x.message)
    }
  }

  return (
    <Modal title={emp.id ? 'Edit Employee' : 'Add Employee'} sub="Fill in the details. Pay scale and photo are optional." onClose={onClose} size="max-w-3xl">
      <form onSubmit={submit} noValidate className="flex flex-col max-h-[80vh]">
        <div className="p-6 space-y-7 overflow-y-auto">
          {emp.id && status === 'inactive' && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">This profile is deactivated. The employee cannot sign in until it is activated again.</div>}
          {/* Identity + photo band */}
          <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start bg-slate-50 border border-slate-100 rounded-xl p-4">
            <div className="text-center shrink-0">
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} title="Click to upload a photo" className="relative rounded-full group">
                <Avatar photo={f.photo} name={f.name} size={84} />
                <span className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition grid place-items-center text-white"><Upload size={18} /></span>
              </button>
              <div className="mt-2 text-xs font-medium text-indigo-600">{uploading ? 'Uploading…' : f.photo ? 'Change Photo' : 'Upload Photo (optional)'}</div>
            </div>
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5 flex-1 w-full">
              <IdentityFields f={f} set={set} errors={errors} emailHint={emp.id ? undefined : 'They sign in with this email and a 4-digit PIN, emailed to them when you save.'} />
            </div>
          </div>

          <EmployeeSections f={f} set={set} errors={errors} fmtDate={fmtDate} quickAdd={qa} />

          {emp.id && <StatusLog empId={emp.id} version={logVersion} />}
        </div>

        {/* Sticky footer */}
        <div className="flex items-center gap-2 px-6 py-4 border-t border-slate-200 bg-surface rounded-b-2xl">
          {emp.id && <Button type="button" variant="ghost" onClick={() => toggle.ask({ ...emp, name: f.name, status })}
            className={status === 'inactive' ? '!bg-emerald-600 !text-white hover:!bg-emerald-700' : '!text-red-600'}>
            {status === 'inactive' ? <><UserCheck size={15} className="inline -mt-0.5 mr-1" />Activate Profile</> : <><UserX size={15} className="inline -mt-0.5 mr-1" />Deactivate Profile</>}
          </Button>}
          <div className="flex-1" />
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || uploading}>{busy ? 'Saving…' : 'Save Employee'}</Button>
        </div>
      </form>
      {qa.node}
      {toggle.node}
    </Modal>
  )
}

// Admin sign-in (no employee record): name and the email their Forgot PIN mail goes to.
function AdminForm({ admin, onClose, onSaved }) {
  const [f, setF] = useState({ name: admin.name || '', email: admin.email || '' })
  const [busy, setBusy] = useState(false)
  const save = async e => {
    e.preventDefault()
    if (!f.name.trim() || !f.email.trim()) { toast.error('Name and email are required.'); return }
    setBusy(true)
    try { await api(`/employees/admins/${admin.user_id}`, { method: 'PUT', body: f }); toast.success('Admin updated.'); onSaved() }
    catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title="Edit admin" sub="Admins sign in with their PIN. Forgot PIN sends a new one to this email." onClose={onClose} size="max-w-md">
      <form onSubmit={save} className="p-5 space-y-4">
        <Input label="Name" value={f.name} onChange={e => setF(s => ({ ...s, name: e.target.value }))} maxLength={120} />
        <Input label="Email" type="email" value={f.email} onChange={e => setF(s => ({ ...s, email: e.target.value }))} maxLength={160} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Modal>
  )
}
