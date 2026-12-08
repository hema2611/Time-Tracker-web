// The employee record's fields, shared by the admin's Employee Master form and each user's My Profile.
import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { Input, Textarea, Dropdown, MultiSelect, DatePicker } from './ui.jsx'

// Stored as the short code; shown with the full name.
export const BLOOD = [
  ['A+', 'A Positive (A+)'], ['A-', 'A Negative (A−)'],
  ['A1+', 'A1 Positive (A1+)'], ['A1-', 'A1 Negative (A1−)'],
  ['A2+', 'A2 Positive (A2+)'], ['A2-', 'A2 Negative (A2−)'],
  ['B+', 'B Positive (B+)'], ['B-', 'B Negative (B−)'],
  ['AB+', 'AB Positive (AB+)'], ['AB-', 'AB Negative (AB−)'],
  ['A1B+', 'A1B Positive (A1B+)'], ['A1B-', 'A1B Negative (A1B−)'],
  ['A2B+', 'A2B Positive (A2B+)'], ['A2B-', 'A2B Negative (A2B−)'],
  ['O+', 'O Positive (O+)'], ['O-', 'O Negative (O−)'],
].map(([value, label]) => ({ value, label }))
const opts = list => list.map(([value, label]) => ({ value, label }))
const GENDER = opts([['male', 'Male'], ['female', 'Female'], ['other', 'Other']])
const MARITAL = opts([['single', 'Unmarried'], ['married', 'Married'], ['divorced', 'Divorced'], ['widowed', 'Widowed']])
export const SYSTEMS = opts([['office', 'Office Laptop'], ['personal', 'Personal Laptop'], ['desktop', 'Desktop']])
// What comes with each kind of system (must match the API's LAPTOP_ASSETS / DESKTOP_ASSETS).
export const LAPTOP_ASSETS = opts([['charger', 'Charger'], ['mouse', 'Mouse'], ['keyboard', 'Keyboard'], ['laptop_bag', 'Laptop Bag'], ['headset', 'Headset']])
export const DESKTOP_ASSETS = opts([['cpu', 'CPU'], ['monitor', 'Monitor'], ['keyboard', 'Keyboard'], ['mouse', 'Mouse'], ['power_cable', 'Power Cable / Socket'],
  ['hdmi_cable', 'HDMI Cable'], ['vga_cable', 'VGA Cable'], ['lan_cable', 'LAN Cable'], ['ups', 'UPS'], ['webcam', 'Webcam'], ['headset', 'Headset'], ['speakers', 'Speakers']])
export const assetsFor = type => (type === 'desktop' ? DESKTOP_ASSETS : type ? LAPTOP_ASSETS : [])

export const blankEmployee = {
  emp_no: '', name: '', email: '', photo: '',
  date_of_birth: '', gender: '', marital_status: '', blood_group: '', phone: '', aadhar_no: '', qualification: '', experience_years: '',
  address: '', city: '', state: '', pincode: '',
  emergency_contact_name: '', emergency_contact: '',
  department_id: '', role_id: '', join_date: '', pay_scale: '',
  bank_name: '', account_no: '', ifsc: '', branch_name: '',
  laptop_type: '', laptop_code: '', assets: [],
}
// A record from the API, ready for the form: no nulls, assets as a list.
export function toForm(emp) {
  const f = { ...blankEmployee, ...emp, role_id: emp.role_id ?? '', department_id: emp.department_id ?? '' }
  for (const k of Object.keys(blankEmployee)) if (f[k] == null) f[k] = ''
  if (!Array.isArray(f.assets)) { try { f.assets = JSON.parse(f.assets || '[]') } catch { f.assets = [] } }
  if (f.experience_years !== '') f.experience_years = String(Number(f.experience_years))
  return f
}

export const digits = (s, n) => (s || '').replace(/\D/g, '').slice(0, n)

