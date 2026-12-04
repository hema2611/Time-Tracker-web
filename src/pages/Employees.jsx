import { useEffect, useRef, useState } from 'react'
import { Plus, Pencil, Trash2, Upload, Copy } from 'lucide-react'
import { api, apiUpload, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Input, Textarea, Table, Modal, ConfirmDialog, Dropdown, MultiSelect, DatePicker, Avatar } from '../components/ui.jsx'

const ASSETS = [{ value: 'charger', label: 'Charger' }, { value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }, { value: 'laptop_bag', label: 'Laptop bag' }]
const MAX_FILE = 2 * 1024 * 1024
import { useQuickAdd } from '../components/QuickAdd.jsx'

// Stored as the short code; shown with the full name.
const BLOOD = [
  ['A+', 'A Positive (A+)'], ['A-', 'A Negative (A−)'],
  ['A1+', 'A1 Positive (A1+)'], ['A1-', 'A1 Negative (A1−)'],
  ['A2+', 'A2 Positive (A2+)'], ['A2-', 'A2 Negative (A2−)'],
  ['B+', 'B Positive (B+)'], ['B-', 'B Negative (B−)'],
  ['AB+', 'AB Positive (AB+)'], ['AB-', 'AB Negative (AB−)'],
  ['A1B+', 'A1B Positive (A1B+)'], ['A1B-', 'A1B Negative (A1B−)'],
  ['A2B+', 'A2B Positive (A2B+)'], ['A2B-', 'A2B Negative (A2B−)'],
  ['O+', 'O Positive (O+)'], ['O-', 'O Negative (O−)'],
].map(([value, label]) => ({ value, label }))
const STATUS = [
  { v: 'active', label: 'Active', tone: 'ok' },
  { v: 'inactive', label: 'Inactive', tone: 'neutral' },
  { v: 'notice_period', label: 'Notice Period', tone: 'risk' },
  { v: 'resigned', label: 'Resigned', tone: 'done' },
  { v: 'terminated', label: 'Terminated', tone: 'late' },
]
const statusMeta = v => STATUS.find(s => s.v === v) || STATUS[0]
// Access role = what the person can open after signing in. Attendance is tracked for TL, developer, designer, tester.
const ACCESS = [
  { v: 'admin', label: 'Admin / HR' },
  { v: 'tl', label: 'Team lead' },
  { v: 'developer', label: 'Developer (web / full stack)' },
  { v: 'designer', label: 'Designer' },
  { v: 'tester', label: 'Tester' },
]
const accessLabel = v => ACCESS.find(a => a.v === v)?.label || v
const blank = {
  emp_no: '', name: '', email: '', date_of_birth: '', blood_group: '', phone: '', emergency_contact: '',
  emergency_contact_name: '', address: '', laptop_type: '', laptop_code: '', assets: [],
  aadhar_no: '', photo: '', role_id: '', join_date: '', last_date: '', status: 'active',
  is_admin: false, email: '', access_role: '',
  bank_name: '', account_no: '', ifsc: '', branch_name: '',
}

// Shows the employee's new 4-digit PIN (also emailed to them, and visible later in the PIN column).
export function PasswordNote({ who, email, password, onClose }) {
  const copy = () => navigator.clipboard?.writeText(password).then(() => toast.success('PIN copied.'))
  return (
    <Modal title="Login PIN ready" sub="We've emailed this PIN to the employee." onClose={onClose}>
      <div className="p-5 space-y-3 text-sm">
        <p><b className="text-slate-900">{who}</b> signs in with <b className="text-slate-900">{email}</b> and this 4-digit PIN:</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-xl bg-slate-100 border border-slate-200 px-3 py-2 text-2xl tracking-[0.5em] font-semibold text-slate-900 select-all">{password}</code>
          <Button type="button" onClick={copy} title="Copy"><Copy size={15} /></Button>
        </div>
        <div className="flex justify-end pt-2"><Button variant="primary" onClick={onClose}>Done</Button></div>
      </div>
    </Modal>
  )
}

