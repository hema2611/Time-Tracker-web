import { useEffect, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { api, apiUpload, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Button, Avatar } from './ui.jsx'
import { toForm, toBody, validateEmployee, IdentityFields, EmployeeSections } from './EmployeeFields.jsx'

const MAX_FILE = 2 * 1024 * 1024

// The signed-in user's own employee record: everything editable except Employee No, Role and Joining Date.
export function ProfileForm({ onClose }) {
  const [f, setF] = useState(null) // null while loading, false when there is no employee record
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState({})
  const fileRef = useRef(null)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })) }

  useEffect(() => {
    api('/employees/me').then(d => setF(d.profile ? toForm(d.profile) : false))
      .catch(x => { toast.error(x.message); setF(false) })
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
    const errs = validateEmployee(f)
    // Admin-only fields (locked here) can be blank for a new hire; the server skips them too.
    for (const k of ['emp_no', 'department_id', 'role_id', 'join_date']) delete errs[k]
    if (Object.keys(errs).length) { setErrors(errs); toast.error(`Please fix the highlighted fields: ${Object.values(errs)[0]}`); return } // name one, so a field off-screen is never a mystery
    setBusy(true)
    try {
      const r = await api('/employees/me', { method: 'PUT', body: toBody(f) })
      if (r?.pin && !r.pin.mailed) toast.error('Profile updated, but the PIN email to your new address could not be sent. Use Forgot PIN on the sign-in page.')
      else toast.success(r?.pin ? `Profile updated. Your login PIN was emailed to ${f.email}.` : 'Profile updated.')
      onClose()
    } catch (x) {
      setBusy(false)
      if (/email/i.test(x.message)) setErrors(e => ({ ...e, email: x.message }))
      else toast.error(x.message)
    }
  }

  if (f === null) return <div className="p-6 text-sm text-fg-3">Loading…</div>
  if (f === false) return <div className="p-6 text-sm text-fg-2">No employee record is linked to your login, so there is no profile to edit.</div>

  return (
    <form onSubmit={save} noValidate className="flex flex-col max-h-[80vh]">
      <div className="p-6 space-y-7 overflow-y-auto">
        <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
          <div className="text-center shrink-0">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} title="Change photo" className="relative rounded-full group">
              <Avatar photo={f.photo} name={f.name} size={84} />
              <span className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition grid place-items-center text-white"><Upload size={16} /></span>
            </button>
            <div className="mt-2 flex justify-center gap-3 text-xs">
              <button type="button" onClick={() => fileRef.current?.click()} className="text-violet font-medium">{uploading ? 'Uploading…' : f.photo ? 'Change Photo' : 'Upload Photo (optional)'}</button>
              {f.photo && !uploading && <button type="button" onClick={() => set('photo', '')} className="text-fg-3 hover:text-fg">Remove</button>}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5 flex-1 w-full">
            <IdentityFields f={f} set={set} errors={errors} lockEmpNo />
          </div>
        </div>
        <EmployeeSections f={f} set={set} errors={errors} lockWork fmtDate={fmtDate} />
        <p className="text-xs text-fg-3">Employee No, Role and Joining Date are managed by your admin.</p>
      </div>
      <div className="flex justify-end gap-2 px-6 py-4 border-t border-line">
        <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy || uploading}>{busy ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  )
}
