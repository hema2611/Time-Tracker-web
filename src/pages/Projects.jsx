import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2, UserPlus, X, Users, KeyRound } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Input, Table, Modal, ConfirmDialog, Dropdown, MultiSelect, Avatar } from '../components/ui.jsx'

const blank = { name: '', ticket_prefix: '', client_name: '', address: '', contact_person: '', contact_phone: '', status: 'active', client_emails: [] }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export default function Projects() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const [assigning, setAssigning] = useState(null)

  const load = () => {
    setLoading(true)
    api('/project-master').then(d => setRows(d.projects)).catch(e => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [])
  // What this role may do: view / create (add) / edit (change, delete).
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.projects || { view: true })).catch(() => {}) }, [])

  const resendPins = p => setConfirming({
    title: 'Send login PIN to clients?',
    message: `Each client of “${p.name}” (${p.client_emails.length}) gets a fresh 4-digit PIN by email, so they can sign in and follow this project's tickets. Any previous PIN stops working.`,
    confirmLabel: 'Send login PIN',
    onConfirm: async () => {
      try {
        const d = await api(`/project-master/${p.id}/resend-client-pins`, { method: 'POST' })
        toast.success(`Login PIN emailed to ${d.sent} of ${d.clients} client${d.clients === 1 ? '' : 's'}.`)
      } catch (e) { toast.error(e.message) }
    },
  })

  const remove = p => setConfirming({
    title: 'Delete project?',
    message: `“${p.name}” will be permanently removed.`,
    confirmLabel: 'Delete project',
    onConfirm: async () => {
      try { await api(`/project-master/${p.id}`, { method: 'DELETE' }); toast.success(`Project “${p.name}” deleted.`); load() }
      catch (e) { toast.error(e.message) }
    },
  })

  return (
    <div>
      <PageHeader title="Project Master" sub="Projects, their client and contact person."
        actions={perms.create && <Button variant="primary" onClick={() => setEditing({ ...blank })}><Plus size={16} className="inline -mt-0.5 mr-1" />Add project</Button>} />

      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : rows.length === 0 ? <div className="p-10 text-center text-slate-400">No projects yet. Add the first one.</div>
          : (
            <Table head={['Project', 'Client', 'Contact person', 'Team', 'Status', '']}>
              {rows.map(p => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td>
                    <div className="font-medium text-slate-800">{p.name}</div>
                    {p.ticket_prefix && <div className="text-xs text-slate-400">Tickets: {p.ticket_prefix}-1, {p.ticket_prefix}-2 …</div>}
                  </td>
                  <td className="text-slate-600">
                    <div>{p.client_name || '—'}</div>
                    {p.client_emails?.length > 0 && <div className="text-xs text-slate-400">{p.client_emails.length} client login{p.client_emails.length === 1 ? '' : 's'}</div>}
                  </td>
                  <td className="text-slate-600">
                    <div>{p.contact_person || '—'}</div>
                    {p.contact_phone && <div className="text-xs text-slate-400">{p.contact_phone}</div>}
                  </td>
                  <td>
                    {p.members?.length ? (
                      <div className="flex items-center -space-x-1.5" title={p.members.map(m => m.name).join(', ')}>
                        {p.members.slice(0, 4).map(m => <span key={m.id} className="ring-2 ring-surface rounded-full"><Avatar photo={m.photo} name={m.name} size={26} /></span>)}
                        {p.members.length > 4 && <span className="pl-2.5 text-xs text-slate-500">+{p.members.length - 4}</span>}
                      </div>
                    ) : <span className="text-xs text-slate-400">No one yet</span>}
                  </td>
                  <td><Pill tone={p.status === 'active' ? 'ok' : 'neutral'}>{p.status === 'active' ? 'Active' : 'Inactive'}</Pill></td>
                  <td className="text-right whitespace-nowrap">
                    {perms.edit && <>
                    {p.client_emails?.length > 0 && <button onClick={() => resendPins(p)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Send login PIN to clients"><KeyRound size={16} /></button>}
                    <button onClick={() => setAssigning(p)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Assign employees"><UserPlus size={16} /></button>
                    <button onClick={() => setEditing(p)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                    <button onClick={() => remove(p)} className="text-slate-400 hover:text-red-600 p-1.5" title="Delete"><Trash2 size={16} /></button>
                    </>}
                  </td>
                </tr>
              ))}
            </Table>
          )}
      </Card>

      {editing && <ProjectForm project={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
      {assigning && <AssignDialog project={assigning} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); load() }} />}
    </div>
  )
}

