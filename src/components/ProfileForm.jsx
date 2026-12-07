import { useEffect, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { api, apiUpload } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Button, Input, Textarea, Dropdown, MultiSelect, DatePicker, Avatar } from './ui.jsx'
import { BLOOD } from '../pages/Employees.jsx'

const MAX_FILE = 2 * 1024 * 1024
const digits = (s, n) => (s || '').replace(/\D/g, '').slice(0, n)
// Every field of the employee record (the same ones as the admin's form).
const FIELDS = ['emp_no', 'name', 'email', 'photo', 'date_of_birth', 'blood_group', 'phone', 'emergency_contact_name', 'emergency_contact', 'address', 'aadhar_no',
  'role_id', 'status', 'join_date', 'last_date', 'laptop_type', 'laptop_code', 'bank_name', 'account_no', 'ifsc', 'branch_name']
const STATUS = [['active', 'Active'], ['inactive', 'Inactive'], ['notice_period', 'Notice Period'], ['resigned', 'Resigned'], ['terminated', 'Terminated']].map(([value, label]) => ({ value, label }))
const ASSETS = [{ value: 'charger', label: 'Charger' }, { value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }, { value: 'laptop_bag', label: 'Laptop bag' }]

const Section = ({ step, title, note, children }) => (
  <div>
    <div className="flex items-center gap-2.5 mb-3.5">
      <span className="w-6 h-6 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-xs font-semibold">{step}</span>
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {note && <span className="text-xs text-fg-3">{note}</span>}
      <div className="flex-1 h-px bg-line" />
    </div>
    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">{children}</div>
  </div>
)