export default function Employees() {
  const [rows, setRows] = useState([])
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const [note, setNote] = useState(null) // { who, email, password } after a login is created or reset

  const load = () => {
    setLoading(true)
    Promise.all([api('/employees'), api('/roles?status=active')])
      .then(([e, r]) => { setRows(e.employees); setRoles(r.roles) })
      .catch(e => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [])

  const remove = emp => setConfirming({
    title: 'Delete employee?',
    message: `${emp.name} (${emp.emp_no}) will be permanently removed.${emp.user_id ? ' Their login is closed; past attendance is kept.' : ''}`,
    confirmLabel: 'Delete employee',
    onConfirm: async () => {
      try { await api(`/employees/${emp.id}`, { method: 'DELETE' }); toast.success(`${emp.name} deleted.`); load() }
      catch (e) { toast.error(e.message) }
    },
  })

  return (
    <div>
      <PageHeader title="Employee Master" sub="Basic and professional details for every employee."
        actions={<Button variant="primary" onClick={() => setEditing({ ...blank })}><Plus size={16} className="inline -mt-0.5 mr-1" />Add employee</Button>} />

      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : rows.length === 0 ? <div className="p-10 text-center text-slate-400">No employees yet. Add the first one.</div>
          : (
            <Table head={['Employee', 'Emp No', 'Email', 'Role', 'Phone', 'Join date', 'Status', '']}>
              {rows.map(e => (
                <tr key={e.id} className="hover:bg-slate-50 align-middle [&>td]:whitespace-nowrap">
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
                    <button onClick={() => setEditing(e)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                    <button onClick={() => remove(e)} className="text-slate-400 hover:text-red-600 p-1.5" title="Delete"><Trash2 size={16} /></button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
      </Card>

      {editing && <EmployeeForm emp={editing} roles={roles} onClose={() => setEditing(null)} onNote={setNote}
        onSaved={() => { setEditing(null); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
      {note && <PasswordNote {...note} onClose={() => setNote(null)} />}
    </div>
  )
}

const Section = ({ title, step, children }) => (
  <div>
    <div className="flex items-center gap-2 mb-4">
      <span className="w-6 h-6 rounded-full bg-indigo-50 text-indigo-600 grid place-items-center text-xs font-semibold">{step}</span>
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      <span className="flex-1 h-px bg-slate-100 ml-1" />
    </div>
    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">{children}</div>
  </div>
)
const digits = (s, n) => (s || '').replace(/\D/g, '').slice(0, n)

function validateEmployee(f) {
  const e = {}
  if (!f.emp_no.trim()) e.emp_no = 'Employee number is required.'
  if (!f.name.trim()) e.name = 'Full name is required.'
  if (!f.email.trim()) e.email = 'Email is required.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = 'Enter a valid email address.'
  if (!f.photo) e.photo = 'Please upload a photo.'
  if (!f.date_of_birth) e.date_of_birth = 'Date of birth is required.'
  if (!f.blood_group) e.blood_group = 'Select a blood group.'
  if (!/^\d{10}$/.test(f.phone)) e.phone = 'Enter a 10-digit mobile number.'
  if (!/^\d{10}$/.test(f.emergency_contact)) e.emergency_contact = 'Enter a 10-digit mobile number.'
  if (!f.emergency_contact_name.trim()) e.emergency_contact_name = 'Emergency contact name is required.'
  if (!f.address.trim()) e.address = 'Address is required.'
  if (!/^\d{12}$/.test(f.aadhar_no)) e.aadhar_no = 'Enter a 12-digit Aadhaar number.'
  if (!f.role_id) e.role_id = 'Select a role.'
  if (!f.join_date) e.join_date = 'Join date is required.'
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e.email = 'Enter a valid email.'
  return e
}

export function EmployeeForm({ emp, roles: initialRoles, onClose, onSaved, onNote }) {
  const [roles, setRoles] = useState(initialRoles)
  useEffect(() => { setRoles(initialRoles) }, [initialRoles])
  const qa = useQuickAdd() // "+ Add new role" inside the Role list
  const [f, setF] = useState(() => {
    const init = { ...blank, ...emp, role_id: emp.role_id ?? '' }
    for (const k of Object.keys(blank)) if (init[k] == null) init[k] = ''
    // stored as a JSON list
    if (!Array.isArray(init.assets)) { try { init.assets = JSON.parse(init.assets || '[]') } catch { init.assets = [] } }
    // DB stores 0/1; normalise to boolean
    init.is_admin = !!Number(init.is_admin)
    return init
  })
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
        ? await api(`/employees/${emp.id}`, { method: 'PUT', body: f })
        : await api('/employees', { method: 'POST', body: f })
      toast.success(`${f.name} ${emp.id ? 'updated' : 'added'}.`)
      if (r.tempPassword) onNote({ who: f.name, email: f.email, password: r.tempPassword })
      onSaved(r.id || emp.id)
    } catch (x) {
      setBusy(false)
      // Put duplicate emp_no / email errors on their field; otherwise toast it.
      if (/employee number|this number/i.test(x.message)) setErrors(e => ({ ...e, emp_no: x.message }))
      else if (/email/i.test(x.message)) setErrors(e => ({ ...e, email: x.message }))
      else toast.error(x.message)
    }
  }

  return (
    <Modal title={emp.id ? 'Edit employee' : 'Add employee'} sub="Fill in the details. Banking information is optional." onClose={onClose} size="max-w-3xl">
      <form onSubmit={submit} noValidate className="flex flex-col max-h-[80vh]">
        <div className="p-6 space-y-7 overflow-y-auto">
          {/* Identity + photo band */}
          <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start bg-slate-50 border border-slate-100 rounded-xl p-4">
            <div className="text-center shrink-0">
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                title="Click to upload a photo"
                className={`relative rounded-full group ${errors.photo ? 'ring-2 ring-red-300 ring-offset-2 rounded-full' : ''}`}>
                <Avatar photo={f.photo} name={f.name} size={84} />
                <span className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition grid place-items-center text-white">
                  <Upload size={18} />
                </span>
              </button>
              <div className="mt-2 text-xs font-medium text-indigo-600">{uploading ? 'Uploading…' : f.photo ? 'Change photo' : 'Upload photo *'}</div>
              {errors.photo && <div className="text-xs text-red-600 mt-0.5">{errors.photo}</div>}
            </div>
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5 flex-1 w-full">
              <Input label="Employee no" req value={f.emp_no} error={errors.emp_no} onChange={e => set('emp_no', e.target.value)} placeholder="EMP001" />
              <Input label="Full name" req value={f.name} error={errors.name} onChange={e => set('name', e.target.value)} placeholder="Full name" />
              <Input label="Email" req type="email" autoComplete="off" value={f.email} error={errors.email} onChange={e => set('email', e.target.value.trim())} placeholder="name@imaginet.in" className="sm:col-span-2"
                hint={emp.id ? undefined : 'They sign in with this email and a 4-digit PIN, emailed to them when you save.'} />
            </div>
          </div>

          <Section step="1" title="Basic Information">
            <DatePicker label="Date of birth" req value={f.date_of_birth} error={errors.date_of_birth} onChange={v => set('date_of_birth', v)} maxYear={new Date().getFullYear()} />
            <Dropdown label="Blood group" req value={f.blood_group} error={errors.blood_group} onChange={v => set('blood_group', v)} placeholder="Select blood group"
              options={BLOOD} />
            <Input label="Phone no" req inputMode="numeric" value={f.phone} error={errors.phone} onChange={e => set('phone', digits(e.target.value, 10))} placeholder="10-digit mobile" />
            <Input label="Emergency contact name" req value={f.emergency_contact_name} error={errors.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} placeholder="e.g. Father / spouse name" />
            <Input label="Emergency contact" req inputMode="numeric" value={f.emergency_contact} error={errors.emergency_contact} onChange={e => set('emergency_contact', digits(e.target.value, 10))} placeholder="10-digit mobile" />
            <Input label="Aadhar no" req inputMode="numeric" value={f.aadhar_no} error={errors.aadhar_no} onChange={e => set('aadhar_no', digits(e.target.value, 12))} placeholder="12-digit Aadhaar" />
            <Textarea label="Address" req rows={2} error={errors.address} value={f.address} onChange={e => set('address', e.target.value)} maxLength={500} placeholder="Door no, street, city, PIN code" className="sm:col-span-2" />
          </Section>

          <Section step="2" title="Professional Information">
            <Dropdown label="Role" req value={f.role_id} error={errors.role_id} onChange={v => set('role_id', v)} placeholder="Select role"
              options={[{ value: '', label: '—' }, ...roles.map(r => ({ value: r.id, label: r.name }))]}
              {...qa.props('role', async id => { const d = await api('/roles?status=active'); setRoles(d.roles); set('role_id', id) })} />
            <Dropdown label="Status" req value={f.status} onChange={v => set('status', v)}
              options={STATUS.map(s => ({ value: s.v, label: s.label }))} />
            <DatePicker label="Join date" req value={f.join_date} error={errors.join_date} onChange={v => set('join_date', v)} />
            <DatePicker label="Last date" value={f.last_date} onChange={v => set('last_date', v)} hint="Optional — for resigned / terminated employees" />
            <label className="flex items-center gap-3 cursor-pointer sm:col-span-2 py-1">
              <input type="checkbox" checked={!!f.is_admin} onChange={e => set('is_admin', e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 accent-indigo-600 cursor-pointer" />
              <span className="text-sm text-slate-700">
                <span className="font-medium">Admin</span>
                <span className="ml-1.5 text-slate-400">— can add, edit and view full employee data; not tracked for daily work</span>
              </span>
            </label>
          </Section>

          <Section step="3" title="Banking Information (optional)">
            <Input label="Bank name" value={f.bank_name} onChange={e => set('bank_name', e.target.value)} placeholder="e.g. HDFC Bank" />
            <Input label="Account no" value={f.account_no} onChange={e => set('account_no', e.target.value)} placeholder="Account number" />
            <Input label="IFSC code" value={f.ifsc} onChange={e => set('ifsc', e.target.value.toUpperCase())} placeholder="e.g. HDFC0001234" />
            <Input label="Branch name" value={f.branch_name} onChange={e => set('branch_name', e.target.value)} placeholder="Branch" />
          </Section>

          <Section step="4" title="Assets (optional)">
            <Dropdown label="Laptop" value={f.laptop_type} onChange={v => set('laptop_type', v)} placeholder="Select laptop"
              options={[{ value: '', label: '—' }, { value: 'office', label: 'Office laptop' }, { value: 'personal', label: 'Personal laptop' }]} />
            {f.laptop_type === 'office'
              ? <Input label="System code" value={f.laptop_code} onChange={e => set('laptop_code', e.target.value)} maxLength={80} placeholder="e.g. service tag or asset code" />
              : <div className="hidden sm:block" />}
<MultiSelect label="Other assets" value={f.assets} onChange={v => set('assets', v)} placeholder="Select assets" options={ASSETS} className="sm:col-span-2" />
          </Section>
        </div>

        {/* Sticky footer */}
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-surface rounded-b-2xl">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || uploading}>{busy ? 'Saving…' : 'Save employee'}</Button>
        </div>
      </form>
      {qa.node}
    </Modal>
  )
}