export function validateEmployee(f) {
  const e = {}
  const need = (k, msg) => { if (!String(f[k] ?? '').trim()) e[k] = msg }
  need('emp_no', 'Employee No is required.')
  need('name', 'Full Name is required.')
  if (!f.email.trim()) e.email = 'Email is required.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = 'Enter a valid email address.'
  need('date_of_birth', 'Date Of Birth is required.')
  need('gender', 'Select a gender.')
  need('marital_status', 'Select a marital status.')
  need('blood_group', 'Select a blood group.')
  if (!/^\d{10}$/.test(f.phone)) e.phone = 'Enter a 10-digit mobile no.'
  if (!/^\d{12}$/.test(f.aadhar_no)) e.aadhar_no = 'Enter a 12-digit Aadhaar no.'
  need('qualification', 'Qualification is required.')
  if (f.experience_years === '' || !(Number(f.experience_years) >= 0 && Number(f.experience_years) <= 60)) e.experience_years = 'Enter total years of experience.'
  need('address', 'Door No & Street is required.')
  need('city', 'City is required.')
  need('state', 'State is required.')
  if (!/^\d{6}$/.test(f.pincode)) e.pincode = 'Enter a 6-digit pincode.'
  need('emergency_contact_name', 'Emergency Contact Name is required.')
  if (!/^\d{10}$/.test(f.emergency_contact)) e.emergency_contact = 'Enter a 10-digit mobile no.'
  need('department_id', 'Select a department.')
  need('role_id', 'Select a role.')
  need('join_date', 'Joining Date is required.')
  need('bank_name', 'Bank Name is required.')
  if (!/^\d{6,20}$/.test(f.account_no)) e.account_no = 'Enter a valid account no (digits only).'
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f.ifsc)) e.ifsc = 'Enter a valid IFSC code, e.g. HDFC0001234.'
  need('branch_name', 'Branch Name is required.')
  need('laptop_type', 'Select the system.')
  return e
}
// The body sent to the API: only this system's accessories; no system code for a personal laptop.
export function toBody(f) {
  const fits = assetsFor(f.laptop_type).map(a => a.value)
  return { ...f, assets: (f.assets || []).filter(a => fits.includes(a)), laptop_code: f.laptop_type === 'personal' ? '' : f.laptop_code }
}

export const Section = ({ title, step, note, children }) => (
  <div>
    <div className="flex items-center gap-2 mb-4">
      <span className="w-6 h-6 rounded-full bg-violet-tint text-violet-strong grid place-items-center text-xs font-semibold">{step}</span>
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {note && <span className="text-xs text-fg-3">{note}</span>}
      <span className="flex-1 h-px bg-line ml-1" />
    </div>
    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">{children}</div>
  </div>
)
const ReadOnly = ({ label, value }) => (
  <div>
    <div className="text-sm font-medium text-fg-2 mb-1.5">{label}</div>
    <div className="h-10 px-3 rounded-xl border border-line bg-surface-2 text-sm text-fg-2 flex items-center">{value || '—'}</div>
  </div>
)

// Employee No / Full Name / Email: shown at the top beside the photo.
export function IdentityFields({ f, set, errors, lockEmpNo, emailHint }) {
  return (<>
    {lockEmpNo
      ? <ReadOnly label="Employee No" value={f.emp_no} />
      : <Input label="Employee No" req value={f.emp_no} error={errors.emp_no} onChange={e => set('emp_no', e.target.value)} placeholder="Enter employee no" />}
    <Input label="Full Name" req value={f.name} error={errors.name} onChange={e => set('name', e.target.value)} placeholder="Enter full name" />
    <Input label="Email" req type="email" autoComplete="off" value={f.email} error={errors.email} onChange={e => set('email', e.target.value.trim())} placeholder="Enter email" className="sm:col-span-2" hint={emailHint} />
  </>)
}

// The active roles of one department (reloads when the department changes; reload() after adding a role).
function useDepartmentRoles(departmentId) {
  const [roles, setRoles] = useState([])
  const reload = () => (departmentId
    ? api(`/roles?status=active&department_id=${departmentId}`).then(d => setRoles(d.roles)).catch(() => setRoles([]))
    : Promise.resolve(setRoles([])))
  useEffect(() => { reload() }, [departmentId])
  return [roles, reload]
}