// The signed-in user's own employee record, every field editable.
export function ProfileForm({ onClose }) {
  const [p, setP] = useState(null) // null while loading, false when there is no employee record
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState({})
  const [roles, setRoles] = useState([])
  const fileRef = useRef(null)
  const set = (k, v) => { setP(s => ({ ...s, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })) }

  useEffect(() => {
    api('/roles?status=active').then(d => setRoles(d.roles || [])).catch(() => {})
    api('/employees/me').then(d => {
      if (!d.profile) return setP(false)
      const f = { ...d.profile }
      for (const k of FIELDS) if (f[k] == null) f[k] = ''
      try { f.assets = JSON.parse(f.assets || '[]') } catch { f.assets = [] }
      setP(f)
    }).catch(x => { toast.error(x.message); setP(false) })
  }, [])

  const pickPhoto = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_FILE) { toast.error('Please choose a photo under 2 MB.'); return }
    setUploading(true)
    try { const { photo } = await apiUpload('/employees/me/photo', file); set('photo', photo) }
    catch (x) { toast.error(x.message) }
    setUploading(false)
  }

  const save = async e => {
    e.preventDefault()
    const errs = {}
    if (!String(p.emp_no).trim()) errs.emp_no = 'Employee number is required.'
    if (!p.name.trim()) errs.name = 'Full name is required.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p.email.trim())) errs.email = 'Enter a valid email address.'
    if (!p.date_of_birth) errs.date_of_birth = 'Date of birth is required.'
    if (!p.blood_group) errs.blood_group = 'Select a blood group.'
    if (!p.emergency_contact_name.trim()) errs.emergency_contact_name = 'Emergency contact name is required.'
    if (!p.address.trim()) errs.address = 'Address is required.'
    if (!p.role_id) errs.role_id = 'Select a role.'
    if (!p.join_date) errs.join_date = 'Join date is required.'
    if (!/^\d{10}$/.test(p.phone)) errs.phone = 'Enter a 10-digit mobile number.'
    if (!/^\d{10}$/.test(p.emergency_contact)) errs.emergency_contact = 'Enter a 10-digit mobile number.'
    if (!/^\d{12}$/.test(p.aadhar_no)) errs.aadhar_no = 'Enter a 12-digit Aadhaar number.'
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Please fix the highlighted fields.'); return }
    setBusy(true)
    try {
      await api('/employees/me', { method: 'PUT', body: { ...Object.fromEntries(FIELDS.map(k => [k, p[k] === '' ? null : p[k]])), assets: p.assets } })
      toast.success('Profile updated.')
      onClose()
    } catch (x) {
      setBusy(false)
      if (/employee number/i.test(x.message)) setErrors(e => ({ ...e, emp_no: x.message }))
      else if (/email/i.test(x.message)) setErrors(e => ({ ...e, email: x.message }))
      else toast.error(x.message)
    }
  }

  if (p === null) return <div className="p-6 text-sm text-fg-3">Loading…</div>
  if (p === false) return <div className="p-6 text-sm text-fg-2">No employee record is linked to your login, so there is no profile to edit.</div>

  return (
    <form onSubmit={save} noValidate className="flex flex-col max-h-[80vh]">
      <div className="p-6 space-y-7 overflow-y-auto">
        <div className="flex items-center gap-4">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} title="Change photo" className="relative rounded-full group shrink-0">
            <Avatar photo={p.photo} name={p.name} size={76} />
            <span className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition grid place-items-center text-white"><Upload size={16} /></span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">
              <Input label="Employee no" req value={p.emp_no} error={errors.emp_no} onChange={e => set('emp_no', e.target.value)} placeholder="EMP001" />
              <Input label="Full name" req value={p.name} error={errors.name} onChange={e => set('name', e.target.value)} placeholder="Full name" />
              <Input label="Email" req type="email" value={p.email} error={errors.email} onChange={e => set('email', e.target.value.trim())} placeholder="name@imaginet.in" className="sm:col-span-2" />
            </div>
            <div className="mt-2 flex gap-3 text-xs">
              <button type="button" onClick={() => fileRef.current?.click()} className="text-violet font-medium">{uploading ? 'Uploading…' : p.photo ? 'Change photo' : 'Upload photo (optional)'}</button>
              {p.photo && !uploading && <button type="button" onClick={() => set('photo', '')} className="text-fg-3 hover:text-fg">Remove</button>}
            </div>
          </div>
        </div>

        <Section step="1" title="Basic Information">
          <DatePicker label="Date of birth" req error={errors.date_of_birth} value={p.date_of_birth} onChange={v => set('date_of_birth', v)} maxYear={new Date().getFullYear()} />
          <Dropdown label="Blood group" req error={errors.blood_group} value={p.blood_group} onChange={v => set('blood_group', v)} placeholder="Select blood group" options={BLOOD} />
          <Input label="Phone no" req inputMode="numeric" value={p.phone} error={errors.phone} onChange={e => set('phone', digits(e.target.value, 10))} placeholder="10-digit mobile" />
          <Input label="Aadhar no" req inputMode="numeric" value={p.aadhar_no} error={errors.aadhar_no} onChange={e => set('aadhar_no', digits(e.target.value, 12))} placeholder="12-digit Aadhaar" />
          <Input label="Emergency contact name" req error={errors.emergency_contact_name} value={p.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} placeholder="e.g. Father / spouse name" />
          <Input label="Emergency contact" req inputMode="numeric" value={p.emergency_contact} error={errors.emergency_contact} onChange={e => set('emergency_contact', digits(e.target.value, 10))} placeholder="10-digit mobile" />
          <Textarea label="Address" req error={errors.address} rows={2} value={p.address} onChange={e => set('address', e.target.value)} maxLength={500} placeholder="Door no, street, city, PIN code" className="sm:col-span-2" />
        </Section>

        <Section step="2" title="Banking Information" note="optional">
          <Input label="Bank name" value={p.bank_name} onChange={e => set('bank_name', e.target.value)} placeholder="e.g. HDFC Bank" />
          <Input label="Account no" value={p.account_no} onChange={e => set('account_no', e.target.value)} placeholder="Account number" />
          <Input label="IFSC code" value={p.ifsc} onChange={e => set('ifsc', e.target.value.toUpperCase())} placeholder="e.g. HDFC0001234" />
          <Input label="Branch name" value={p.branch_name} onChange={e => set('branch_name', e.target.value)} placeholder="Branch" />
        </Section>

        <Section step="3" title="Professional Information">
          <Dropdown label="Role" req value={p.role_id ?? ''} error={errors.role_id} onChange={v => set('role_id', v)} placeholder="Select role"
            options={[{ value: '', label: '—' }, ...roles.map(r => ({ value: r.id, label: r.name }))]} />
          <Dropdown label="Status" req value={p.status} onChange={v => set('status', v)} options={STATUS} />
          <DatePicker label="Join date" req value={p.join_date} error={errors.join_date} onChange={v => set('join_date', v)} />
          <DatePicker label="Last date" value={p.last_date} onChange={v => set('last_date', v)} hint="Optional — for resigned / terminated employees" />
        </Section>

        <Section step="4" title="Assets" note="optional">
          <Dropdown label="Laptop" value={p.laptop_type} onChange={v => set('laptop_type', v)} placeholder="Select laptop"
            options={[{ value: '', label: '—' }, { value: 'office', label: 'Office laptop' }, { value: 'personal', label: 'Personal laptop' }]} />
          {p.laptop_type === 'office'
            ? <Input label="System code" value={p.laptop_code} onChange={e => set('laptop_code', e.target.value)} maxLength={80} placeholder="e.g. service tag or asset code" />
            : <div className="hidden sm:block" />}
          <MultiSelect label="Other assets" value={p.assets} onChange={v => set('assets', v)} placeholder="Select assets" options={ASSETS} className="sm:col-span-2" />
        </Section>
      </div>
      <div className="flex justify-end gap-2 px-6 py-4 border-t border-line">
        <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy || uploading}>{busy ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  )
}