// Pick the employees who work on this project (they then see it in Project Repository).
function AssignDialog({ project, onClose, onSaved }) {
  const [emps, setEmps] = useState([])
  const [ids, setIds] = useState(project.members?.map(m => m.id) || [])
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/employees/directory').then(d => setEmps(d.employees.filter(e => !['resigned', 'terminated'].includes(e.status)))).catch(e => toast.error(e.message)) }, [])
  const save = async () => {
    setBusy(true)
    try { await api(`/project-master/${project.id}/members`, { method: 'PUT', body: { employee_ids: ids.map(Number) } }); toast.success(`Team for “${project.name}” saved.`); onSaved() }
    catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title="Assign employees" sub={project.name} onClose={onClose} size="max-w-lg">
      <div className="p-5 space-y-4">
        <MultiSelect label="Employees" value={ids} onChange={setIds} placeholder="Select employees"
          options={emps.map(e => ({ value: e.id, label: e.emp_no ? `${e.name} (${e.emp_no})` : e.name }))} />
        <p className="text-xs text-slate-500 flex items-center gap-1.5"><Users size={13} />{ids.length} selected. Assigned employees see this project's drive links in Project Repository.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// Type an email and press Enter (or comma) to add it.
function EmailsField({ value, onChange, error, onError }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const parts = draft.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean)
    if (!parts.length) return
    const bad = parts.find(x => !EMAIL.test(x))
    if (bad) { onError(`“${bad}” is not a valid email.`); return }
    onChange([...new Set([...value, ...parts])]); setDraft(''); onError(undefined)
  }
  return (
    <div>
      <span className="block text-xs font-medium text-slate-600 mb-1">Client emails<span className="text-red-500"> *</span></span>
      <div className={`flex flex-wrap items-center gap-1.5 rounded-xl border px-2 py-1.5 bg-surface ${error ? 'border-red-300' : 'border-slate-200'}`}>
        {value.map(e => (
          <span key={e} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 text-xs font-medium">
            {e}<button type="button" onClick={() => onChange(value.filter(x => x !== e))} className="hover:text-red-600" aria-label={`Remove ${e}`}><X size={12} /></button>
          </span>
        ))}
        <input value={draft} onChange={e => { setDraft(e.target.value); if (error) onError(undefined) }} onBlur={add} type="email" autoComplete="off"
          onKeyDown={e => { if (['Enter', ',', ';'].includes(e.key)) { e.preventDefault(); add() } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)) }}
          placeholder={value.length ? 'Add another email' : 'client@company.com'} className="flex-1 min-w-[160px] bg-transparent px-1 py-1 text-sm focus:outline-none" />
      </div>
      {error ? <span className="block text-xs text-red-600 mt-1">{error}</span>
        : <span className="block text-xs text-slate-400 mt-1">Press Enter after each email. Each client gets a login PIN by email and sees only this project's tickets.</span>}
    </div>
  )
}

export function ProjectForm({ project, onClose, onSaved }) {
  const [f, setF] = useState({ ...blank, ...project, client_name: project.client_name || '', address: project.address || '', contact_person: project.contact_person || '',
    contact_phone: project.contact_phone || '', ticket_prefix: project.ticket_prefix || '', client_emails: project.client_emails || [] })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.name.trim()) errs.name = 'Project name is required.'
    if (!f.client_name.trim()) errs.client_name = 'Client name is required.'
    if (!f.contact_person.trim()) errs.contact_person = 'Contact person is required.'
    if (!f.client_emails.length) errs.client_emails = 'Add at least one client email.'
    if (errors.client_emails) errs.client_emails = errors.client_emails
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    try {
      let id = project.id
      const body = { name: f.name, ticket_prefix: f.ticket_prefix, client_name: f.client_name, address: f.address, contact_person: f.contact_person, contact_phone: f.contact_phone, status: f.status, client_emails: f.client_emails }
      const r = project.id ? await api(`/project-master/${project.id}`, { method: 'PUT', body }) : await api('/project-master', { method: 'POST', body })
      if (!project.id) id = r.id
      toast.success(`Project “${f.name}” ${project.id ? 'updated' : 'added'}.${r.clients_created ? ` Login PIN emailed to ${r.clients_created} new client${r.clients_created === 1 ? '' : 's'}.` : ''}`)
      onSaved(id)
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title={project.id ? 'Edit project' : 'Add project'} onClose={onClose} size="max-w-xl">
      <form onSubmit={submit} noValidate className="p-5 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          <Input label="Project name" req value={f.name} error={errors.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Travel Management App" className="sm:col-span-2" />
          <Input label="Ticket abbreviation" value={f.ticket_prefix} error={errors.ticket_prefix} maxLength={10}
            onChange={e => set('ticket_prefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="e.g. TMA" hint="Optional. Tickets: TMA-1, TMA-2 …" />
        </div>
        <Input label="Client name" req value={f.client_name} error={errors.client_name} onChange={e => set('client_name', e.target.value)} placeholder="Client company" />
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="Contact person" req value={f.contact_person} error={errors.contact_person} onChange={e => set('contact_person', e.target.value)} placeholder="Name" />
          <Input label="Contact person no" inputMode="tel" value={f.contact_phone} maxLength={20} onChange={e => set('contact_phone', e.target.value.replace(/[^\d+\s-]/g, ''))} placeholder="e.g. 98765 43210" />
        </div>
        <EmailsField value={f.client_emails} onChange={v => set('client_emails', v)} error={errors.client_emails} onError={m => setErrors(e => ({ ...e, client_emails: m }))} />
        <Dropdown label="Status" value={f.status} onChange={v => set('status', v)}
          options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Modal>
  )
}