// Every section below the identity band. lockWork: Department, Role and Joining Date are shown, not edited (My Profile).
// quickAdd: the form's useQuickAdd(), for "+ Add new department / role" inside the lists.
export function EmployeeSections({ f, set, errors, lockWork, fmtDate, quickAdd }) {
  const assetOptions = assetsFor(f.laptop_type)
  const [departments, setDepartments] = useState([])
  const loadDepartments = () => api('/departments?status=active').then(d => setDepartments(d.departments)).catch(() => {})
  useEffect(() => { if (!lockWork) loadDepartments() }, [lockWork])
  const [roles, reloadRoles] = useDepartmentRoles(lockWork ? null : f.department_id)
  const pickDepartment = v => { if (String(v) !== String(f.department_id)) { set('department_id', v); set('role_id', '') } }
  return (<>
    <Section step="1" title="Basic Information">
      <DatePicker label="Date Of Birth" req value={f.date_of_birth} error={errors.date_of_birth} onChange={v => set('date_of_birth', v)} maxYear={new Date().getFullYear()} placeholder="Select date of birth" />
      <Dropdown label="Gender" required value={f.gender} error={errors.gender} onChange={v => set('gender', v)} placeholder="Select gender" options={GENDER} />
      <Dropdown label="Marital Status" required value={f.marital_status} error={errors.marital_status} onChange={v => set('marital_status', v)} placeholder="Select marital status" options={MARITAL} />
      <Dropdown label="Blood Group" required value={f.blood_group} error={errors.blood_group} onChange={v => set('blood_group', v)} placeholder="Select blood group" options={BLOOD} />
      <Input label="Mobile No" req inputMode="numeric" value={f.phone} error={errors.phone} onChange={e => set('phone', digits(e.target.value, 10))} placeholder="Enter mobile no" />
      <Input label="Aadhaar No" req inputMode="numeric" value={f.aadhar_no} error={errors.aadhar_no} onChange={e => set('aadhar_no', digits(e.target.value, 12))} placeholder="Enter aadhaar no" />
      <Input label="Qualification" req value={f.qualification} error={errors.qualification} onChange={e => set('qualification', e.target.value)} maxLength={160} placeholder="Enter qualification" />
      <Input label="Total Years Of Experience" req inputMode="decimal" value={f.experience_years} error={errors.experience_years}
        onChange={e => set('experience_years', e.target.value.replace(/[^\d.]/g, '').replace(/^(\d{0,2}(\.\d?)?).*$/, '$1'))} placeholder="Enter total years of experience" />
      <Textarea label="Door No & Street" req rows={2} error={errors.address} value={f.address} onChange={e => set('address', e.target.value)} maxLength={500} placeholder="Enter door no and street name" className="sm:col-span-2" />
      <Input label="City" req value={f.city} error={errors.city} onChange={e => set('city', e.target.value)} maxLength={80} placeholder="Enter city" />
      <Input label="State" req value={f.state} error={errors.state} onChange={e => set('state', e.target.value)} maxLength={80} placeholder="Enter state" />
      <Input label="Pincode" req inputMode="numeric" value={f.pincode} error={errors.pincode} onChange={e => set('pincode', digits(e.target.value, 6))} placeholder="Enter pincode" />
    </Section>

    <Section step="2" title="Emergency Information">
      <Input label="Emergency Contact Name" req value={f.emergency_contact_name} error={errors.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} placeholder="Enter emergency contact name" />
      <Input label="Emergency Contact No" req inputMode="numeric" value={f.emergency_contact} error={errors.emergency_contact} onChange={e => set('emergency_contact', digits(e.target.value, 10))} placeholder="Enter emergency contact no" />
    </Section>

    <Section step="3" title="Professional Information">
      {lockWork ? <>
        <ReadOnly label="Department" value={f.department_name} />
        <ReadOnly label="Role" value={f.role_name} />
        <ReadOnly label="Joining Date" value={f.join_date && fmtDate(f.join_date)} />
      </> : <>
        <Dropdown label="Department" required value={f.department_id} error={errors.department_id} onChange={pickDepartment} placeholder="Select department"
          options={departments.map(d => ({ value: d.id, label: d.name }))}
          {...(quickAdd?.props('department', async id => { await loadDepartments(); pickDepartment(id) }) || {})} />
        <Dropdown label="Role" required value={f.role_id} error={errors.role_id} onChange={v => set('role_id', v)}
          placeholder={!f.department_id ? 'Select department first' : roles.length ? 'Select role' : 'No roles in this department'}
          options={roles.map(r => ({ value: r.id, label: r.name }))}
          {...(f.department_id && quickAdd ? quickAdd.props('role', async id => { await reloadRoles(); set('role_id', id) }, { department_id: f.department_id }) : {})} />
        <DatePicker label="Joining Date" req value={f.join_date} error={errors.join_date} onChange={v => set('join_date', v)} placeholder="Select joining date" />
      </>}
      <Input label="Pay Scale" value={f.pay_scale} onChange={e => set('pay_scale', e.target.value)} maxLength={80} placeholder="Enter pay scale (optional)" />
    </Section>

    <Section step="4" title="Banking Information">
      <Input label="Bank Name" req value={f.bank_name} error={errors.bank_name} onChange={e => set('bank_name', e.target.value)} maxLength={120} placeholder="Enter bank name" />
      <Input label="Account No" req inputMode="numeric" value={f.account_no} error={errors.account_no} onChange={e => set('account_no', digits(e.target.value, 20))} placeholder="Enter account no" />
      <Input label="IFSC Code" req value={f.ifsc} error={errors.ifsc} onChange={e => set('ifsc', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))} placeholder="Enter IFSC code" />
      <Input label="Branch Name" req value={f.branch_name} error={errors.branch_name} onChange={e => set('branch_name', e.target.value)} maxLength={120} placeholder="Enter branch name" />
    </Section>

    <Section step="5" title="Assets">
      <Dropdown label="System" required value={f.laptop_type} error={errors.laptop_type} onChange={v => set('laptop_type', v)} placeholder="Select system" options={SYSTEMS} />
      {f.laptop_type && f.laptop_type !== 'personal'
        ? <Input label="System Code" value={f.laptop_code} onChange={e => set('laptop_code', e.target.value)} maxLength={80} placeholder="Enter system code" />
        : <div className="hidden sm:block" />}
      {f.laptop_type && <MultiSelect label={f.laptop_type === 'desktop' ? 'Desktop Assets' : 'Other Assets'} value={(f.assets || []).filter(a => assetOptions.some(o => o.value === a))}
        onChange={v => set('assets', v)} placeholder="Select assets" options={assetOptions} className="sm:col-span-2" />}
    </Section>
  </>)
}
